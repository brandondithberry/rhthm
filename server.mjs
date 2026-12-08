import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import dns from 'node:dns/promises';
import net from 'node:net';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { parseICS, buildICSFromState, normalizeTimeZone } from './ics.mjs';
import { createWeatherClient, extractClientIP, formatWeatherSummary } from './weather.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');

function isPrivateOrReservedIP(ip) {
  if (!ip) return true;
  const clean = ip.replace(/^::ffff:/i, '');
  if (net.isIPv4(clean)) {
    const parts = clean.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const low = ip.toLowerCase();
    if (low === '::' || low === '::1') return true;
    if (low.startsWith('fc') || low.startsWith('fd')) return true;
    if (low.startsWith('fe80:') || low.startsWith('fe8') || low.startsWith('fe9') || low.startsWith('fea') || low.startsWith('feb')) return true;
    if (low.startsWith('ff')) return true;
    return false;
  }
  return true;
}

function normalizeCalendarUrl(rawUrl) {
  let normalized = String(rawUrl || '').trim();
  if (/^webcals:\/\//i.test(normalized)) {
    normalized = normalized.replace(/^webcals:\/\//i, 'https://');
  } else if (/^webcal:\/\//i.test(normalized)) {
    normalized = normalized.replace(/^webcal:\/\//i, 'https://');
  }
  return normalized;
}

function detectProvider(rawUrl, explicit = '') {
  if (explicit === 'google' || explicit === 'apple' || explicit === 'ics') return explicit;
  const low = String(rawUrl || '').trim().toLowerCase();
  if (low.startsWith('webcal://') || low.startsWith('webcals://')) return 'apple';
  try {
    const host = new URL(normalizeCalendarUrl(low)).hostname.toLowerCase();
    if (host.includes('icloud.com') || host.includes('apple.com')) return 'apple';
    if (host.includes('google.com') || host.includes('googleusercontent.com')) return 'google';
  } catch {}
  return 'ics';
}

async function assertSafeExternalUrl(rawUrl, { allowLocalForTest = false } = {}) {
  const normalized = normalizeCalendarUrl(rawUrl);
  let parsed;
  try {
    parsed = new URL(normalized);
  } catch {
    throw Object.assign(new Error('Invalid URL format'), { statusCode: 400 });
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw Object.assign(new Error('Only http/https/webcal URLs are allowed'), { statusCode: 400 });
  }
  if (allowLocalForTest) return parsed.toString();

  const host = parsed.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw Object.assign(new Error('Local/private hostnames are blocked'), { statusCode: 403 });
  }
  if (net.isIP(host)) {
    if (isPrivateOrReservedIP(host)) {
      throw Object.assign(new Error('Private IP addresses are blocked'), { statusCode: 403 });
    }
    return parsed.toString();
  }
  let records;
  try {
    records = await dns.lookup(host, { all: true });
  } catch {
    throw Object.assign(new Error('Hostname could not be resolved'), { statusCode: 400 });
  }
  if (!records.length || records.some(r => isPrivateOrReservedIP(r.address))) {
    throw Object.assign(new Error('Resolved IP address is private or disallowed'), { statusCode: 403 });
  }
  return parsed.toString();
}

async function fetchSafeICS(rawUrl, { allowLocalForTest = false } = {}) {
  let currentUrl = await assertSafeExternalUrl(rawUrl, { allowLocalForTest });
  const maxRedirects = 5;

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const upstream = await fetch(currentUrl, {
        signal: controller.signal,
        redirect: 'manual',
        headers: {
          'User-Agent': 'RHTHM-CalendarSync/1.0',
          'Accept': 'text/calendar, text/plain;q=0.9, */*;q=0.5'
        }
      });

      if (upstream.status >= 300 && upstream.status < 400) {
        const loc = upstream.headers.get('location');
        if (!loc) {
          throw Object.assign(new Error('Redirect response missing Location header'), { statusCode: 502 });
        }
        const resolved = new URL(loc, currentUrl).toString();
        currentUrl = await assertSafeExternalUrl(resolved, { allowLocalForTest });
        continue;
      }

      if (!upstream.ok) {
        throw Object.assign(new Error(`Calendar feed returned HTTP ${upstream.status}`), { statusCode: 502 });
      }

      const buf = Buffer.from(await upstream.arrayBuffer());
      if (buf.length > 10 * 1024 * 1024) {
        throw Object.assign(new Error('Calendar feed exceeds 10MB limit'), { statusCode: 413 });
      }

      const text = buf.toString('utf8');
      if (!text.includes('BEGIN:VCALENDAR')) {
        throw Object.assign(new Error('URL did not return a valid .ics calendar feed (missing BEGIN:VCALENDAR). Check that you copied the secret iCal / webcal address.'), { statusCode: 400 });
      }
      return text;
    } finally {
      clearTimeout(timeout);
    }
  }

  throw Object.assign(new Error('Too many redirects fetching calendar feed'), { statusCode: 502 });
}

