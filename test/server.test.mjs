import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createServer } from '../server.mjs';
import { parseICS } from '../ics.mjs';
import { describeWeatherCode, formatLocationName, extractClientIP } from '../weather.mjs';
import { RECIPE_CATEGORIES } from '../recipes.mjs';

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
    assert.match(html, /href="\/apple-touch-icon\.png\?v=3"/);
    assert.match(html, /window\.__RHTHM_API_BASE__="\/api"/);
    assert.match(html, /<title>RHTHM<\/title>/);
    assert.doesNotMatch(html, /hearth|family hub/i);

    const cssRes = await fetch(`${ctx.baseUrl}/theme.css`);
    assert.equal(cssRes.status, 200);
    const css = await cssRes.text();
    assert.match(css, /--background:/);

    const mfRes = await fetch(`${ctx.baseUrl}/manifest.json`);
    assert.equal(mfRes.status, 200);
    const mf = await mfRes.json();
    assert.ok(mf.icons.some(ic => ic.src === '/icon-192.png?v=3'));
    assert.ok(mf.icons.some(ic => ic.src === '/icon-512.png?v=3'));

    for (const iconPath of ['/favicon.png', '/apple-touch-icon.png', '/icon-192.png', '/icon-512.png', '/logo-1024.png']) {
      const iRes = await fetch(`${ctx.baseUrl}${iconPath}`);
      assert.equal(iRes.status, 200, `${iconPath} status`);
      assert.equal(iRes.headers.get('content-type'), 'image/png', `${iconPath} content-type`);
      const buf = Buffer.from(await iRes.arrayBuffer());
      assert.ok(buf.length > 1000 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47, `${iconPath} valid PNG`);
    }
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

async function completeMockGoogleOAuth(baseUrl) {
  const startRes = await fetch(`${baseUrl}/api/auth/google/start`, { redirect: 'manual' });
  assert.equal(startRes.status, 302);
  const authLoc = startRes.headers.get('location');
  assert.ok(authLoc, 'Expected Location redirect from /api/auth/google/start');
  const authUrl = new URL(authLoc);
  assert.equal(authUrl.searchParams.get('code_challenge_method'), 'S256');
  assert.ok(authUrl.searchParams.get('code_challenge'));
  const stateParam = authUrl.searchParams.get('state');
  assert.ok(stateParam);

  const cbRes = await fetch(
    `${baseUrl}/api/auth/google/callback?code=mock_code_1&state=${encodeURIComponent(stateParam)}`,
    { redirect: 'manual' }
  );
  assert.equal(cbRes.status, 302);
  const setCookie = cbRes.headers.get('set-cookie') || '';
  const loc = cbRes.headers.get('location') || '';
  return {
    location: loc,
    cookie: setCookie.split(';')[0] || ''
  };
}

