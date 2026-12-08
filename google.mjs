import fs from 'node:fs/promises';
import crypto from 'node:crypto';

export const GOOGLE_SCOPES = [
  'openid',
  'email',
  'profile',
  'https://www.googleapis.com/auth/calendar',
  'https://www.googleapis.com/auth/tasks',
  'https://www.googleapis.com/auth/photospicker.mediaitems.readonly'
];

const DAY_CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];

export function createPkcePair() {
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  const state = crypto.randomBytes(24).toString('hex');
  return { codeVerifier, codeChallenge, state };
}

export function hashSessionToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken || '')).digest('hex');
}

export function parseCookies(cookieHeader) {
  const out = {};
  if (typeof cookieHeader !== 'string' || !cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

function addDaysISO(iso, days) {
  const [y, m, d] = String(iso).split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function addMinutesLocal(dateIso, timeStr, deltaMins) {
  const [y, m, d] = String(dateIso).split('-').map(Number);
  const [hh, mm] = String(timeStr || '09:00').split(':').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, hh || 0, (mm || 0) + deltaMins, 0));
  const yy = dt.getUTCFullYear();
  const mo = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const da = String(dt.getUTCDate()).padStart(2, '0');
  const h2 = String(dt.getUTCHours()).padStart(2, '0');
  const m2 = String(dt.getUTCMinutes()).padStart(2, '0');
  return { date: `${yy}-${mo}-${da}`, time: `${h2}:${m2}` };
}

function formatIsoInZone(isoStr, timeZone) {
  const ms = Date.parse(isoStr);
  if (!Number.isFinite(ms)) return null;
  const tz = timeZone || 'America/Los_Angeles';
  let parts;
  try {
    parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: tz,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).formatToParts(new Date(ms));
  } catch {
    parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'UTC',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).formatToParts(new Date(ms));
  }
  const map = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const hour = map.hour === '24' ? '00' : map.hour;
  return {
    date: `${map.year}-${map.month}-${map.day}`,
    time: `${hour}:${map.minute}`
  };
}

function shortId(seed) {
  return crypto.createHash('sha256').update(String(seed)).digest('hex').slice(0, 12);
}

