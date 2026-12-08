import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createServer } from '../server.mjs';
import { parseICS } from '../ics.mjs';
import { describeWeatherCode, formatLocationName, extractClientIP } from '../weather.mjs';

async function startTempServer(opts = {}) {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'rhthm-test-'));
  const server = await createServer({ dataDir: tmpDir, autoSyncMs: 0, weatherAutoSyncMs: 0, ...opts });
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

test('weather helpers map WMO codes, format locations, and extract public client IPs', () => {
  assert.deepEqual(describeWeatherCode(0, 1), { label: 'Sunny', icon: 'sun' });
  assert.deepEqual(describeWeatherCode(0, 0), { label: 'Clear', icon: 'moon' });
  assert.deepEqual(describeWeatherCode(63, 1), { label: 'Rain', icon: 'cloudRain' });
  assert.deepEqual(describeWeatherCode(95, 1), { label: 'Thunderstorm', icon: 'cloudLightning' });

  assert.equal(formatLocationName({ city: 'San Francisco', region: 'California', countryCode: 'US' }), 'San Francisco, CA');
  assert.equal(formatLocationName({ city: 'London', region: 'England', countryCode: 'GB' }), 'London, GB');

  assert.equal(extractClientIP({ headers: { 'x-forwarded-for': '8.8.8.8, 10.0.0.1' }, socket: {} }), '8.8.8.8');
  assert.equal(extractClientIP({ headers: { 'x-forwarded-for': '127.0.0.1' }, socket: { remoteAddress: '::ffff:192.168.1.5' } }), null);
  assert.equal(extractClientIP({ headers: { 'x-real-ip': '2001:4860:4860::8888' }, socket: {} }), '2001:4860:4860::8888');
});

test('weather API handles city search, GPS reverse geocode + 7-day forecast, °C unit switch, IP auto-detect, and silent skip on localhost', async () => {
  const days = Array.from({ length: 7 }, (_, i) => `2026-12-${String(7 + i).padStart(2, '0')}`);
  const mockWeatherFetch = async (url) => {
    const u = String(url);
    if (u.includes('geocoding-api.open-meteo.com')) {
      return new Response(JSON.stringify({
        results: [{ name: 'Seattle', admin1: 'Washington', country_code: 'US', latitude: 47.60621, longitude: -122.33207, timezone: 'America/Los_Angeles' }]
      }), { status: 200 });
    }
    if (u.includes('nominatim.openstreetmap.org')) {
      return new Response(JSON.stringify({
        name: 'San Francisco',
        address: { city: 'San Francisco', state: 'California', country_code: 'us' }
      }), { status: 200 });
    }
    if (u.includes('ipwho.is')) {
      return new Response(JSON.stringify({
        success: true,
        city: 'Mountain View',
        region: 'California',
        region_code: 'CA',
        country_code: 'US',
        latitude: 37.3861,
        longitude: -122.0839,
        timezone: { id: 'America/Los_Angeles' }
      }), { status: 200 });
    }
    if (u.includes('api.open-meteo.com')) {
      const isCelsius = u.includes('temperature_unit=celsius');
      return new Response(JSON.stringify({
        timezone: 'America/Los_Angeles',
        current: {
          temperature_2m: isCelsius ? 13.4 : 56.1,
          apparent_temperature: isCelsius ? 11.2 : 52.3,
          relative_humidity_2m: 49,
          weather_code: 0,
          wind_speed_10m: isCelsius ? 5.0 : 3.1,
          is_day: 1
        },
        daily: {
          time: days,
          weather_code: [0, 2, 61, 3, 1, 0, 51],
          temperature_2m_max: isCelsius ? [15, 14, 12, 13, 15, 16, 14] : [59, 57, 54, 55, 59, 61, 57],
          temperature_2m_min: isCelsius ? [6, 7, 5, 6, 7, 8, 6] : [42, 44, 41, 43, 45, 46, 43],
          precipitation_probability_max: [0, 10, 80, 20, 5, 0, 55]
        }
      }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };

  const ctx = await startTempServer({ weatherFetch: mockWeatherFetch });
  try {
    // 1. Search by city
    const searchRes = await fetch(`${ctx.baseUrl}/api/weather/search?q=Seattle`);
    assert.equal(searchRes.status, 200);
    const searchJson = await searchRes.json();
    assert.equal(searchJson.ok, true);
    assert.equal(searchJson.results[0].displayName, 'Seattle, WA');

    // 2. Sync GPS coords -> Nominatim + Open-Meteo 7-day forecast
    const gpsRes = await fetch(`${ctx.baseUrl}/api/weather/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ lat: 37.7749, lon: -122.4194, source: 'gps' })
    });
    assert.equal(gpsRes.status, 200);
    const gpsJson = await gpsRes.json();
    assert.equal(gpsJson.ok, true);
    assert.equal(gpsJson.weather.locationName, 'San Francisco, CA');
    assert.equal(gpsJson.weather.temp, 56);
    assert.equal(gpsJson.weather.unitSymbol, '°F');
    assert.equal(gpsJson.weather.daily.length, 7);
    assert.equal(gpsJson.state.settings.weatherNote, '56°F · Sunny');

    // 3. Switch unit to Celsius reusing saved coordinates
    const cRes = await fetch(`${ctx.baseUrl}/api/weather/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ units: 'celsius' })
    });
    assert.equal(cRes.status, 200);
    const cJson = await cRes.json();
    assert.equal(cJson.weather.temp, 13);
    assert.equal(cJson.weather.unitSymbol, '°C');
    assert.equal(cJson.weather.locationName, 'San Francisco, CA');

    // 4. Auto-detect via X-Forwarded-For public IP
    const ipRes = await fetch(`${ctx.baseUrl}/api/weather/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '8.8.8.8' },
      body: JSON.stringify({ autoDetect: true })
    });
    assert.equal(ipRes.status, 200);
    const ipJson = await ipRes.json();
    assert.equal(ipJson.weather.locationName, 'Mountain View, CA');
    assert.equal(ipJson.weather.source, 'ip');

    // 5. Silent auto-detect from localhost returns 200 skipped cleanly
    const silentRes = await fetch(`${ctx.baseUrl}/api/weather/sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ autoDetect: true, silent: true })
    });
    assert.equal(silentRes.status, 200);
    const silentJson = await silentRes.json();
    assert.equal(silentJson.ok, false);
    assert.equal(silentJson.skipped, true);
  } finally {
    await ctx.close();
  }
});
