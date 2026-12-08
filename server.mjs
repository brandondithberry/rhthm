import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import dns from 'node:dns/promises';
import net from 'node:net';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { parseICS, buildICSFromState, normalizeTimeZone } from './ics.mjs';
import { createWeatherClient, extractClientIP, formatWeatherSummary } from './weather.mjs';
import { createGoogleAuthStore, createGoogleClient, createPkcePair, parseCookies } from './google.mjs';
import { RECIPE_CATEGORIES, HIGH_RATED_DINNER_RECIPES } from './recipes.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, 'public');

const SERVER_AISLE_RULES = [
  ['Produce', ['apple','avocado','banana','basil','berry','berries','broccoli','carrot','celery','cilantro','corn','cucumber','garlic','ginger','grape','herb','kale','lemon','lettuce','lime','mushroom','onion','orange','parsley','peach','pear','pepper','potato','romaine','spinach','squash','strawberry','tomato','zucchini','salad']],
  ['Meat & Seafood', ['bacon','beef','chicken','cod','fish','ham','lamb','pork','salmon','sausage','shrimp','steak','tuna','turkey','wings','breast']],
  ['Dairy', ['butter','cheddar','cheese','cream','egg','eggs','feta','milk','mozzarella','parmesan','ricotta','yogurt']],
  ['Bakery', ['bagel','baguette','bread','brioche','bun','buns','croissant','naan','pita','roll','sourdough','tortilla','tortillas','crust']],
  ['Pantry', ['bean','beans','broth','cereal','chickpea','coffee','flour','honey','jam','ketchup','maple','mustard','noodle','oats','oil','pasta','peanut butter','rice','salsa','salt','sauce','soy sauce','spice','stock','sugar','tea','vinegar']],
  ['Frozen', ['edamame','frozen','ice cream','peas','pizza','waffle','fries']],
  ['Household', ['foil','bag','bags','bleach','cleaner','detergent','soap','napkin','paper towel','sponge','tissue','toilet paper','trash bag','ziploc','toothpaste','shampoo']]
];

