import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createServer } from '../server.mjs';
import { parseICS } from '../ics.mjs';

async function startTempServer(opts = {}) {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'rhthm-test-'));
  const server = await createServer({ dataDir: tmpDir, autoSyncMs: 0, ...opts });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  return {
    baseUrl,
    tmpDir,
    close: async () => {
      await new Promise((resolve) => server.close(resolve));
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  };
}

test('serves index.html with injected theme.css and API base', async () => {
  const ctx = await startTempServer();
  try {
    const res = await fetch(`${ctx.baseUrl}/`);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /href="\/theme\.css"/);
    assert.match(html, /window\.__RHTHM_API_BASE__="\/api"/);
    assert.match(html, /<title>RHTHM<\/title>/);
    assert.doesNotMatch(html, /hearth|family hub/i);

    const cssRes = await fetch(`${ctx.baseUrl}/theme.css`);
    assert.equal(cssRes.status, 200);
    const css = await cssRes.text();
    assert.match(css, /--background:/);
  } finally {
    await ctx.close();
  }
});

test('persists state atomically, increments revision, exports .ics with dinners, and broadcasts SSE', async () => {
  const ctx = await startTempServer();
  const sseController = new AbortController();
  try {
    const initial = await (await fetch(`${ctx.baseUrl}/api/state`)).json();
    assert.equal(initial.state, null);

    const sseRes = await fetch(`${ctx.baseUrl}/api/events`, { signal: sseController.signal });
    assert.equal(sseRes.status, 200);
    const reader = sseRes.body.getReader();
    const decoder = new TextDecoder();

    const firstChunk = await reader.read();
    assert.match(decoder.decode(firstChunk.value), /event: ready/);

    const sampleState = {
      settings: { familyName: 'Test Family', timeZone: 'America/Los_Angeles' },
      recipes: [{ id: 'rec_1', title: 'Sheet-Pan Salmon' }],
      mealPlans: { '2026-12-10_dinner': { recipeId: 'rec_1', customTitle: '' } },
      events: [
        { id: 'ev_t1', title: 'Family Taco Night', date: '2026-12-10', startTime: '18:00', endTime: '19:00', allDay: false, location: 'Kitchen', repeat: 'weekly' }
      ]
    };

    const putRes = await fetch(`${ctx.baseUrl}/api/state`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-RHTHM-Client': 'tab-1' },
      body: JSON.stringify({ state: sampleState })
    });
    assert.equal(putRes.status, 200);
    const putJson = await putRes.json();
    assert.equal(putJson.revision, 1);

    const broadcastChunk = await reader.read();
    const text = decoder.decode(broadcastChunk.value);
    assert.match(text, /event: state/);
    assert.match(text, /Family Taco Night/);

    const loaded = await (await fetch(`${ctx.baseUrl}/api/state`)).json();
    assert.equal(loaded.revision, 1);
    assert.equal(loaded.state.settings.familyName, 'Test Family');

    const icsRes = await fetch(`${ctx.baseUrl}/api/export.ics`);
    assert.equal(icsRes.status, 200);
    const ics = await icsRes.text();
    assert.match(ics, /BEGIN:VCALENDAR/);
    assert.match(ics, /SUMMARY:Family Taco Night/);
    assert.match(ics, /SUMMARY:Dinner: Sheet-Pan Salmon/);
    assert.match(ics, /RRULE:FREQ=WEEKLY/);
  } finally {
    sseController.abort();
    await ctx.close();
  }
});

test('uploads and serves photos securely while blocking path traversal', async () => {
  const ctx = await startTempServer();
  try {
    const pngBase64 = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
    const upRes = await fetch(`${ctx.baseUrl}/api/photos`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ filename: 'dot.png', mimeType: 'image/png', dataBase64: pngBase64 })
    });
    assert.equal(upRes.status, 201);
    const upJson = await upRes.json();
    assert.match(upJson.url, /^\/api\/photos\/[a-f0-9-]{36}\.png$/);

    const imgRes = await fetch(`${ctx.baseUrl}${upJson.url}`);
    assert.equal(imgRes.status, 200);
    assert.equal(imgRes.headers.get('content-type'), 'image/png');

    const badRes = await fetch(`${ctx.baseUrl}/api/photos/..%2Frhthm-state.json`);
    assert.equal(badRes.status, 400);
  } finally {
    await ctx.close();
  }
});