export function createGoogleAuthStore({ authPath }) {
  let data = { accounts: {}, sessions: {} };

  function pruneExpiredSessions() {
    const now = Date.now();
    for (const [tokenHash, sess] of Object.entries(data.sessions)) {
      if (!sess || !sess.accountId || !data.accounts[sess.accountId] || Number(sess.expiresAt || 0) <= now) {
        delete data.sessions[tokenHash];
      }
    }
  }

  async function load() {
    try {
      const raw = await fs.readFile(authPath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        data = {
          accounts: parsed.accounts && typeof parsed.accounts === 'object' ? parsed.accounts : {},
          sessions: parsed.sessions && typeof parsed.sessions === 'object' ? parsed.sessions : {}
        };
        pruneExpiredSessions();
      }
    } catch {
      data = { accounts: {}, sessions: {} };
    }
  }

  async function save() {
    pruneExpiredSessions();
    const tmp = `${authPath}.${crypto.randomUUID()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(data, null, 2), { encoding: 'utf8', mode: 0o600 });
    await fs.rename(tmp, authPath);
  }

  function sanitizeAccount(acc) {
    if (!acc) return null;
    return {
      id: acc.id,
      email: acc.email,
      name: acc.name || acc.email,
      picture: acc.picture || '',
      scopes: Array.isArray(acc.scopes) ? acc.scopes : [],
      hasRefreshToken: Boolean(acc.refreshToken),
      connectedAt: acc.connectedAt || null,
      updatedAt: acc.updatedAt || null
    };
  }

  async function upsertAccount(profile, tokens) {
    const id = `g_${String(profile.sub || profile.email).replace(/[^a-zA-Z0-9_-]/g, '')}`;
    const existing = data.accounts[id] || {};
    const now = new Date().toISOString();
    data.accounts[id] = {
      id,
      sub: String(profile.sub || existing.sub || ''),
      email: String(profile.email || existing.email || '').trim().toLowerCase(),
      name: String(profile.name || existing.name || profile.email || 'Google Account').trim(),
      picture: String(profile.picture || existing.picture || ''),
      accessToken: String(tokens.accessToken || existing.accessToken || ''),
      refreshToken: String(tokens.refreshToken || existing.refreshToken || ''),
      expiresAt: Number(tokens.expiresAt || existing.expiresAt || 0),
      scopes: Array.isArray(tokens.scopes) && tokens.scopes.length ? tokens.scopes : (existing.scopes || []),
      connectedAt: existing.connectedAt || now,
      updatedAt: now
    };
    await save();
    return sanitizeAccount(data.accounts[id]);
  }

  function getAccount(id) {
    return data.accounts[id] || null;
  }

  function findAccountByEmail(email) {
    const target = String(email || '').trim().toLowerCase();
    if (!target) return null;
    return Object.values(data.accounts).find(a => String(a.email || '').toLowerCase() === target) || null;
  }

  function listPublicAccounts() {
    return Object.values(data.accounts).map(sanitizeAccount);
  }

  async function removeAccount(id) {
    delete data.accounts[id];
    for (const [tokenHash, sess] of Object.entries(data.sessions)) {
      if (sess?.accountId === id) delete data.sessions[tokenHash];
    }
    await save();
  }

  async function createSession(accountId, ttlMs = 30 * 24 * 60 * 60 * 1000) {
    const rawToken = crypto.randomBytes(32).toString('base64url');
    const tokenHash = hashSessionToken(rawToken);
    data.sessions[tokenHash] = {
      accountId,
      createdAt: Date.now(),
      expiresAt: Date.now() + ttlMs
    };
    await save();
    return rawToken;
  }

  function getSession(rawToken) {
    if (!rawToken) return null;
    const tokenHash = hashSessionToken(rawToken);
    const sess = data.sessions[tokenHash];
    if (!sess || Number(sess.expiresAt || 0) <= Date.now()) return null;
    const acc = data.accounts[sess.accountId];
    if (!acc) return null;
    return { account: sanitizeAccount(acc), session: sess };
  }

  async function deleteSession(rawToken) {
    if (!rawToken) return;
    const tokenHash = hashSessionToken(rawToken);
    if (data.sessions[tokenHash]) {
      delete data.sessions[tokenHash];
      await save();
    }
  }

  return {
    load,
    save,
    upsertAccount,
    getAccount,
    findAccountByEmail,
    listPublicAccounts,
    removeAccount,
    createSession,
    getSession,
    deleteSession
  };
}

export function createGoogleClient({ clientId = '', clientSecret = '', fetchImpl = fetch, authStore }) {
  function isConfigured() {
    return Boolean(String(clientId || '').trim() && String(clientSecret || '').trim());
  }

  function assertConfigured() {
    if (!isConfigured()) {
      throw Object.assign(
        new Error('Google OAuth is not configured on the server yet. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.'),
        { statusCode: 503 }
      );
    }
  }

  function buildAuthUrl({ redirectUri, state, codeChallenge, loginHint = '' }) {
    assertConfigured();
    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: GOOGLE_SCOPES.join(' '),
      access_type: 'offline',
      prompt: 'consent select_account',
      include_granted_scopes: 'true',
      code_challenge: codeChallenge,
      code_challenge_method: 'S256',
      state
    });
    if (loginHint) params.set('login_hint', loginHint);
    return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  }

  async function exchangeCode({ code, codeVerifier, redirectUri }) {
    assertConfigured();
    const body = new URLSearchParams({
      code: String(code || ''),
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code',
      code_verifier: codeVerifier
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    let tokenData;
    try {
      const tokenRes = await fetchImpl('https://oauth2.googleapis.com/token', {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString()
      });
      tokenData = await tokenRes.json().catch(() => ({}));
      if (!tokenRes.ok || !tokenData.access_token) {
        throw Object.assign(
          new Error(tokenData.error_description || tokenData.error || 'Failed to exchange Google OAuth code'),
          { statusCode: 502 }
        );
      }

      const infoRes = await fetchImpl('https://openidconnect.googleapis.com/v1/userinfo', {
        signal: controller.signal,
        headers: { Authorization: `Bearer ${tokenData.access_token}` }
      });
      const info = await infoRes.json().catch(() => ({}));
      if (!infoRes.ok || !info.email) {
        throw Object.assign(new Error('Failed to fetch Google user profile'), { statusCode: 502 });
      }

      const expiresIn = Number(tokenData.expires_in || 3600);
      const scopes = typeof tokenData.scope === 'string' ? tokenData.scope.split(/\s+/).filter(Boolean) : GOOGLE_SCOPES;
      return {
        profile: {
          sub: String(info.sub || ''),
          email: String(info.email || '').toLowerCase(),
          emailVerified: info.email_verified !== false,
          name: String(info.name || info.email || 'Google User'),
          picture: String(info.picture || '')
        },
        tokens: {
          accessToken: tokenData.access_token,
          refreshToken: tokenData.refresh_token || '',
          expiresAt: Date.now() + expiresIn * 1000,
          scopes
        }
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async function refreshAccessToken(accountId) {
    assertConfigured();
    const acc = authStore.getAccount(accountId);
    if (!acc) throw Object.assign(new Error('Google account not found'), { statusCode: 404 });
    if (!acc.refreshToken) {
      throw Object.assign(new Error('Google session expired and no refresh token is available. Reconnect Google account.'), { statusCode: 401 });
    }

    const body = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: acc.refreshToken,
      grant_type: 'refresh_token'
    });

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try {
      const res = await fetchImpl('https://oauth2.googleapis.com/token', {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: body.toString()
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.access_token) {
        throw Object.assign(
          new Error(data.error_description || data.error || 'Could not refresh Google access token'),
          { statusCode: 401 }
        );
      }
      const expiresIn = Number(data.expires_in || 3600);
      await authStore.upsertAccount(acc, {
        accessToken: data.access_token,
        refreshToken: data.refresh_token || acc.refreshToken,
        expiresAt: Date.now() + expiresIn * 1000,
        scopes: typeof data.scope === 'string' ? data.scope.split(/\s+/).filter(Boolean) : acc.scopes
      });
      return data.access_token;
    } finally {
      clearTimeout(timer);
    }
  }

  async function getValidAccessToken(accountId, { forceRefresh = false } = {}) {
    const acc = authStore.getAccount(accountId);
    if (!acc) throw Object.assign(new Error('Google account not found'), { statusCode: 404 });
    if (!forceRefresh && acc.accessToken && Number(acc.expiresAt || 0) > Date.now() + 60000) {
      return acc.accessToken;
    }
    return await refreshAccessToken(accountId);
  }

  async function googleApiFetch(accountId, url, { method = 'GET', body, headers = {}, binary = false } = {}) {
    let token = await getValidAccessToken(accountId);
    for (let attempt = 0; attempt < 2; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        const reqHeaders = {
          Authorization: `Bearer ${token}`,
          ...headers
        };
        let reqBody = body;
        if (body !== undefined && typeof body !== 'string' && !(body instanceof Buffer)) {
          reqHeaders['Content-Type'] = 'application/json';
          reqBody = JSON.stringify(body);
        }
        const res = await fetchImpl(url, {
          method,
          signal: controller.signal,
          headers: reqHeaders,
          body: reqBody
        });

        if (res.status === 401 && attempt === 0) {
          const acc = authStore.getAccount(accountId);
          if (acc?.refreshToken) {
            token = await getValidAccessToken(accountId, { forceRefresh: true });
            continue;
          }
        }

        if (binary) {
          if (!res.ok) {
            throw Object.assign(new Error(`Google API returned HTTP ${res.status}`), { statusCode: res.status === 401 ? 401 : 502 });
          }
          const buf = Buffer.from(await res.arrayBuffer());
          if (buf.length > 10 * 1024 * 1024) {
            throw Object.assign(new Error('Google media file exceeds 10MB limit'), { statusCode: 413 });
          }
          return { buffer: buf, contentType: res.headers.get('content-type') || 'image/jpeg' };
        }

        if (res.status === 204) return {};
        const text = await res.text();
        const data = text ? JSON.parse(text) : {};
        if (!res.ok) {
          const msg = data?.error?.message || data?.error_description || `Google API returned HTTP ${res.status}`;
          throw Object.assign(new Error(msg), { statusCode: res.status === 401 ? 401 : res.status >= 400 && res.status < 500 ? res.status : 502 });
        }
        return data;
      } finally {
        clearTimeout(timer);
      }
    }
    throw Object.assign(new Error('Google API request failed'), { statusCode: 502 });
  }

  // ---------------------------------------------------------------------------
  // Google Calendar API v3
  // ---------------------------------------------------------------------------
  async function listCalendars(accountId) {
    const items = [];
    let pageToken = '';
    let pages = 0;
    do {
      const params = new URLSearchParams({ maxResults: '250' });
      if (pageToken) params.set('pageToken', pageToken);
      const data = await googleApiFetch(accountId, `https://www.googleapis.com/calendar/v3/users/me/calendarList?${params.toString()}`);
      if (Array.isArray(data.items)) items.push(...data.items);
      pageToken = data.nextPageToken || '';
      pages += 1;
    } while (pageToken && pages < 5);
    return items.map(c => ({
      id: String(c.id || ''),
      summary: String(c.summaryOverride || c.summary || c.id || 'Google Calendar'),
      primary: Boolean(c.primary),
      accessRole: String(c.accessRole || 'reader'),
      backgroundColor: String(c.backgroundColor || ''),
      timeZone: String(c.timeZone || '')
    }));
  }

  async function listCalendarEvents(accountId, calendarId, { memberId = null, linkId = '', targetTimeZone = 'America/Los_Angeles' } = {}) {
    const now = Date.now();
    const timeMin = new Date(now - 60 * 86400000).toISOString();
    const timeMax = new Date(now + 365 * 86400000).toISOString();
    const allItems = [];
    let pageToken = '';
    let pages = 0;
    do {
      const params = new URLSearchParams({
        singleEvents: 'true',
        orderBy: 'startTime',
        maxResults: '2500',
        timeMin,
        timeMax
      });
      if (pageToken) params.set('pageToken', pageToken);
      const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events?${params.toString()}`;
      const data = await googleApiFetch(accountId, url);
      if (Array.isArray(data.items)) allItems.push(...data.items);
      pageToken = data.nextPageToken || '';
      pages += 1;
    } while (pageToken && pages < 10 && allItems.length < 5000);

    const out = [];
    for (const item of allItems) {
      if (!item || item.status === 'cancelled') continue;
      const title = String(item.summary || '').trim() || (item.visibility === 'private' ? 'Private Event' : 'Busy');
      let date = '';
      let endDate = '';
      let startTime = '';
      let endTime = '';
      let allDay = false;

      if (item.start?.date) {
        allDay = true;
        date = String(item.start.date);
        if (item.end?.date && item.end.date > date) {
          const adj = addDaysISO(item.end.date, -1);
          if (adj > date) endDate = adj;
        }
      } else if (item.start?.dateTime) {
        const sLocal = formatIsoInZone(item.start.dateTime, targetTimeZone);
        if (!sLocal) continue;
        date = sLocal.date;
        startTime = sLocal.time;
        if (item.end?.dateTime) {
          const eLocal = formatIsoInZone(item.end.dateTime, targetTimeZone);
          if (eLocal) {
            if (eLocal.date === date) {
              endTime = eLocal.time;
            } else if (eLocal.date > date) {
              if (eLocal.time === '00:00') {
                const prevEnd = addDaysISO(eLocal.date, -1);
                if (prevEnd === date) {
                  endTime = '23:59';
                } else if (prevEnd > date) {
                  endDate = prevEnd;
                  endTime = '23:59';
                }
              } else {
                endDate = eLocal.date;
                endTime = eLocal.time;
              }
            }
          }
        }
      } else {
        continue;
      }

      const compactNotes = String(item.description || '')
        .replace(/<[^>]+>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, 600);

      out.push({
        id: 'gev_' + shortId(`${linkId}|${calendarId}|${item.id}`),
        title,
        date,
        ...(endDate ? { endDate } : {}),
        startTime,
        endTime,
        allDay,
        memberIds: memberId ? [memberId] : [],
        location: String(item.location || ''),
        notes: compactNotes,
        repeat: 'none',
        source: 'google',
        googleAccountId: accountId,
        googleCalendarId: calendarId,
        googleEventId: String(item.id),
        googleLinkId: linkId
      });
    }
    return out;
  }

  async function upsertCalendarEvent(accountId, calendarId, ev, { timeZone = 'America/Los_Angeles' } = {}) {
    const tz = timeZone || 'America/Los_Angeles';
    const body = {
      summary: String(ev.title || 'Event'),
      location: String(ev.location || ''),
      description: String(ev.notes || '')
    };

    if (ev.allDay || !ev.startTime) {
      const startDate = String(ev.date);
      const endExclusive = addDaysISO(ev.endDate && ev.endDate >= startDate ? ev.endDate : startDate, 1);
      body.start = { date: startDate };
      body.end = { date: endExclusive };
    } else {
      const st = String(ev.startTime);
      const stDate = String(ev.date);
      let enDate = ev.endDate && ev.endDate >= stDate ? String(ev.endDate) : stDate;
      let enTime = String(ev.endTime || '');
      if (!enTime) {
        const plus = addMinutesLocal(stDate, st, 60);
        enDate = plus.date;
        enTime = plus.time;
      }
      body.start = { dateTime: `${stDate}T${st}:00`, timeZone: tz };
      body.end = { dateTime: `${enDate}T${enTime}:00`, timeZone: tz };
    }

    if (!ev.googleEventId && ev.repeat && ev.repeat !== 'none') {
      const rrule = [];
      if (ev.repeat === 'daily') rrule.push('FREQ=DAILY');
      else if (ev.repeat === 'weekly') rrule.push('FREQ=WEEKLY');
      else if (ev.repeat === 'biweekly') rrule.push('FREQ=WEEKLY;INTERVAL=2');
      else if (ev.repeat === 'monthly') rrule.push('FREQ=MONTHLY');
      if (rrule.length && Array.isArray(ev.byDay) && ev.byDay.length) {
        const codes = ev.byDay.map(n => DAY_CODES[n]).filter(Boolean);
        if (codes.length) rrule.push(`BYDAY=${codes.join(',')}`);
      }
      if (rrule.length) body.recurrence = [`RRULE:${rrule.join(';')}`];
    }

    const base = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`;
    const url = ev.googleEventId ? `${base}/${encodeURIComponent(ev.googleEventId)}` : base;
    const method = ev.googleEventId ? 'PATCH' : 'POST';
    const data = await googleApiFetch(accountId, url, { method, body });
    return {
      googleEventId: String(data.id || ev.googleEventId || ''),
      htmlLink: String(data.htmlLink || '')
    };
  }

  async function deleteCalendarEvent(accountId, calendarId, googleEventId) {
    if (!googleEventId) return;
    const url = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(googleEventId)}`;
    try {
      await googleApiFetch(accountId, url, { method: 'DELETE' });
    } catch (err) {
      if (err?.statusCode === 404 || err?.statusCode === 410) return;
      throw err;
    }
  }

  // ---------------------------------------------------------------------------
  // Google Tasks API v1
  // ---------------------------------------------------------------------------
  async function listTaskLists(accountId) {
    const items = [];
    let pageToken = '';
    let pages = 0;
    do {
      const params = new URLSearchParams({ maxResults: '100' });
      if (pageToken) params.set('pageToken', pageToken);
      const data = await googleApiFetch(accountId, `https://tasks.googleapis.com/tasks/v1/users/@me/lists?${params.toString()}`);
      if (Array.isArray(data.items)) items.push(...data.items);
      pageToken = data.nextPageToken || '';
      pages += 1;
    } while (pageToken && pages < 5);
    return items.map(t => ({
      id: String(t.id || ''),
      title: String(t.title || 'My Tasks'),
      updated: String(t.updated || '')
    }));
  }

  async function listTasks(accountId, taskListId) {
    const items = [];
    let pageToken = '';
    let pages = 0;
    do {
      const params = new URLSearchParams({
        showCompleted: 'true',
        showHidden: 'true',
        maxResults: '100'
      });
      if (pageToken) params.set('pageToken', pageToken);
      const url = `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskListId)}/tasks?${params.toString()}`;
      const data = await googleApiFetch(accountId, url);
      if (Array.isArray(data.items)) items.push(...data.items);
      pageToken = data.nextPageToken || '';
      pages += 1;
    } while (pageToken && pages < 10);
    return items
      .filter(it => it && !it.deleted && String(it.title || '').trim())
      .map(it => ({
        id: String(it.id),
        title: String(it.title).trim(),
        notes: String(it.notes || ''),
        checked: it.status === 'completed',
        updated: String(it.updated || '')
      }));
  }

  async function createTask(accountId, taskListId, { title, notes = '', checked = false }) {
    const url = `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskListId)}/tasks`;
    const body = {
      title: String(title || '').trim(),
      notes: String(notes || ''),
      status: checked ? 'completed' : 'needsAction',
      ...(checked ? { completed: new Date().toISOString() } : {})
    };
    const data = await googleApiFetch(accountId, url, { method: 'POST', body });
    return {
      id: String(data.id),
      title: String(data.title || title),
      notes: String(data.notes || ''),
      checked: data.status === 'completed'
    };
  }

  async function updateTask(accountId, taskListId, taskId, { title, notes, checked }) {
    const url = `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskListId)}/tasks/${encodeURIComponent(taskId)}`;
    const body = {};
    if (title !== undefined) body.title = String(title);
    if (notes !== undefined) body.notes = String(notes);
    if (checked !== undefined) {
      body.status = checked ? 'completed' : 'needsAction';
      body.completed = checked ? new Date().toISOString() : null;
    }
    const data = await googleApiFetch(accountId, url, { method: 'PATCH', body });
    return {
      id: String(data.id || taskId),
      title: String(data.title || title || ''),
      notes: String(data.notes || ''),
      checked: data.status === 'completed'
    };
  }

  async function deleteTask(accountId, taskListId, taskId) {
    if (!taskId) return;
    const url = `https://tasks.googleapis.com/tasks/v1/lists/${encodeURIComponent(taskListId)}/tasks/${encodeURIComponent(taskId)}`;
    try {
      await googleApiFetch(accountId, url, { method: 'DELETE' });
    } catch (err) {
      if (err?.statusCode === 404 || err?.statusCode === 410) return;
      throw err;
    }
  }

  // ---------------------------------------------------------------------------
  // Google Photos Picker API v1
  // ---------------------------------------------------------------------------
  async function createPhotoPickerSession(accountId) {
    const data = await googleApiFetch(accountId, 'https://photospicker.googleapis.com/v1/sessions', {
      method: 'POST',
      body: {}
    });
    return {
      sessionId: String(data.id || ''),
      pickerUri: String(data.pickerUri || ''),
      pollingConfig: data.pollingConfig || {},
      expireTime: String(data.expireTime || '')
    };
  }

  async function getPhotoPickerSession(accountId, sessionId) {
    const url = `https://photospicker.googleapis.com/v1/sessions/${encodeURIComponent(sessionId)}`;
    const data = await googleApiFetch(accountId, url);
    return {
      sessionId: String(data.id || sessionId),
      mediaItemsSet: Boolean(data.mediaItemsSet),
      pickerUri: String(data.pickerUri || '')
    };
  }

  async function listPickedMediaItems(accountId, sessionId) {
    const items = [];
    let pageToken = '';
    let pages = 0;
    do {
      const params = new URLSearchParams({
        sessionId: String(sessionId || ''),
        pageSize: '50'
      });
      if (pageToken) params.set('pageToken', pageToken);
      const url = `https://photospicker.googleapis.com/v1/mediaItems?${params.toString()}`;
      const data = await googleApiFetch(accountId, url);
      if (Array.isArray(data.mediaItems)) items.push(...data.mediaItems);
      pageToken = data.nextPageToken || '';
      pages += 1;
    } while (pageToken && pages < 10);
    return items
      .filter(it => it?.mediaFile?.baseUrl && String(it.type || 'PHOTO') === 'PHOTO')
      .map(it => ({
        id: String(it.id || ''),
        baseUrl: String(it.mediaFile.baseUrl),
        mimeType: String(it.mediaFile.mimeType || 'image/jpeg'),
        filename: String(it.mediaFile.filename || 'Google Photo')
      }));
  }

  async function downloadPickedPhoto(accountId, baseUrl) {
    const sizedUrl = baseUrl.includes('=') ? baseUrl : `${baseUrl}=w1920-h1080`;
    return await googleApiFetch(accountId, sizedUrl, { binary: true });
  }

  async function deletePhotoPickerSession(accountId, sessionId) {
    if (!sessionId) return;
    try {
      await googleApiFetch(accountId, `https://photospicker.googleapis.com/v1/sessions/${encodeURIComponent(sessionId)}`, {
        method: 'DELETE'
      });
    } catch {}
  }

  return {
    isConfigured,
    buildAuthUrl,
    exchangeCode,
    refreshAccessToken,
    getValidAccessToken,
    googleApiFetch,
    listCalendars,
    listCalendarEvents,
    upsertCalendarEvent,
    deleteCalendarEvent,
    listTaskLists,
    listTasks,
    createTask,
    updateTask,
    deleteTask,
    createPhotoPickerSession,
    getPhotoPickerSession,
    listPickedMediaItems,
    downloadPickedPhoto,
    deletePhotoPickerSession
  };
}