test('Google OAuth PKCE flow, HttpOnly cookie, server-side token isolation, and logout', async () => {
  const mockGoogleFetch = async (url) => {
    const u = String(url);
    if (u.startsWith('https://oauth2.googleapis.com/token')) {
      return new Response(JSON.stringify({
        access_token: 'secret-access-token-xyz',
        refresh_token: 'secret-refresh-token-xyz',
        expires_in: 3600,
        scope: 'openid email profile'
      }), { status: 200 });
    }
    if (u.startsWith('https://openidconnect.googleapis.com/v1/userinfo')) {
      return new Response(JSON.stringify({
        sub: 'sub-parent-1',
        email: 'parent@example.com',
        email_verified: true,
        name: 'Sarah Parker',
        picture: 'https://lh3.googleusercontent.com/avatar.png'
      }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };

  const ctx = await startTempServer({
    googleConfig: { clientId: 'test-cid', clientSecret: 'test-secret' },
    googleFetch: mockGoogleFetch
  });

  try {
    const login = await completeMockGoogleOAuth(ctx.baseUrl);
    assert.equal(login.location, '/?google_connected=1');
    assert.match(login.cookie, /^rhthm_session=.+/);

    const meRes = await fetch(`${ctx.baseUrl}/api/auth/me`, {
      headers: { Cookie: login.cookie }
    });
    assert.equal(meRes.status, 200);
    const meJson = await meRes.json();
    const meStr = JSON.stringify(meJson);
    assert.equal(meJson.configured, true);
    assert.equal(meJson.user.email, 'parent@example.com');
    assert.equal(meJson.accounts.length, 1);
    assert.ok(!meStr.includes('secret-access-token-xyz'), 'accessToken must never leak from /api/auth/me');
    assert.ok(!meStr.includes('secret-refresh-token-xyz'), 'refreshToken must never leak from /api/auth/me');

    const authFileRaw = await fs.readFile(path.join(ctx.tmpDir, 'rhthm-auth.json'), 'utf8');
    assert.ok(authFileRaw.includes('secret-refresh-token-xyz'), 'tokens must be saved in rhthm-auth.json');

    const outRes = await fetch(`${ctx.baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { Cookie: login.cookie }
    });
    assert.equal(outRes.status, 200);

    const afterRes = await fetch(`${ctx.baseUrl}/api/auth/me`, {
      headers: { Cookie: login.cookie }
    });
    const afterJson = await afterRes.json();
    assert.equal(afterJson.user, null);
  } finally {
    await ctx.close();
  }
});

test('Optional Google Sign-In Gate and Family Allowlist enforce 401 on protected APIs while keeping public routes open', async () => {
  let mockEmail = 'parent@example.com';
  let mockSub = 'sub-parent-1';
  const mockGoogleFetch = async (url) => {
    const u = String(url);
    if (u.startsWith('https://oauth2.googleapis.com/token')) {
      return new Response(JSON.stringify({
        access_token: 'tok-' + mockSub,
        refresh_token: 'ref-' + mockSub,
        expires_in: 3600
      }), { status: 200 });
    }
    if (u.startsWith('https://openidconnect.googleapis.com/v1/userinfo')) {
      return new Response(JSON.stringify({
        sub: mockSub,
        email: mockEmail,
        email_verified: true,
        name: 'Family User'
      }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };

  const ctx = await startTempServer({
    googleConfig: { clientId: 'test-cid', clientSecret: 'test-secret' },
    googleFetch: mockGoogleFetch
  });

  try {
    const login = await completeMockGoogleOAuth(ctx.baseUrl);

    const setRes = await fetch(`${ctx.baseUrl}/api/auth/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: login.cookie },
      body: JSON.stringify({ requireSignIn: true, allowedEmails: ['parent@example.com'] })
    });
    assert.equal(setRes.status, 200);

    // Unauthenticated requests blocked on /api/state, allowed on /api/health & /api/auth/me
    const unauthState = await fetch(`${ctx.baseUrl}/api/state`);
    assert.equal(unauthState.status, 401);
    const pubHealth = await fetch(`${ctx.baseUrl}/api/health`);
    assert.equal(pubHealth.status, 200);
    const pubMe = await (await fetch(`${ctx.baseUrl}/api/auth/me`)).json();
    assert.equal(pubMe.authRequired, true);
    assert.deepEqual(pubMe.accounts, [], 'accounts list must be hidden when authRequired');

    // Authenticated request succeeds
    const authState = await fetch(`${ctx.baseUrl}/api/state`, {
      headers: { Cookie: login.cookie }
    });
    assert.equal(authState.status, 200);

    // Non-allowlisted Google account is rejected on callback
    mockEmail = 'stranger@example.com';
    mockSub = 'sub-stranger';
    const rejected = await completeMockGoogleOAuth(ctx.baseUrl);
    assert.equal(rejected.location, '/?auth_error=not_allowed');
  } finally {
    await ctx.close();
  }
});

test('Google Calendar two-way sync handles token refresh, event pull, create, patch, and delete', async () => {
  let tokenVersion = 1;
  const calCalls = [];
  const mockGoogleFetch = async (url, init = {}) => {
    const u = String(url);
    const method = init.method || 'GET';
    if (u.startsWith('https://oauth2.googleapis.com/token')) {
      const bodyStr = String(init.body || '');
      if (bodyStr.includes('grant_type=refresh_token')) {
        tokenVersion += 1;
        return new Response(JSON.stringify({ access_token: 'refreshed-tok-' + tokenVersion, expires_in: 3600 }), { status: 200 });
      }
      return new Response(JSON.stringify({ access_token: 'expired-or-401-tok', refresh_token: 'ref-tok-1', expires_in: 3600 }), { status: 200 });
    }
    if (u.startsWith('https://openidconnect.googleapis.com/v1/userinfo')) {
      return new Response(JSON.stringify({ sub: 'g-1', email: 'parent@example.com', name: 'Sarah' }), { status: 200 });
    }
    if (u.includes('/calendar/v3/users/me/calendarList')) {
      const authHdr = init.headers?.Authorization || '';
      if (authHdr.includes('expired-or-401-tok')) return new Response('{}', { status: 401 });
      return new Response(JSON.stringify({
        items: [{ id: 'primary', summary: 'Sarah Main', primary: true, accessRole: 'owner', timeZone: 'America/Los_Angeles' }]
      }), { status: 200 });
    }
    if (u.includes('/calendar/v3/calendars/primary/events')) {
      calCalls.push({ method, url: u, body: init.body ? JSON.parse(init.body) : null });
      if (method === 'GET') {
        return new Response(JSON.stringify({
          items: [
            { id: 'ge_timed', summary: 'Team Sync', start: { dateTime: '2026-12-10T18:00:00Z' }, end: { dateTime: '2026-12-10T19:00:00Z' }, location: 'Zoom' },
            { id: 'ge_allday', summary: 'School Holiday', start: { date: '2026-12-11' }, end: { date: '2026-12-13' } }
          ]
        }), { status: 200 });
      }
      if (method === 'POST') return new Response(JSON.stringify({ id: 'ge_created_99', htmlLink: 'https://cal.test/99' }), { status: 200 });
      if (method === 'PATCH') return new Response(JSON.stringify({ id: 'ge_created_99' }), { status: 200 });
      if (method === 'DELETE') return new Response(null, { status: 204 });
    }
    return new Response('{}', { status: 404 });
  };

  const ctx = await startTempServer({
    googleConfig: { clientId: 'test-cid', clientSecret: 'test-secret' },
    googleFetch: mockGoogleFetch
  });

  try {
    await completeMockGoogleOAuth(ctx.baseUrl);

    // Triggers 401 -> refresh_token rotation -> succeeds
    const listRes = await (await fetch(`${ctx.baseUrl}/api/google/calendars`)).json();
    assert.equal(listRes.ok, true);
    assert.equal(listRes.calendars[0].summary, 'Sarah Main');
    assert.equal(tokenVersion, 2);

    const connRes = await (await fetch(`${ctx.baseUrl}/api/google/calendars/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ calendarId: 'primary', calendarName: 'Sarah Main', memberId: 'm_sarah' })
    })).json();
    assert.equal(connRes.ok, true);
    assert.equal(connRes.eventCount, 2);
    const allday = connRes.state.events.find(e => e.title === 'School Holiday');
    assert.equal(allday.endDate, '2026-12-12');

    // Create event on Google Calendar (2-way)
    const createRes = await (await fetch(`${ctx.baseUrl}/api/google/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        linkId: connRes.link.id,
        event: { title: 'Family Dinner Out', date: '2026-12-12', startTime: '18:30', endTime: '20:00', allDay: false, memberIds: ['m_sarah'] }
      })
    })).json();
    assert.equal(createRes.ok, true);
    assert.equal(createRes.event.googleEventId, 'ge_created_99');

    // Edit event -> triggers PATCH
    const patchRes = await (await fetch(`${ctx.baseUrl}/api/google/events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        linkId: connRes.link.id,
        event: { ...createRes.event, title: 'Updated Family Dinner' }
      })
    })).json();
    assert.equal(patchRes.ok, true);
    assert.ok(calCalls.some(c => c.method === 'PATCH' && c.url.includes('ge_created_99') && c.body.summary === 'Updated Family Dinner'));

    // Delete event -> triggers DELETE on Google and removes locally
    const delRes = await (await fetch(`${ctx.baseUrl}/api/google/events/${encodeURIComponent(createRes.event.id)}`, { method: 'DELETE' })).json();
    assert.equal(delRes.ok, true);
    assert.ok(calCalls.some(c => c.method === 'DELETE' && c.url.includes('ge_created_99')));
    assert.ok(!delRes.state.events.some(e => e.id === createRes.event.id));
  } finally {
    await ctx.close();
  }
});

test('Google Tasks two-way sync pulls lists, pushes new items, toggles completion, and deletes items', async () => {
  const remoteTasks = [
    { id: 'gt_1', title: 'Bananas', status: 'needsAction', notes: '' }
  ];
  const mockGoogleFetch = async (url, init = {}) => {
    const u = String(url);
    const method = init.method || 'GET';
    if (u.startsWith('https://oauth2.googleapis.com/token')) {
      return new Response(JSON.stringify({ access_token: 'tok-tasks', refresh_token: 'ref-tasks', expires_in: 3600 }), { status: 200 });
    }
    if (u.startsWith('https://openidconnect.googleapis.com/v1/userinfo')) {
      return new Response(JSON.stringify({ sub: 'g-t1', email: 'parent@example.com', name: 'Sarah' }), { status: 200 });
    }
    if (u.includes('/tasks/v1/users/@me/lists')) {
      return new Response(JSON.stringify({ items: [{ id: 'tl_groceries', title: 'Family Groceries' }] }), { status: 200 });
    }
    if (u.includes('/tasks/v1/lists/tl_groceries/tasks') && method === 'GET') {
      return new Response(JSON.stringify({ items: remoteTasks }), { status: 200 });
    }
    if (u.includes('/tasks/v1/lists/tl_groceries/tasks') && method === 'POST') {
      const b = JSON.parse(init.body);
      const created = { id: 'gt_2', title: b.title, status: b.status || 'needsAction', notes: b.notes || '' };
      remoteTasks.push(created);
      return new Response(JSON.stringify(created), { status: 200 });
    }
    if (u.includes('/tasks/v1/lists/tl_groceries/tasks/gt_2') && method === 'PATCH') {
      const b = JSON.parse(init.body);
      const t = remoteTasks.find(x => x.id === 'gt_2');
      if (b.status) t.status = b.status;
      return new Response(JSON.stringify(t), { status: 200 });
    }
    if (u.includes('/tasks/v1/lists/tl_groceries/tasks/gt_2') && method === 'DELETE') {
      const idx = remoteTasks.findIndex(x => x.id === 'gt_2');
      if (idx >= 0) remoteTasks.splice(idx, 1);
      return new Response(null, { status: 204 });
    }
    return new Response('{}', { status: 404 });
  };

  const ctx = await startTempServer({
    googleConfig: { clientId: 'test-cid', clientSecret: 'test-secret' },
    googleFetch: mockGoogleFetch
  });

  try {
    await completeMockGoogleOAuth(ctx.baseUrl);

    const tlRes = await (await fetch(`${ctx.baseUrl}/api/google/tasklists`)).json();
    assert.equal(tlRes.taskLists[0].id, 'tl_groceries');

    const connRes = await (await fetch(`${ctx.baseUrl}/api/google/tasks/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ taskListId: 'tl_groceries', taskListTitle: 'Family Groceries' })
    })).json();
    assert.equal(connRes.ok, true);
    assert.equal(connRes.list.items[0].text, 'Bananas');
    assert.equal(connRes.list.items[0].aisle, 'Produce');

    const addRes = await (await fetch(`${ctx.baseUrl}/api/google/tasks/item`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ listId: connRes.list.id, text: 'Avocados' })
    })).json();
    assert.equal(addRes.ok, true);
    assert.equal(addRes.item.googleTaskId, 'gt_2');
    assert.equal(addRes.item.aisle, 'Produce');

    const toggleRes = await (await fetch(`${ctx.baseUrl}/api/google/tasks/item`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ listId: connRes.list.id, itemId: addRes.item.id, checked: true })
    })).json();
    assert.equal(toggleRes.item.checked, true);
    assert.equal(remoteTasks.find(x => x.id === 'gt_2').status, 'completed');

    const delRes = await (await fetch(`${ctx.baseUrl}/api/google/tasks/item`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ listId: connRes.list.id, itemId: addRes.item.id })
    })).json();
    assert.equal(delRes.ok, true);
    assert.equal(remoteTasks.some(x => x.id === 'gt_2'), false);
  } finally {
    await ctx.close();
  }
});