function guessAisleServer(text) {
  const low = String(text || '').toLowerCase();
  for (const [aisle, words] of SERVER_AISLE_RULES) {
    if (words.some(w => low.includes(w))) return aisle;
  }
  return 'Other';
}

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
  weatherFetch = fetch,
  googleConfig = null,
  googleFetch = fetch
} = {}) {
  const weatherClient = createWeatherClient({ fetchImpl: weatherFetch });
  const photosDir = path.join(dataDir, 'photos');
  const statePath = path.join(dataDir, 'rhthm-state.json');
  await fs.mkdir(photosDir, { recursive: true });

  const gCfg = {
    clientId: String(googleConfig?.clientId ?? process.env.GOOGLE_CLIENT_ID ?? '').trim(),
    clientSecret: String(googleConfig?.clientSecret ?? process.env.GOOGLE_CLIENT_SECRET ?? '').trim(),
    publicBaseUrl: String(googleConfig?.publicBaseUrl ?? process.env.PUBLIC_BASE_URL ?? '').trim().replace(/\/+$/, '')
  };
  const authStore = createGoogleAuthStore({ authPath: path.join(dataDir, 'rhthm-auth.json') });
  await authStore.load();
  const googleClient = createGoogleClient({
    clientId: gCfg.clientId,
    clientSecret: gCfg.clientSecret,
    fetchImpl: googleFetch,
    authStore
  });
  const pendingOAuthStates = new Map();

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

  function resolveBaseUrl(req) {
    if (gCfg.publicBaseUrl) return gCfg.publicBaseUrl;
    const protoHdr = String(req.headers?.['x-forwarded-proto'] || '').split(',')[0].trim();
    const proto = protoHdr || (req.socket?.encrypted ? 'https' : 'http');
    const host = String(req.headers?.host || 'localhost');
    return `${proto}://${host}`;
  }

  function isHttpsRequest(req) {
    return resolveBaseUrl(req).startsWith('https://');
  }

  function getAuthContext(req) {
    const cookies = parseCookies(req.headers?.cookie);
    const rawSessionToken = cookies.rhthm_session || '';
    const sessInfo = authStore.getSession(rawSessionToken);
    const ga = persistedState?.settings?.googleAuth || {};
    const requireSignIn = Boolean(ga.requireSignIn);
    const allowedEmails = Array.isArray(ga.allowedEmails)
      ? ga.allowedEmails.map(e => String(e || '').trim().toLowerCase()).filter(Boolean)
      : [];
    const rawUser = sessInfo?.account || null;
    const userAllowed = rawUser
      ? (allowedEmails.length === 0 || allowedEmails.includes(String(rawUser.email || '').toLowerCase()))
      : false;
    const authRequired = Boolean(requireSignIn && googleClient.isConfigured() && (!rawUser || !userAllowed));
    return {
      rawSessionToken,
      rawUser,
      user: (!requireSignIn || userAllowed) ? rawUser : null,
      userAllowed,
      requireSignIn,
      allowedEmails,
      authRequired
    };
  }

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
        settings: {
          familyName: 'Our Family',
          timeZone: 'America/Los_Angeles',
          googleAuth: { requireSignIn: false, allowedEmails: [] }
        },
        members: [],
        events: [],
        recipes: [],
        lists: [],
        photos: [],
        icsSubscriptions: [],
        googleCalendarLinks: [],
        googleTaskLinks: []
      };
    }
    if (!Array.isArray(persistedState.events)) persistedState.events = [];
    if (!Array.isArray(persistedState.recipes)) persistedState.recipes = [];
    if (!Array.isArray(persistedState.lists)) persistedState.lists = [];
    if (!Array.isArray(persistedState.photos)) persistedState.photos = [];
    if (!Array.isArray(persistedState.icsSubscriptions)) persistedState.icsSubscriptions = [];
    if (!Array.isArray(persistedState.googleCalendarLinks)) persistedState.googleCalendarLinks = [];
    if (!Array.isArray(persistedState.googleTaskLinks)) persistedState.googleTaskLinks = [];
    if (!persistedState.settings || typeof persistedState.settings !== 'object') persistedState.settings = {};
    if (!persistedState.settings.googleAuth || typeof persistedState.settings.googleAuth !== 'object') {
      persistedState.settings.googleAuth = { requireSignIn: false, allowedEmails: [] };
    }
    if (!Array.isArray(persistedState.settings.googleAuth.allowedEmails)) {
      persistedState.settings.googleAuth.allowedEmails = [];
    }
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

  async function syncOneGoogleCalendarLink(link, { commit = true } = {}) {
    ensureStateObject();
    const tz = normalizeTimeZone(persistedState.settings.timeZone || 'America/Los_Angeles');
    const resolvedMemberId = link.memberId !== undefined ? link.memberId : (persistedState.members?.[0]?.id || null);
    const pulled = await googleClient.listCalendarEvents(link.accountId, link.calendarId, {
      memberId: resolvedMemberId,
      linkId: link.id,
      targetTimeZone: tz
    });

    const prevByGoogleId = new Map();
    for (const ev of persistedState.events) {
      if (ev.googleLinkId === link.id && ev.googleEventId) {
        prevByGoogleId.set(ev.googleEventId, ev);
      }
    }

    const mergedEvents = pulled.map(ev => {
      const prev = prevByGoogleId.get(ev.googleEventId);
      if (prev && Array.isArray(prev.memberIds) && prev.memberIds.length) {
        return { ...ev, memberIds: prev.memberIds };
      }
      return ev;
    });

    persistedState.events = persistedState.events.filter(ev => ev.googleLinkId !== link.id);
    persistedState.events.push(...mergedEvents);

    const nowDisplay = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hour: 'numeric',
      minute: '2-digit'
    }).format(new Date());

    const updatedLink = {
      ...link,
      memberId: resolvedMemberId,
      eventCount: mergedEvents.length,
      lastSynced: nowDisplay,
      lastSyncedIso: new Date().toISOString(),
      lastError: null
    };
    const idx = persistedState.googleCalendarLinks.findIndex(l => l.id === link.id);
    if (idx >= 0) persistedState.googleCalendarLinks[idx] = updatedLink;
    else persistedState.googleCalendarLinks.push(updatedLink);

    if (commit) await saveAndBroadcast('server-sync');
    return { link: updatedLink, eventCount: mergedEvents.length };
  }

  async function syncAllGoogleCalendarLinks() {
    ensureStateObject();
    const results = [];
    let changed = false;
    for (const link of [...persistedState.googleCalendarLinks]) {
      try {
        const res = await syncOneGoogleCalendarLink(link, { commit: false });
        results.push({ id: link.id, ok: true, eventCount: res.eventCount });
        changed = true;
      } catch (err) {
        link.lastError = err?.message || 'Google Calendar sync failed';
        results.push({ id: link.id, ok: false, error: link.lastError });
        changed = true;
      }
    }
    if (changed) await saveAndBroadcast('server-sync');
    return results;
  }

  async function syncOneGoogleTaskLink(link, { commit = true } = {}) {
    ensureStateObject();
    const tz = normalizeTimeZone(persistedState.settings.timeZone || 'America/Los_Angeles');
    let targetList = persistedState.lists.find(l => l.id === link.localListId);
    if (!targetList) {
      targetList = {
        id: link.localListId || ('lst_gt_' + randomUUID().slice(0, 8)),
        name: link.taskListTitle || 'Google Tasks',
        isGrocery: /grocer|shop/i.test(link.taskListTitle || ''),
        items: [],
        googleTaskLinkId: link.id
      };
      persistedState.lists.push(targetList);
      link.localListId = targetList.id;
    }
    targetList.googleTaskLinkId = link.id;
    if (!Array.isArray(targetList.items)) targetList.items = [];

    const remoteTasks = await googleClient.listTasks(link.accountId, link.taskListId);
    const remoteById = new Map(remoteTasks.map(t => [t.id, t]));
    const localByGoogleId = new Map();
    const localByTitle = new Map();
    for (const item of targetList.items) {
      if (item.googleTaskId) localByGoogleId.set(item.googleTaskId, item);
      else localByTitle.set(String(item.text || '').trim().toLowerCase(), item);
    }

    const nextItems = [];
    const pushedRemoteIds = new Set();

    // Keep & update existing items matched on Google, plus push unlinked local items to Google
    for (const item of targetList.items) {
      if (item.googleTaskId) {
        const remote = remoteById.get(item.googleTaskId);
        if (remote) {
          nextItems.push({
            ...item,
            text: remote.title,
            checked: remote.checked,
            note: remote.notes || item.note || '',
            googleTaskId: remote.id
          });
          pushedRemoteIds.add(remote.id);
        }
        // If item had googleTaskId and is missing on remote, it was deleted on Google -> omit
      } else {
        const matchedRemote = remoteTasks.find(
          r => !pushedRemoteIds.has(r.id) && r.title.trim().toLowerCase() === String(item.text || '').trim().toLowerCase()
        );
        if (matchedRemote) {
          nextItems.push({
            ...item,
            text: matchedRemote.title,
            checked: matchedRemote.checked,
            note: matchedRemote.notes || item.note || '',
            googleTaskId: matchedRemote.id
          });
          pushedRemoteIds.add(matchedRemote.id);
        } else if (String(item.text || '').trim()) {
          try {
            const created = await googleClient.createTask(link.accountId, link.taskListId, {
              title: item.text,
              notes: item.note || '',
              checked: Boolean(item.checked)
            });
            nextItems.push({ ...item, googleTaskId: created.id });
          } catch {
            nextItems.push(item);
          }
        }
      }
    }

    // Add newly discovered remote tasks not yet locally tracked
    for (const remote of remoteTasks) {
      if (pushedRemoteIds.has(remote.id) || localByGoogleId.has(remote.id)) continue;
      if (localByTitle.has(remote.title.trim().toLowerCase())) continue;
      nextItems.unshift({
        id: 'gli_' + randomUUID().slice(0, 8),
        text: remote.title,
        aisle: targetList.isGrocery ? guessAisleServer(remote.title) : 'Other',
        checked: Boolean(remote.checked),
        note: remote.notes || '',
        googleTaskId: remote.id
      });
    }

    targetList.items = nextItems;

    const nowDisplay = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hour: 'numeric',
      minute: '2-digit'
    }).format(new Date());

    const updatedLink = {
      ...link,
      localListId: targetList.id,
      itemCount: targetList.items.length,
      lastSynced: nowDisplay,
      lastSyncedIso: new Date().toISOString(),
      lastError: null
    };
    const idx = persistedState.googleTaskLinks.findIndex(l => l.id === link.id);
    if (idx >= 0) persistedState.googleTaskLinks[idx] = updatedLink;
    else persistedState.googleTaskLinks.push(updatedLink);

    if (commit) await saveAndBroadcast('server-sync');
    return { link: updatedLink, list: targetList, itemCount: targetList.items.length };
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
      if (persistedState?.googleCalendarLinks?.length && googleClient.isConfigured()) {
        syncAllGoogleCalendarLinks().catch(() => {});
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
        const injection = `<link rel="icon" type="image/png" sizes="64x64" href="/favicon.png?v=3" />\n  <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png?v=3" />\n  <meta name="apple-mobile-web-app-capable" content="yes" />\n  <meta name="apple-mobile-web-app-title" content="RHTHM" />\n  <link rel="stylesheet" href="/theme.css" />\n  <link rel="manifest" href="/manifest.json" />\n  <script>window.__RHTHM_API_BASE__="/api";</script>\n</head>`;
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

      const staticPngs = ['/favicon.png', '/apple-touch-icon.png', '/icon-192.png', '/icon-512.png', '/logo-1024.png'];
      if (req.method === 'GET' && staticPngs.includes(pathname)) {
        const png = await fs.readFile(path.join(PUBLIC_DIR, pathname.slice(1)));
        res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' });
        res.end(png);
        return;
      }

      const authCtx = getAuthContext(req);
      const isPublicApi = pathname === '/api/health'
        || pathname === '/api/export.ics'
        || pathname.startsWith('/api/auth/');
      if (pathname.startsWith('/api/') && !isPublicApi && authCtx.authRequired) {
        sendJson(res, 401, { error: 'Sign in with Google required', authRequired: true });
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

      if (req.method === 'GET' && pathname === '/api/recipes/catalog') {
        sendJson(res, 200, {
          ok: true,
          categories: RECIPE_CATEGORIES,
          count: HIGH_RATED_DINNER_RECIPES.length,
          recipes: HIGH_RATED_DINNER_RECIPES
        });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/recipes/catalog/import') {
        ensureStateObject();
        const existingIds = new Set(persistedState.recipes.map(r => String(r?.id || '')));
        const existingTitles = new Set(persistedState.recipes.map(r => String(r?.title || '').trim().toLowerCase()));
        let addedCount = 0;
        for (const rec of HIGH_RATED_DINNER_RECIPES) {
          const titleKey = String(rec.title || '').trim().toLowerCase();
          if (existingIds.has(rec.id) || (titleKey && existingTitles.has(titleKey))) continue;
          persistedState.recipes.push(structuredClone(rec));
          existingIds.add(rec.id);
          if (titleKey) existingTitles.add(titleKey);
          addedCount += 1;
        }
        if (addedCount > 0) {
          await saveAndBroadcast('server-sync');
        }
        sendJson(res, 200, {
          ok: true,
          addedCount,
          totalCount: persistedState.recipes.length,
          revision,
          state: persistedState
        });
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

      if (req.method === 'GET' && pathname === '/api/auth/me') {
        const redirectUri = `${resolveBaseUrl(req)}/api/auth/google/callback`;
        sendJson(res, 200, {
          ok: true,
          configured: googleClient.isConfigured(),
          redirectUri,
          requireSignIn: authCtx.requireSignIn,
          allowedEmails: authCtx.authRequired ? [] : authCtx.allowedEmails,
          authRequired: authCtx.authRequired,
          user: authCtx.user,
          accounts: authCtx.authRequired ? [] : authStore.listPublicAccounts()
        });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/auth/google/start') {
        const redirectUri = `${resolveBaseUrl(req)}/api/auth/google/callback`;
        const { codeVerifier, codeChallenge, state } = createPkcePair();
        const now = Date.now();
        for (const [k, v] of pendingOAuthStates.entries()) {
          if (now - v.createdAt > 10 * 60 * 1000) pendingOAuthStates.delete(k);
        }
        pendingOAuthStates.set(state, { codeVerifier, redirectUri, createdAt: now });
        const loginHint = urlObj.searchParams.get('login_hint') || '';
        const authUrl = googleClient.buildAuthUrl({ redirectUri, state, codeChallenge, loginHint });
        res.writeHead(302, { Location: authUrl, 'Cache-Control': 'no-store' });
        res.end();
        return;
      }

      if (req.method === 'GET' && pathname === '/api/auth/google/callback') {
        const oauthErr = urlObj.searchParams.get('error');
        if (oauthErr) {
          res.writeHead(302, { Location: `/?auth_error=${encodeURIComponent(oauthErr)}` });
          res.end();
          return;
        }
        const code = urlObj.searchParams.get('code') || '';
        const stateParam = urlObj.searchParams.get('state') || '';
        const pending = pendingOAuthStates.get(stateParam);
        pendingOAuthStates.delete(stateParam);
        if (!pending || !code) {
          res.writeHead(302, { Location: '/?auth_error=invalid_state' });
          res.end();
          return;
        }
        let exchanged;
        try {
          exchanged = await googleClient.exchangeCode({
            code,
            codeVerifier: pending.codeVerifier,
            redirectUri: pending.redirectUri
          });
        } catch (err) {
          res.writeHead(302, { Location: `/?auth_error=${encodeURIComponent(err?.message || 'oauth_failed')}` });
          res.end();
          return;
        }

        const ga = persistedState?.settings?.googleAuth || {};
        const allow = Array.isArray(ga.allowedEmails)
          ? ga.allowedEmails.map(e => String(e || '').trim().toLowerCase()).filter(Boolean)
          : [];
        if ((ga.requireSignIn || allow.length > 0) && allow.length > 0 && !allow.includes(exchanged.profile.email.toLowerCase())) {
          res.writeHead(302, { Location: '/?auth_error=not_allowed' });
          res.end();
          return;
        }

        const account = await authStore.upsertAccount(exchanged.profile, exchanged.tokens);
        const sessionToken = await authStore.createSession(account.id);
        const cookieFlags = ['HttpOnly', 'Path=/', 'SameSite=Lax', 'Max-Age=2592000', ...(isHttpsRequest(req) ? ['Secure'] : [])];
        res.writeHead(302, {
          'Set-Cookie': `rhthm_session=${encodeURIComponent(sessionToken)}; ${cookieFlags.join('; ')}`,
          Location: '/?google_connected=1',
          'Cache-Control': 'no-store'
        });
        res.end();
        return;
      }

      if (req.method === 'POST' && pathname === '/api/auth/logout') {
        await authStore.deleteSession(authCtx.rawSessionToken);
        const cookieFlags = ['HttpOnly', 'Path=/', 'SameSite=Lax', 'Max-Age=0', ...(isHttpsRequest(req) ? ['Secure'] : [])];
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          'Set-Cookie': `rhthm_session=; ${cookieFlags.join('; ')}`
        });
        res.end(JSON.stringify({ ok: true }));
        return;
      }

      if (req.method === 'DELETE' && pathname.startsWith('/api/auth/google/accounts/')) {
        if (authCtx.authRequired) {
          sendJson(res, 401, { error: 'Sign in with Google required', authRequired: true });
          return;
        }
        const id = decodeURIComponent(pathname.slice('/api/auth/google/accounts/'.length));
        const wasCurrentUser = authCtx.rawUser?.id === id;
        await authStore.removeAccount(id);
        ensureStateObject();
        const removedCalLinkIds = new Set(persistedState.googleCalendarLinks.filter(l => l.accountId === id).map(l => l.id));
        persistedState.googleCalendarLinks = persistedState.googleCalendarLinks.filter(l => l.accountId !== id);
        persistedState.events = persistedState.events.filter(ev => !removedCalLinkIds.has(ev.googleLinkId));
        const removedTaskLinkIds = new Set(persistedState.googleTaskLinks.filter(l => l.accountId === id).map(l => l.id));
        persistedState.googleTaskLinks = persistedState.googleTaskLinks.filter(l => l.accountId !== id);
        for (const lst of persistedState.lists) {
          if (removedTaskLinkIds.has(lst.googleTaskLinkId)) delete lst.googleTaskLinkId;
        }
        await saveAndBroadcast('server-sync');
        if (wasCurrentUser) {
          const cookieFlags = ['HttpOnly', 'Path=/', 'SameSite=Lax', 'Max-Age=0', ...(isHttpsRequest(req) ? ['Secure'] : [])];
          res.writeHead(200, {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
            'Set-Cookie': `rhthm_session=; ${cookieFlags.join('; ')}`
          });
          res.end(JSON.stringify({ ok: true, accounts: authStore.listPublicAccounts(), revision, state: persistedState }));
          return;
        }
        sendJson(res, 200, { ok: true, accounts: authStore.listPublicAccounts(), revision, state: persistedState });
        return;
      }

      if (req.method === 'PUT' && pathname === '/api/auth/settings') {
        if (authCtx.authRequired) {
          sendJson(res, 401, { error: 'Sign in with Google required', authRequired: true });
          return;
        }
        const body = await readJsonBody(req, 16 * 1024);
        ensureStateObject();
        const nextRequire = Boolean(body?.requireSignIn);
        if (nextRequire && !googleClient.isConfigured()) {
          throw Object.assign(new Error('Configure GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET first'), { statusCode: 400 });
        }
        if (nextRequire && !authCtx.rawUser) {
          throw Object.assign(new Error('Sign in with your Google account before enabling the login gate'), { statusCode: 400 });
        }
        const rawAllowed = Array.isArray(body?.allowedEmails)
          ? body.allowedEmails
          : String(body?.allowedEmails || '').split(/[\s,;]+/);
        const emailSet = new Set(
          rawAllowed.map(e => String(e || '').trim().toLowerCase()).filter(e => e.includes('@'))
        );
        if (nextRequire && authCtx.rawUser?.email) {
          emailSet.add(authCtx.rawUser.email.toLowerCase());
        }
        persistedState.settings.googleAuth = {
          requireSignIn: nextRequire,
          allowedEmails: [...emailSet]
        };
        await saveAndBroadcast('server-sync');
        sendJson(res, 200, {
          ok: true,
          googleAuth: persistedState.settings.googleAuth,
          revision,
          state: persistedState
        });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/google/calendars') {
        const accountId = urlObj.searchParams.get('accountId') || authCtx.user?.id || authStore.listPublicAccounts()[0]?.id;
        if (!accountId) throw Object.assign(new Error('Connect a Google account first'), { statusCode: 400 });
        const calendars = await googleClient.listCalendars(accountId);
        sendJson(res, 200, { ok: true, accountId, calendars });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/google/calendars/connect') {
        const body = await readJsonBody(req, 32 * 1024);
        const accountId = body?.accountId || authCtx.user?.id || authStore.listPublicAccounts()[0]?.id;
        const calendarId = String(body?.calendarId || '').trim();
        if (!accountId || !calendarId) {
          throw Object.assign(new Error('accountId and calendarId are required'), { statusCode: 400 });
        }
        ensureStateObject();
        const existing = persistedState.googleCalendarLinks.find(
          l => l.accountId === accountId && l.calendarId === calendarId
        );
        const link = existing || {
          id: 'gcal_' + randomUUID().slice(0, 8),
          accountId,
          calendarId,
          calendarName: String(body?.calendarName || calendarId),
          memberId: body?.memberId || persistedState.members?.[0]?.id || null,
          accessRole: String(body?.accessRole || 'owner')
        };
        if (body?.calendarName) link.calendarName = String(body.calendarName);
        if (body?.memberId !== undefined) link.memberId = body.memberId;
        const result = await syncOneGoogleCalendarLink(link, { commit: true });
        sendJson(res, 200, { ok: true, ...result, revision, state: persistedState });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/google/calendars/sync') {
        const body = await readJsonBody(req, 16 * 1024);
        ensureStateObject();
        if (body?.linkId) {
          const link = persistedState.googleCalendarLinks.find(l => l.id === body.linkId);
          if (!link) throw Object.assign(new Error('Linked Google calendar not found'), { statusCode: 404 });
          const result = await syncOneGoogleCalendarLink(link, { commit: true });
          sendJson(res, 200, { ok: true, ...result, revision, state: persistedState });
          return;
        }
        const results = await syncAllGoogleCalendarLinks();
        sendJson(res, 200, { ok: true, results, revision, state: persistedState });
        return;
      }

      if (req.method === 'DELETE' && pathname.startsWith('/api/google/calendars/')) {
        const linkId = decodeURIComponent(pathname.slice('/api/google/calendars/'.length));
        ensureStateObject();
        persistedState.googleCalendarLinks = persistedState.googleCalendarLinks.filter(l => l.id !== linkId);
        persistedState.events = persistedState.events.filter(ev => ev.googleLinkId !== linkId);
        await saveAndBroadcast('server-sync');
        sendJson(res, 200, { ok: true, revision, state: persistedState });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/google/events') {
        const body = await readJsonBody(req, 64 * 1024);
        ensureStateObject();
        const ev = body?.event;
        if (!ev || typeof ev !== 'object' || !ev.title || !ev.date) {
          throw Object.assign(new Error('Valid event payload with title and date is required'), { statusCode: 400 });
        }
        const linkId = body?.linkId || ev.googleLinkId;
        const link = persistedState.googleCalendarLinks.find(l => l.id === linkId);
        if (!link) throw Object.assign(new Error('Linked Google calendar not found'), { statusCode: 404 });

        const tz = normalizeTimeZone(persistedState.settings.timeZone || 'America/Los_Angeles');
        const up = await googleClient.upsertCalendarEvent(link.accountId, link.calendarId, ev, { timeZone: tz });
        const savedEvent = {
          ...ev,
          id: ev.id || ('ev_' + randomUUID().slice(0, 8)),
          source: 'google',
          googleAccountId: link.accountId,
          googleCalendarId: link.calendarId,
          googleLinkId: link.id,
          googleEventId: up.googleEventId
        };
        const idx = persistedState.events.findIndex(x => x.id === savedEvent.id);
        if (idx >= 0) persistedState.events[idx] = savedEvent;
        else persistedState.events.push(savedEvent);
        link.eventCount = persistedState.events.filter(x => x.googleLinkId === link.id).length;
        await saveAndBroadcast('server-sync');
        sendJson(res, 200, { ok: true, event: savedEvent, revision, state: persistedState });
        return;
      }

      if (req.method === 'DELETE' && pathname.startsWith('/api/google/events/')) {
        const eventId = decodeURIComponent(pathname.slice('/api/google/events/'.length));
        ensureStateObject();
        const ev = persistedState.events.find(x => x.id === eventId);
        if (ev?.googleAccountId && ev?.googleCalendarId && ev?.googleEventId) {
          await googleClient.deleteCalendarEvent(ev.googleAccountId, ev.googleCalendarId, ev.googleEventId);
        }
        persistedState.events = persistedState.events.filter(x => x.id !== eventId);
        if (ev?.googleLinkId) {
          const link = persistedState.googleCalendarLinks.find(l => l.id === ev.googleLinkId);
          if (link) link.eventCount = persistedState.events.filter(x => x.googleLinkId === link.id).length;
        }
        await saveAndBroadcast('server-sync');
        sendJson(res, 200, { ok: true, revision, state: persistedState });
        return;
      }

      if (req.method === 'GET' && pathname === '/api/google/tasklists') {
        const accountId = urlObj.searchParams.get('accountId') || authCtx.user?.id || authStore.listPublicAccounts()[0]?.id;
        if (!accountId) throw Object.assign(new Error('Connect a Google account first'), { statusCode: 400 });
        const taskLists = await googleClient.listTaskLists(accountId);
        sendJson(res, 200, { ok: true, accountId, taskLists });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/google/tasks/connect') {
        const body = await readJsonBody(req, 32 * 1024);
        const accountId = body?.accountId || authCtx.user?.id || authStore.listPublicAccounts()[0]?.id;
        const taskListId = String(body?.taskListId || '').trim();
        if (!accountId || !taskListId) {
          throw Object.assign(new Error('accountId and taskListId are required'), { statusCode: 400 });
        }
        ensureStateObject();
        let localListId = String(body?.localListId || '').trim();
        if (!localListId) {
          const title = String(body?.taskListTitle || 'Google Tasks').trim();
          const newList = {
            id: 'lst_gt_' + randomUUID().slice(0, 8),
            name: title,
            isGrocery: /grocer|shop/i.test(title),
            items: []
          };
          persistedState.lists.push(newList);
          localListId = newList.id;
        }
        const existing = persistedState.googleTaskLinks.find(
          l => l.accountId === accountId && l.taskListId === taskListId
        );
        const link = existing || {
          id: 'gtask_' + randomUUID().slice(0, 8),
          accountId,
          taskListId,
          taskListTitle: String(body?.taskListTitle || 'Google Tasks'),
          localListId
        };
        if (body?.localListId) link.localListId = localListId;
        if (body?.taskListTitle) link.taskListTitle = String(body.taskListTitle);
        const result = await syncOneGoogleTaskLink(link, { commit: true });
        sendJson(res, 200, { ok: true, ...result, revision, state: persistedState });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/google/tasks/sync') {
        const body = await readJsonBody(req, 16 * 1024);
        ensureStateObject();
        const link = body?.linkId
          ? persistedState.googleTaskLinks.find(l => l.id === body.linkId)
          : persistedState.googleTaskLinks[0];
        if (!link) throw Object.assign(new Error('Linked Google Task list not found'), { statusCode: 404 });
        const result = await syncOneGoogleTaskLink(link, { commit: true });
        sendJson(res, 200, { ok: true, ...result, revision, state: persistedState });
        return;
      }

      if (req.method === 'DELETE' && pathname.startsWith('/api/google/tasks/') && pathname !== '/api/google/tasks/item') {
        const linkId = decodeURIComponent(pathname.slice('/api/google/tasks/'.length));
        ensureStateObject();
        persistedState.googleTaskLinks = persistedState.googleTaskLinks.filter(l => l.id !== linkId);
        for (const lst of persistedState.lists) {
          if (lst.googleTaskLinkId === linkId) delete lst.googleTaskLinkId;
        }
        await saveAndBroadcast('server-sync');
        sendJson(res, 200, { ok: true, revision, state: persistedState });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/google/tasks/item') {
        const body = await readJsonBody(req, 32 * 1024);
        ensureStateObject();
        const listId = String(body?.listId || '');
        const lst = persistedState.lists.find(l => l.id === listId);
        if (!lst) throw Object.assign(new Error('Target list not found'), { statusCode: 404 });
        if (!Array.isArray(lst.items)) lst.items = [];
        const link = persistedState.googleTaskLinks.find(l => l.id === lst.googleTaskLinkId || l.localListId === listId);
        let item = body?.itemId ? lst.items.find(i => i.id === body.itemId) : null;

        if (item) {
          if (body.text !== undefined) item.text = String(body.text).trim();
          if (body.note !== undefined) item.note = String(body.note);
          if (body.checked !== undefined) item.checked = Boolean(body.checked);
          if (body.aisle !== undefined) item.aisle = String(body.aisle);
          if (link) {
            if (item.googleTaskId) {
              await googleClient.updateTask(link.accountId, link.taskListId, item.googleTaskId, {
                title: item.text,
                notes: item.note || '',
                checked: Boolean(item.checked)
              });
            } else {
              const created = await googleClient.createTask(link.accountId, link.taskListId, {
                title: item.text,
                notes: item.note || '',
                checked: Boolean(item.checked)
              });
              item.googleTaskId = created.id;
            }
          }
        } else {
          const text = String(body?.text || '').trim();
          if (!text) throw Object.assign(new Error('Item text is required'), { statusCode: 400 });
          const checked = Boolean(body?.checked);
          const note = String(body?.note || '');
          let googleTaskId = '';
          if (link) {
            const created = await googleClient.createTask(link.accountId, link.taskListId, {
              title: text,
              notes: note,
              checked
            });
            googleTaskId = created.id;
          }
          item = {
            id: 'li_' + randomUUID().slice(0, 8),
            text,
            aisle: body?.aisle || (lst.isGrocery ? guessAisleServer(text) : 'Other'),
            checked,
            note,
            ...(googleTaskId ? { googleTaskId } : {})
          };
          lst.items.unshift(item);
        }
        if (link) link.itemCount = lst.items.length;
        await saveAndBroadcast('server-sync');
        sendJson(res, 200, { ok: true, item, revision, state: persistedState });
        return;
      }

      if (req.method === 'DELETE' && pathname === '/api/google/tasks/item') {
        const body = await readJsonBody(req, 16 * 1024);
        ensureStateObject();
        const listId = String(body?.listId || '');
        const itemId = String(body?.itemId || '');
        const lst = persistedState.lists.find(l => l.id === listId);
        if (!lst) throw Object.assign(new Error('Target list not found'), { statusCode: 404 });
        const item = (lst.items || []).find(i => i.id === itemId);
        const link = persistedState.googleTaskLinks.find(l => l.id === lst.googleTaskLinkId || l.localListId === listId);
        if (item?.googleTaskId && link) {
          await googleClient.deleteTask(link.accountId, link.taskListId, item.googleTaskId);
        }
        lst.items = (lst.items || []).filter(i => i.id !== itemId);
        if (link) link.itemCount = lst.items.length;
        await saveAndBroadcast('server-sync');
        sendJson(res, 200, { ok: true, revision, state: persistedState });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/google/photos/session') {
        const body = await readJsonBody(req, 16 * 1024);
        const accountId = body?.accountId || authCtx.user?.id || authStore.listPublicAccounts()[0]?.id;
        if (!accountId) throw Object.assign(new Error('Connect a Google account first'), { statusCode: 400 });
        const session = await googleClient.createPhotoPickerSession(accountId);
        sendJson(res, 200, { ok: true, accountId, session });
        return;
      }

      if (req.method === 'POST' && pathname === '/api/google/photos/import') {
        const body = await readJsonBody(req, 16 * 1024);
        const accountId = body?.accountId || authCtx.user?.id || authStore.listPublicAccounts()[0]?.id;
        const sessionId = String(body?.sessionId || '').trim();
        if (!accountId || !sessionId) {
          throw Object.assign(new Error('accountId and sessionId are required'), { statusCode: 400 });
        }
        const sess = await googleClient.getPhotoPickerSession(accountId, sessionId);
        if (!sess.mediaItemsSet) {
          sendJson(res, 200, { ok: true, ready: false });
          return;
        }
        const items = await googleClient.listPickedMediaItems(accountId, sessionId);
        ensureStateObject();
        const extMap = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/jpg': 'jpg', 'image/webp': 'webp' };
        const added = [];
        for (const item of items) {
          const dl = await googleClient.downloadPickedPhoto(accountId, item.baseUrl);
          const mimeLow = String(dl.contentType || item.mimeType || 'image/jpeg').split(';')[0].trim().toLowerCase();
          const ext = extMap[mimeLow] || 'jpg';
          const photoUuid = randomUUID();
          const fileName = `${photoUuid}.${ext}`;
          await fs.writeFile(path.join(photosDir, fileName), dl.buffer);
          const photoRecord = {
            id: 'ph_' + randomUUID().slice(0, 8),
            caption: String(item.filename || 'Google Photo').replace(/\.[^.]+$/, ''),
            url: `/api/photos/${fileName}`
          };
          persistedState.photos.unshift(photoRecord);
          added.push(photoRecord);
        }
        await googleClient.deletePhotoPickerSession(accountId, sessionId);
        await saveAndBroadcast('server-sync');
        sendJson(res, 200, {
          ok: true,
          ready: true,
          importedCount: added.length,
          photos: added,
          revision,
          state: persistedState
        });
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
