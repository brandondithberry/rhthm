import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import dns from 'node:dns/promises';
import net from 'node:net';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';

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
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const low = ip.toLowerCase();
    if (low === '::' || low === '::1') return true;
    if (low.startsWith('fc') || low.startsWith('fd')) return true; // ULA
    if (low.startsWith('fe80:') || low.startsWith('fe8') || low.startsWith('fe9') || low.startsWith('fea') || low.startsWith('feb')) return true;
    if (low.startsWith('ff')) return true;
    return false;
  }
  return true;
}

async function assertSafeExternalUrl(rawUrl) {
  let normalized = String(rawUrl || '').trim();
  if (/^webcal:\/\//i.test(normalized)) {
    normalized = normalized.replace(/^webcal:\/\//i, 'https://');
  }
  let parsed;
  try {
    parsed = new URL(normalized);
  } catch {
    throw Object.assign(new Error('Invalid URL format'), { statusCode: 400 });
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw Object.assign(new Error('Only http/https/webcal URLs are allowed'), { statusCode: 400 });
  }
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

function buildICSFromState(state) {
  const escICS = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//RHTHM Family Hub//EN',
    `X-WR-CALNAME:${escICS(state?.settings?.familyName || 'RHTHM Family Calendar')}`
  ];
  const events = Array.isArray(state?.events) ? state.events : [];
  for (const ev of events) {
    if (!ev?.date || !ev?.title) continue;
    const ymd = String(ev.date).replace(/-/g, '');
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:${ev.id || randomUUID()}@rhthm.local`);
    if (ev.allDay || !ev.startTime) {
      lines.push(`DTSTART;VALUE=DATE:${ymd}`);
    } else {
      const st = String(ev.startTime).replace(':', '') + '00';
      lines.push(`DTSTART:${ymd}T${st}`);
      if (ev.endTime) {
        const et = String(ev.endTime).replace(':', '') + '00';
        lines.push(`DTEND:${ymd}T${et}`);
      }
    }
    if (ev.repeat === 'daily') lines.push('RRULE:FREQ=DAILY');
    else if (ev.repeat === 'weekly') lines.push('RRULE:FREQ=WEEKLY');
    else if (ev.repeat === 'biweekly') lines.push('RRULE:FREQ=WEEKLY;INTERVAL=2');
    else if (ev.repeat === 'monthly') lines.push('RRULE:FREQ=MONTHLY');
    lines.push(`SUMMARY:${escICS(ev.title)}`);
    if (ev.location) lines.push(`LOCATION:${escICS(ev.location)}`);
    if (ev.notes) lines.push(`DESCRIPTION:${escICS(ev.notes)}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

function sendJson(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

export async function createServer({ dataDir = path.join(__dirname, 'data') } = {}) {
  const photosDir = path.join(dataDir, 'photos');
  const statePath = path.join(dataDir, 'hearth-state.json');
  await fs.mkdir(photosDir, { recursive: true });

  let persistedState = null;
  let revision = 0;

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

  const server = http.createServer(async (req, res) => {
    try {
      const urlObj = new URL(req.url || '/', 'http://localhost');
      const pathname = urlObj.pathname;

      if (req.method === 'GET' && (pathname === '/' || pathname === '/index.html')) {
        let html = await fs.readFile(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
        const injection = `<link rel="stylesheet" href="/theme.css" />\n  <link rel="manifest" href="/manifest.json" />\n  <script>window.__HEARTH_API_BASE__="/api";</script>\n</head>`;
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
        revision += 1;
        const tmpPath = statePath + '.' + randomUUID() + '.tmp';
        await fs.writeFile(tmpPath, JSON.stringify({ revision, state: persistedState }, null, 2), 'utf8');
        await fs.rename(tmpPath, statePath);
        const clientId = String(req.headers['x-hearth-client'] || '');
        broadcastState(clientId);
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
        const ics = buildICSFromState(persistedState || {});
        res.writeHead(200, {
          'Content-Type': 'text/calendar; charset=utf-8',
          'Content-Disposition': 'attachment; filename="rhthm-family-calendar.ics"'
        });
        res.end(ics);
        return;
      }

      if (req.method === 'POST' && pathname === '/api/ics/fetch') {
        const body = await readJsonBody(req, 64 * 1024);
        const safeUrl = await assertSafeExternalUrl(body?.url);
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 10000);
        try {
          const upstream = await fetch(safeUrl, { signal: controller.signal, redirect: 'manual' });
          if (upstream.status >= 300 && upstream.status < 400) {
            sendJson(res, 400, { error: 'Redirects on .ics feed URLs are not supported; use final feed URL' });
            return;
          }
          if (!upstream.ok) {
            sendJson(res, 502, { error: `Upstream feed returned ${upstream.status}` });
            return;
          }
          const buf = Buffer.from(await upstream.arrayBuffer());
          if (buf.length > 2 * 1024 * 1024) {
            sendJson(res, 413, { error: 'ICS feed exceeds 2MB limit' });
            return;
          }
          sendJson(res, 200, { icsText: buf.toString('utf8') });
        } finally {
          clearTimeout(timeout);
        }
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

  server.on('close', () => clearInterval(heartbeat));
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT || 3847);
  const dataDir = process.env.DATA_DIR || path.join(__dirname, 'data');
  const srv = await createServer({ dataDir });
  srv.listen(port, '0.0.0.0', () => {
    console.log(`RHTHM Family Hub running at http://0.0.0.0:${port}`);
  });
  const shutdown = () => {
    srv.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}