test('Google Photos Picker creates session, waits when unset, and downloads picked photos into /api/photos', async () => {
  const onePxPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
  let mediaSet = false;
  let sessionDeleted = false;

  const mockGoogleFetch = async (url, init = {}) => {
    const u = String(url);
    const method = init.method || 'GET';
    if (u.startsWith('https://oauth2.googleapis.com/token')) {
      return new Response(JSON.stringify({ access_token: 'tok-photos', refresh_token: 'ref-photos', expires_in: 3600 }), { status: 200 });
    }
    if (u.startsWith('https://openidconnect.googleapis.com/v1/userinfo')) {
      return new Response(JSON.stringify({ sub: 'g-p1', email: 'parent@example.com', name: 'Sarah' }), { status: 200 });
    }
    if (u === 'https://photospicker.googleapis.com/v1/sessions' && method === 'POST') {
      return new Response(JSON.stringify({ id: 'ps_123', pickerUri: 'https://photos.google.com/picker/ps_123' }), { status: 200 });
    }
    if (u === 'https://photospicker.googleapis.com/v1/sessions/ps_123' && method === 'GET') {
      return new Response(JSON.stringify({ id: 'ps_123', mediaItemsSet: mediaSet }), { status: 200 });
    }
    if (u === 'https://photospicker.googleapis.com/v1/sessions/ps_123' && method === 'DELETE') {
      sessionDeleted = true;
      return new Response(null, { status: 204 });
    }
    if (u.startsWith('https://photospicker.googleapis.com/v1/mediaItems')) {
      return new Response(JSON.stringify({
        mediaItems: [{ id: 'mi_1', type: 'PHOTO', mediaFile: { baseUrl: 'https://lh3.googleusercontent.com/photo1', mimeType: 'image/png', filename: 'beach_trip.png' } }]
      }), { status: 200 });
    }
    if (u.startsWith('https://lh3.googleusercontent.com/photo1')) {
      assert.equal(init.headers?.Authorization, 'Bearer tok-photos');
      return new Response(onePxPng, { status: 200, headers: { 'Content-Type': 'image/png' } });
    }
    return new Response('{}', { status: 404 });
  };

  const ctx = await startTempServer({
    googleConfig: { clientId: 'test-cid', clientSecret: 'test-secret' },
    googleFetch: mockGoogleFetch
  });

  try {
    await completeMockGoogleOAuth(ctx.baseUrl);

    const sessRes = await (await fetch(`${ctx.baseUrl}/api/google/photos/session`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).json();
    assert.equal(sessRes.ok, true);
    assert.equal(sessRes.session.sessionId, 'ps_123');

    const waitRes = await (await fetch(`${ctx.baseUrl}/api/google/photos/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: 'ps_123' })
    })).json();
    assert.equal(waitRes.ready, false);

    mediaSet = true;
    const impRes = await (await fetch(`${ctx.baseUrl}/api/google/photos/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId: 'ps_123' })
    })).json();
    assert.equal(impRes.ready, true);
    assert.equal(impRes.importedCount, 1);
    assert.equal(impRes.photos[0].caption, 'beach_trip');
    assert.equal(sessionDeleted, true);

    const imgRes = await fetch(`${ctx.baseUrl}${impRes.photos[0].url}`);
    assert.equal(imgRes.status, 200);
    assert.equal(imgRes.headers.get('content-type'), 'image/png');
  } finally {
    await ctx.close();
  }
});