test('blocks SSRF targets on /api/ics/fetch and /api/calendars/sync', async () => {
  const ctx = await startTempServer();
  try {
    const badUrls = [
      'http://127.0.0.1:8080/cal.ics',
      'http://localhost:3847/api/export.ics',
      'http://169.254.169.254/latest/meta-data/',
      'file:///etc/passwd'
    ];
    for (const url of badUrls) {
      const res = await fetch(`${ctx.baseUrl}/api/ics/fetch`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url })
      });
      assert.ok(res.status === 400 || res.status === 403, `Expected 400/403 for ${url}, got ${res.status}`);

      const syncRes = await fetch(`${ctx.baseUrl}/api/calendars/sync`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url })
      });
      assert.ok(syncRes.status === 400 || syncRes.status === 403, `Expected 400/403 on sync for ${url}, got ${syncRes.status}`);
    }
  } finally {
    await ctx.close();
  }
});

test('parseICS handles VALARM isolation, CANCELLED, UTC/TZID conversion, multi-day all-day spans, BYDAY, and EXDATE', () => {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, '0');
  const d = String(Math.min(20, Math.max(5, now.getUTCDate()))).padStart(2, '0');
  const ymd = `${y}${m}${d}`;
  const next3 = `${y}${m}${String(Number(d) + 3).padStart(2, '0')}`;

  const sampleICS = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'X-WR-CALNAME:Sarah Google Work',
    'BEGIN:VEVENT',
    'UID:evt-1@google.com',
    `DTSTART:${ymd}T180000Z`,
    `DTEND:${ymd}T190000Z`,
    'SUMMARY:Product Standup',
    'LOCATION:Zoom',
    'RRULE:FREQ=WEEKLY;BYDAY=MO,WE,FR',
    `EXDATE;VALUE=DATE:${ymd}`,
    'BEGIN:VALARM',
    'ACTION:DISPLAY',
    'SUMMARY:Alarm Reminder',
    'DESCRIPTION:Must not overwrite event summary',
    'END:VALARM',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:evt-2@icloud.com',
    `DTSTART;TZID=America/New_York:${ymd}T120000`,
    `DTEND;TZID=America/New_York:${ymd}T130000`,
    'SUMMARY:NY Lunch Call',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:evt-3@icloud.com',
    `DTSTART;VALUE=DATE:${ymd}`,
    `DTEND;VALUE=DATE:${next3}`,
    'SUMMARY:Family Camping Trip',
    'END:VEVENT',
    'BEGIN:VEVENT',
    'UID:evt-cancelled@google.com',
    `DTSTART:${ymd}T100000Z`,
    'SUMMARY:Cancelled Meeting',
    'STATUS:CANCELLED',
    'END:VEVENT',
    'END:VCALENDAR'
  ].join('\r\n');

  const parsed = parseICS(sampleICS, {
    memberId: 'm_sarah',
    subId: 'sub_test',
    targetTimeZone: 'America/Los_Angeles'
  });

  assert.equal(parsed.calendarName, 'Sarah Google Work');
  assert.equal(parsed.events.length, 3);

  const standup = parsed.events.find(e => e.title === 'Product Standup');
  assert.ok(standup, 'Product Standup should keep event summary and ignore VALARM summary');
  assert.equal(standup.startTime, '10:00');
  assert.equal(standup.repeat, 'weekly');
  assert.deepEqual(standup.byDay, [1, 3, 5]);
  assert.deepEqual(standup.exdates, [`${y}-${m}-${d}`]);

  const ny = parsed.events.find(e => e.title === 'NY Lunch Call');
  assert.equal(ny.startTime, '09:00');

  const trip = parsed.events.find(e => e.title === 'Family Camping Trip');
  assert.equal(trip.allDay, true);
  assert.equal(trip.endDate, `${y}-${m}-${String(Number(d) + 2).padStart(2, '0')}`);
});