function readJsonBody(req, maxBytes = 5 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(Object.assign(new Error('Payload too large'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(Object.assign(new Error('Invalid JSON body'), { statusCode: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

export async function createServer({
  dataDir = path.join(__dirname, 'data'),
  autoSyncMs = 15 * 60 * 1000,
  weatherAutoSyncMs = 30 * 60 * 1000,
  allowLocalIcsForTest = false,
  weatherFetch = fetch
} = {}) {
  const weatherClient = createWeatherClient({ fetchImpl: weatherFetch });
  const photosDir = path.join(dataDir, 'photos');
  const statePath = path.join(dataDir, 'rhthm-state.json');
  await fs.mkdir(photosDir, { recursive: true });

  let persistedState = null;
  let revision = 0;

  try {
    await fs.access(statePath);
  } catch {
    try {
      const entries = await fs.readdir(dataDir);
      const legacy = entries.find((f) => f !== 'rhthm-state.json' && f.endsWith('-state.json') && !f.endsWith('.tmp'));
      if (legacy) {
        await fs.rename(path.join(dataDir, legacy), statePath);
      }
    } catch {}
  }

  try {
    const raw = await fs.readFile(statePath, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') {
      persistedState = parsed.state ?? parsed;
      revision = Number(parsed.revision || 1);
    }
  } catch {
    persistedState = null;
  }

  const sseClients = new Set();

  function broadcastState(clientId) {
    const payload = `event: state\ndata: ${JSON.stringify({ revision, clientId, state: persistedState })}\n\n`;
    for (const res of sseClients) {
      try {
        res.write(payload);
      } catch {
        sseClients.delete(res);
      }
    }
  }

  async function saveAndBroadcast(clientId = '') {
    revision += 1;
    const tmpPath = statePath + '.' + randomUUID() + '.tmp';
    await fs.writeFile(tmpPath, JSON.stringify({ revision, state: persistedState }, null, 2), 'utf8');
    await fs.rename(tmpPath, statePath);
    broadcastState(clientId);
  }

  function ensureStateObject() {
    if (!persistedState || typeof persistedState !== 'object') {
      persistedState = {
        settings: { familyName: 'Our Family', timeZone: 'America/Los_Angeles' },
        members: [],
        events: [],
        icsSubscriptions: []
      };
    }
    if (!Array.isArray(persistedState.events)) persistedState.events = [];
    if (!Array.isArray(persistedState.icsSubscriptions)) persistedState.icsSubscriptions = [];
    if (!persistedState.settings || typeof persistedState.settings !== 'object') persistedState.settings = {};
  }

  async function syncOneSubscription({ id, url, name, provider, memberId, timeZone }, { commit = true } = {}) {
    ensureStateObject();
    const existing = id ? persistedState.icsSubscriptions.find(s => s.id === id) : null;
    const feedUrl = String(url || existing?.url || '').trim();
    if (!feedUrl) throw Object.assign(new Error('Calendar URL is required'), { statusCode: 400 });

    const subId = existing?.id || id || ('sub_' + randomUUID().slice(0, 8));
    const resolvedProvider = detectProvider(feedUrl, provider || existing?.provider);
    const resolvedMemberId = memberId !== undefined ? memberId : (existing?.memberId || persistedState.members?.[0]?.id || null);
    const tz = normalizeTimeZone(timeZone || persistedState.settings.timeZone || 'America/Los_Angeles');

    const icsText = await fetchSafeICS(feedUrl, { allowLocalForTest: allowLocalIcsForTest });
    const parsed = parseICS(icsText, {
      memberId: resolvedMemberId,
      subId,
      targetTimeZone: tz
    });

    persistedState.events = persistedState.events.filter(ev => ev.subId !== subId);
    persistedState.events.push(...parsed.events);

    let defaultHost = 'Calendar';
    try { defaultHost = new URL(normalizeCalendarUrl(feedUrl)).hostname; } catch {}

    const resolvedName = String(name || '').trim() || existing?.name || parsed.calendarName || defaultHost;
    const nowIso = new Date().toISOString();
    const nowDisplay = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hour: 'numeric',
      minute: '2-digit'
    }).format(new Date());

    const subRecord = {
      id: subId,
      name: resolvedName,
      url: feedUrl,
      provider: resolvedProvider,
      memberId: resolvedMemberId,
      eventCount: parsed.events.length,
      lastSynced: nowDisplay,
      lastSyncedIso: nowIso,
      lastError: null
    };

    const idx = persistedState.icsSubscriptions.findIndex(s => s.id === subId);
    if (idx >= 0) persistedState.icsSubscriptions[idx] = subRecord;
    else persistedState.icsSubscriptions.push(subRecord);

    if (commit) await saveAndBroadcast('server-sync');
    return { subscription: subRecord, eventCount: parsed.events.length };
  }

  async function syncAllSubscriptions() {
    ensureStateObject();
    const results = [];
    let changed = false;
    for (const sub of [...persistedState.icsSubscriptions]) {
      try {
        const res = await syncOneSubscription(sub, { commit: false });
        results.push({ id: sub.id, ok: true, eventCount: res.eventCount });
        changed = true;
      } catch (err) {
        sub.lastError = err?.message || 'Sync failed';
        results.push({ id: sub.id, ok: false, error: sub.lastError });
        changed = true;
      }
    }
    if (changed) await saveAndBroadcast('server-sync');
    return results;
  }

  async function syncWeather({ lat, lon, locationName, units, autoDetect = false, allowSelfLookup = false, clientIp = null, source = '' } = {}, { commit = true } = {}) {
    ensureStateObject();
    const prev = persistedState.settings.weather || {};
    const resolvedUnits = (units === 'celsius' || units === 'fahrenheit') ? units : (prev.units || 'fahrenheit');

    let resolvedLat;
    let resolvedLon;
    let resolvedName = String(locationName || '').trim();
    let resolvedSource = String(source || '').trim();

    if (lat !== undefined && lon !== undefined && Number.isFinite(Number(lat)) && Number.isFinite(Number(lon))) {
      resolvedLat = Number(lat);
      resolvedLon = Number(lon);
      if (!resolvedName) {
        resolvedName = (await weatherClient.reverseGeocode(resolvedLat, resolvedLon)) || '';
      }
      resolvedSource = resolvedSource || 'gps';
    } else if (autoDetect) {
      const detected = await weatherClient.detectLocationByIP(clientIp, { allowSelfLookup });
      if (!detected) return null;
      resolvedLat = detected.lat;
      resolvedLon = detected.lon;
      resolvedName = resolvedName || detected.locationName;
      resolvedSource = resolvedSource || 'ip';
    } else if (Number.isFinite(Number(prev.lat)) && Number.isFinite(Number(prev.lon))) {
      resolvedLat = Number(prev.lat);
      resolvedLon = Number(prev.lon);
      resolvedName = resolvedName || prev.locationName || '';
      resolvedSource = resolvedSource || prev.source || 'refresh';
    } else {
      throw Object.assign(new Error('Provide coordinates, search for a city, or enable auto-detect'), { statusCode: 400 });
    }

    const snapshot = await weatherClient.fetchForecast({
      lat: resolvedLat,
      lon: resolvedLon,
      units: resolvedUnits,
      locationName: resolvedName,
      source: resolvedSource
    });

    persistedState.settings.weather = snapshot;
    persistedState.settings.weatherNote = formatWeatherSummary(snapshot);
    if (commit) await saveAndBroadcast('server-sync');
    return snapshot;
  }

  const heartbeat = setInterval(() => {
    for (const res of sseClients) {
      try {
        res.write(': ping\n\n');
      } catch {
        sseClients.delete(res);
      }
    }
  }, 25000);
  heartbeat.unref();

  let autoSyncTimer = null;
  if (autoSyncMs > 0) {
    autoSyncTimer = setInterval(() => {
      if (persistedState?.icsSubscriptions?.length) {
        syncAllSubscriptions().catch(() => {});
      }
    }, autoSyncMs);
    autoSyncTimer.unref();
  }

  let weatherAutoSyncTimer = null;
  if (weatherAutoSyncMs > 0) {
    weatherAutoSyncTimer = setInterval(() => {
      const w = persistedState?.settings?.weather;
      if (w?.mode === 'live' && Number.isFinite(Number(w.lat)) && Number.isFinite(Number(w.lon))) {
        syncWeather({ source: w.source || 'refresh' }).catch(() => {});
      }
    }, weatherAutoSyncMs);
    weatherAutoSyncTimer.unref();
  }

  const server = http.createServer(async (req, res) => {
    try {
      const urlObj = new URL(req.url || '/', 'http://localhost');
      const pathname = urlObj.pathname;

      if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
        let html = await fs.readFile(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
        const injection = `<link rel="stylesheet" href="/theme.css" />\n  <link rel="manifest" href="/manifest.json" />\n  <script>window.__RHTHM_API_BASE__="/api";</script>\n</head>`;
        html = html.replace('</head>', injection);
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end(html);
        return;
      }

      if (req.method === 'GET' && pathname === '/theme.css') {
        const css = await fs.readFile(path.join(PUBLIC_DIR, 'theme.css'), 'utf8');
        res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8' });
        res.end(css);
        return;
      }

      if (req.method === 'GET' && pathname === '/manifest.json') {
        const mf = await fs.readFile(path.join(PUBLIC_DIR, 'manifest.json'), 'utf8');
        res.writeHead(200, { 'Content-Type': 'application/manifest+json; charset=utf-8' });
        res.end(mf);
        return;
      }

      if (req.method === 'GET' && pathname === '/api/health') {
        sendJson(res, 200, { ok: true, revision, clients: sseClients.size });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/state') {
        sendJson(res, 200, { revision, state: persistedState });
        return;
      }

      if (req.method === 'PUT' && pathname === '/api/state') {
        const body = await readJsonBody(req, 5 * 1024 * 1024);
        const nextState = body && typeof body.state === 'object' ? body.state : null;
        if (!nextState || Array.isArray(nextState)) {
          sendJson(res, 400, { error: 'Missing state object' });
          return;
        }
        persistedState = nextState;
        const clientId = String(req.headers['x-rhthm-client'] || '');
        await saveAndBroadcast(clientId);
        sendJson(res, 200, { ok: true, revision });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/events') {
        res.writeHead(200, {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          'Connection': 'keep-alive',
          'X-Accel-Buffering': 'no'
        });
        res.write(`event: ready\ndata: ${JSON.stringify({ revision })}\n\n`);
        sseClients.add(res);
        req.on('close', () => {
          sseClients.delete(res);
        });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/export.ics') {
        const includeDinners = urlObj.searchParams.get('dinners') !== '0';
        const ics = buildICSFromState(persistedState || {}, { includeDinners });
        res.writeHead(200, {
          'Content-Type': 'text/calendar; charset=utf-8',
          'Content-Disposition': 'attachment; filename="rhthm-calendar.ics"'
        });
        res.end(ics);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/ics/fetch') {
        const body = await readJsonBody(req, 64 * 1024);
        const icsText = await fetchSafeICS(body?.url, { allowLocalForTest: allowLocalIcsForTest });
        sendJson(res, 200, { icsText });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/calendars/sync') {
        const body = await readJsonBody(req, 64 * 1024);
        const result = await syncOneSubscription(body || {});
        sendJson(res, 200, { ok: true, ...result, revision, state: persistedState });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/calendars/sync-all') {
        const results = await syncAllSubscriptions();
        sendJson(res, 200, { ok: true, results, revision, state: persistedState });
        return;
      }

      if (req.method === 'DELETE' && pathname.startsWith('/api/calendars/')) {
        const id = decodeURIComponent(pathname.slice('/api/calendars/'.length));
        ensureStateObject();
        persistedState.icsSubscriptions = persistedState.icsSubscriptions.filter(s => s.id !== id);
        persistedState.events = persistedState.events.filter(ev => ev.subId !== id);
        await saveAndBroadcast('server-sync');
        sendJson(res, 200, { ok: true, revision, state: persistedState });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/weather/search') {
        const q = urlObj.searchParams.get('q') || '';
        const results = await weatherClient.searchLocations(q);
        sendJson(res, 200, { ok: true, results });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/weather/sync') {
        const body = await readJsonBody(req, 16 * 1024);
        const clientIp = extractClientIP(req);
        if (body?.silent === true && body?.autoDetect === true) {
          try {
            const weather = await syncWeather({ ...body, clientIp, allowSelfLookup: false });
            if (!weather) {
              sendJson(res, 200, { ok: false, skipped: true });
              return;
            }
            sendJson(res, 200, { ok: true, weather, revision, state: persistedState });
          } catch {
            sendJson(res, 200, { ok: false, skipped: true });
          }
          return;
        }
        const weather = await syncWeather({
          ...body,
          clientIp,
          allowSelfLookup: !!body?.autoDetect
        });
        if (!weather) {
          throw Object.assign(new Error('Could not detect location automatically. Try GPS or search by city.'), { statusCode: 502 });
        }
        sendJson(res, 200, { ok: true, weather, revision, state: persistedState });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/photos') {
        const body = await readJsonBody(req, 7 * 1024 * 1024);
        const mime = String(body?.mimeType || '').toLowerCase();
        const extMap = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/webp': 'webp' };
        const ext = extMap[mime];
        if (!ext || typeof body?.dataBase64 !== 'string') {
          sendJson(res, 400, { error: 'Supported image types: png, jpeg, webp' });
          return;
        }
        const rawBuf = Buffer.from(body.dataBase64, 'base64');
        if (!rawBuf.length || rawBuf.length > 5 * 1024 * 1024) {
          sendJson(res, 400, { error: 'Image must be non-empty and under 5MB' });
          return;
        }
        const id = randomUUID();
        const fileName = `${id}.${ext}`;
        await fs.writeFile(path.join(photosDir, fileName), rawBuf);
        sendJson(res, 201, { id, url: `/api/photos/${fileName}` });
        return;
      }

      if (req.method === 'GET' && pathname.startsWith('/api/photos/')) {
        const file = pathname.slice('/api/photos/'.length);
        if (!/^[a-f0-9-]{36}\.(png|jpg|jpeg|webp)$/i.test(file)) {
          sendJson(res, 400, { error: 'Invalid photo filename' });
          return;
        }
        const target = path.join(photosDir, file);
        try {
          const data = await fs.readFile(target);
          const ext = path.extname(file).toLowerCase();
          const ct = ext === '.png' ? 'image/png' : ext === '.webp' ? 'image/webp' : 'image/jpeg';
          res.writeHead(200, { 'Content-Type': ct, 'Cache-Control': 'public, max-age=31536000, immutable' });
          res.end(data);
        } catch {
          sendJson(res, 404, { error: 'Photo not found' });
        }
        return;
      }

      sendJson(res, 404, { error: 'Not found' });
    } catch (err) {
      const code = err?.statusCode || 500;
      sendJson(res, code, { error: err?.message || 'Internal server error' });
    }
  });

  server.on('close', () => {
    clearInterval(heartbeat);
    if (autoSyncTimer) clearInterval(autoSyncTimer);
    if (weatherAutoSyncTimer) clearInterval(weatherAutoSyncTimer);
  });
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3847);
  const dataDir = process.env.DATA_DIR || path.join(__dirname, 'data');
  const srv = await createServer({ dataDir });
  srv.listen(port, '0.0.0.0', () => {
    console.log(`RHTHM running at http://0.0.0.0:${port}`);
  });
  const shutdown = () => {
    srv.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