test('Recipe catalog returns 60 high-rated categorized dinners and imports idempotently', async () => {
  const VALID_AISLES = new Set(['Produce', 'Meat & Seafood', 'Dairy', 'Bakery', 'Pantry', 'Frozen', 'Household', 'Other']);
  const ctx = await startTempServer();
  try {
    const catRes = await (await fetch(`${ctx.baseUrl}/api/recipes/catalog`)).json();
    assert.equal(catRes.ok, true);
    assert.equal(catRes.count, 60);
    assert.equal(catRes.recipes.length, 60);
    assert.deepEqual(catRes.categories, RECIPE_CATEGORIES);

    const ids = new Set();
    const titles = new Set();
    const seenCategories = new Set();
    for (const r of catRes.recipes) {
      assert.ok(r.id && !ids.has(r.id), `Duplicate or missing recipe id: ${r.id}`);
      assert.ok(r.title && !titles.has(r.title.toLowerCase()), `Duplicate or missing recipe title: ${r.title}`);
      ids.add(r.id);
      titles.add(r.title.toLowerCase());
      assert.ok(RECIPE_CATEGORIES.includes(r.category), `Unexpected category: ${r.category}`);
      seenCategories.add(r.category);
      assert.ok(Number(r.rating) >= 4.8 && Number(r.rating) <= 5.0, `Expected high rating >= 4.8 for ${r.title}, got ${r.rating}`);
      assert.ok(Array.isArray(r.ingredients) && r.ingredients.length >= 4, `Recipe missing ingredients: ${r.title}`);
      assert.ok(Array.isArray(r.steps) && r.steps.length >= 3, `Recipe missing steps: ${r.title}`);
      for (const ing of r.ingredients) {
        assert.ok(ing.name && ing.qty, `Ingredient missing name/qty in ${r.title}`);
        assert.ok(VALID_AISLES.has(ing.aisle), `Invalid aisle ${ing.aisle} in ${r.title}`);
      }
    }
    assert.equal(seenCategories.size, RECIPE_CATEGORIES.length);

    // Import into empty server state
    const imp1 = await (await fetch(`${ctx.baseUrl}/api/recipes/catalog/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}'
    })).json();
    assert.equal(imp1.ok, true);
    assert.equal(imp1.addedCount, 60);
    assert.equal(imp1.totalCount, 60);
    assert.equal(imp1.state.recipes.length, 60);

    // Second import is idempotent
    const imp2 = await (await fetch(`${ctx.baseUrl}/api/recipes/catalog/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}'
    })).json();
    assert.equal(imp2.ok, true);
    assert.equal(imp2.addedCount, 0);
    assert.equal(imp2.totalCount, 60);
  } finally {
    await ctx.close();
  }
});