test('syncs, re-syncs without duplicates, syncs-all, and disconnects external calendar subscriptions', async () => {
  const now = new Date();
  const ymd = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, '0')}${String(Math.min(20, Math.max(5, now.getUTCDate()))).padStart(2, '0')}`;
  let feedTitle = 'Initial Soccer Practice';

  const mockFeed = http.createServer((req, res) => {
    if (req.url === '/redirect') {
      res.writeHead(302, { Location: '/feed.ics' });
      res.end();
      return;
    }
    const body = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'X-WR-CALNAME:Lightning U10',
      'BEGIN:VEVENT',
      'UID:practice-1@teamsnap.com',
      `DTSTART:${ymd}T163000`,
      `DTEND:${ymd}T174500`,
      `SUMMARY:${feedTitle}`,
      'END:VEVENT',
      'END:VCALENDAR'
    ].join('\r\n');
    res.writeHead(200, { 'Content-Type': 'text/calendar' });
    res.end(body);
  });

  await new Promise(resolve => mockFeed.listen(0, '127.0.0.1', resolve));
  const feedPort = mockFeed.address().port;
  const ctx = await startTempServer({ allowLocalIcsForTest: true });

  try {
    // Sync following redirect
    const syncRes = await fetch(`${ctx.baseUrl}/api/calendars/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        url: `http://127.0.0.1:${feedPort}/redirect`,
        provider: 'google',
        memberId: 'm_leo'
      })
    });
    assert.equal(syncRes.status, 200);
    const syncData = await syncRes.json();
    assert.equal(syncData.eventCount, 1);
    assert.equal(syncData.subscription.name, 'Lightning U10');
    assert.equal(syncData.subscription.provider, 'google');
    assert.equal(syncData.state.events.length, 1);
    assert.equal(syncData.state.events[0].title, 'Initial Soccer Practice');

    // Update upstream feed and sync-all -> should replace cleanly without duplicates
    feedTitle = 'Updated Soccer Scrimmage';
    const allRes = await fetch(`${ctx.baseUrl}/api/calendars/sync-all`, { method: 'POST' });
    assert.equal(allRes.status, 200);
    const allData = await allRes.json();
    assert.equal(allData.state.events.length, 1);
    assert.equal(allData.state.events[0].title, 'Updated Soccer Scrimmage');

    // Disconnect subscription -> removes both subscription and synced events
    const delRes = await fetch(`${ctx.baseUrl}/api/calendars/${syncData.subscription.id}`, { method: 'DELETE' });
    assert.equal(delRes.status, 200);
    const delData = await delRes.json();
    assert.equal(delData.state.icsSubscriptions.length, 0);
    assert.equal(delData.state.events.length, 0);
  } finally {
    await ctx.close();
    await new Promise(resolve => mockFeed.close(resolve));
  }
});

test('migrates legacy *-state.json file to rhthm-state.json without losing revision or data', async () => {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'rhthm-mig-'));
  const legacyPath = path.join(tmpDir, 'legacy-state.json');
  await fs.writeFile(legacyPath, JSON.stringify({
    revision: 15,
    state: {
      settings: { familyName: 'Migrated Family', timeZone: 'America/Los_Angeles' },
      events: [{ id: 'ev_1', title: 'Existing Event', date: '2026-12-10' }]
    }
  }), 'utf8');

  const server = await createServer({ dataDir: tmpDir, autoSyncMs: 0 });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const res = await fetch(`${baseUrl}/api/state`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.revision, 15);
    assert.equal(data.state.settings.familyName, 'Migrated Family');
    assert.equal(data.state.events.length, 1);

    const files = await fs.readdir(tmpDir);
    assert.ok(files.includes('rhthm-state.json'), 'rhthm-state.json should exist after migration');
    assert.ok(!files.includes('legacy-state.json'), 'legacy-state.json should be renamed away');
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});