test('Google Calendar paginates nextPageToken, includes freeBusyReader & private events, clips midnight endTime, and compacts notes', async () => {
  const seenEventUrls = [];
  const mockGoogleFetch = async (url) => {
    const u = String(url);
    if (u.startsWith('https://oauth2.googleapis.com/token')) {
      return new Response(JSON.stringify({ access_token: 'tok-pg', refresh_token: 'ref-pg', expires_in: 3600 }), { status: 200 });
    }
    if (u.startsWith('https://openidconnect.googleapis.com/v1/userinfo')) {
      return new Response(JSON.stringify({ sub: 'g-pg1', email: 'parent@example.com', name: 'Alex' }), { status: 200 });
    }
    if (u.includes('/calendar/v3/users/me/calendarList')) {
      assert.ok(!u.includes('minAccessRole=reader'), 'calendarList should include freeBusyReader calendars');
      if (!u.includes('pageToken=')) {
        return new Response(JSON.stringify({
          nextPageToken: 'cal_p2',
          items: [{ id: 'primary', summary: 'Alex Primary', primary: true, accessRole: 'owner' }]
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        items: [{ id: 'busy_cal@group.calendar.google.com', summary: 'Busy Work', accessRole: 'freeBusyReader' }]
      }), { status: 200 });
    }
    if (u.includes('/calendar/v3/calendars/primary/events')) {
      seenEventUrls.push(u);
      const uo = new URL(u);
      assert.equal(uo.searchParams.get('maxResults'), '2500');
      if (!uo.searchParams.get('pageToken')) {
        return new Response(JSON.stringify({
          nextPageToken: 'ev_p2',
          items: [
            {
              id: 'e_pg1',
              summary: 'Late Night Deployment',
              start: { dateTime: '2026-12-15T23:00:00-08:00' },
              end: { dateTime: '2026-12-16T00:00:00-08:00' },
              description: '<p>Meet on <b>Zoom</b></p> ' + 'A'.repeat(900)
            }
          ]
        }), { status: 200 });
      }
      return new Response(JSON.stringify({
        items: [
          {
            id: 'e_pg2',
            visibility: 'private',
            start: { dateTime: '2026-12-20T10:00:00-08:00' },
            end: { dateTime: '2026-12-20T11:00:00-08:00' }
          },
          {
            id: 'e_pg3',
            start: { date: '2026-12-24' },
            end: { date: '2026-12-25' }
          }
        ]
      }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };

  const ctx = await startTempServer({
    googleConfig: { clientId: 'test-cid', clientSecret: 'test-secret' },
    googleFetch: mockGoogleFetch
  });
  try {
    await completeMockGoogleOAuth(ctx.baseUrl);
    const calRes = await (await fetch(`${ctx.baseUrl}/api/google/calendars`)).json();
    assert.equal(calRes.calendars.length, 2);
    assert.equal(calRes.calendars[1].accessRole, 'freeBusyReader');

    const connRes = await (await fetch(`${ctx.baseUrl}/api/google/calendars/connect`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ calendarId: 'primary', calendarName: 'Alex Primary' })
    })).json();
    assert.equal(connRes.ok, true);
    assert.equal(connRes.eventCount, 3);
    assert.equal(seenEventUrls.length, 2);

    const late = connRes.state.events.find(e => e.title === 'Late Night Deployment');
    assert.equal(late.date, '2026-12-15');
    assert.equal(late.endDate, undefined);
    assert.equal(late.endTime, '23:59');
    assert.ok(late.notes.startsWith('Meet on Zoom '));
    assert.ok(late.notes.length <= 600);

    const priv = connRes.state.events.find(e => e.googleEventId === 'e_pg2');
    assert.equal(priv.title, 'Private Event');

    const busy = connRes.state.events.find(e => e.googleEventId === 'e_pg3');
    assert.equal(busy.title, 'Busy');
    assert.equal(busy.allDay, true);
  } finally {
    await ctx.close();
  }
});
