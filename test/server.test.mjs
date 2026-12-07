import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createServer } from '../server.mjs';

async function startTempServer() {
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'hearth-test-'));
  const server = await createServer({ dataDir: tmpDir });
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
    assert.match(html, /window\.__HEARTH_API_BASE__="\/api"/);

    const cssRes = await fetch(`${ctx.baseUrl}/theme.css`);
    assert.equal(cssRes.status, 200);
    const css = await cssRes.text();
    assert.match(css, /--background:/);
  } finally {
    await ctx.close();
  }
});

test('persists state atomically, increments revision, exports .ics, and broadcasts SSE', async () => {
  const ctx = await startTempServer();
  const sseController = new AbortController();
  try {
    const initial = await (await fetch(`${ctx.baseUrl}/api/state`)).json();
    assert.equal(initial.state, null);

    // Connect SSE stream
    const sseRes = await fetch(`${ctx.baseUrl}/api/events`, { signal: sseController.signal });
    assert.equal(sseRes.status, 200);
    const reader = sseRes.body.getReader();
    const decoder = new TextDecoder();

    // Consume ready frame
    const firstChunk = await reader.read();
    assert.match(decoder.decode(firstChunk.value), /event: ready/);

    const sampleState = {
      settings: { familyName: 'Test Family' },
      events: [
        { id: 'ev_t1', title: 'Family Taco Night', date: '2026-12-10', startTime: '18:00', endTime: '19:00', allDay: false, location: 'Kitchen', repeat: 'weekly' }
      ]
    };

    const putRes = await fetch(`${ctx.baseUrl}/api/state`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', 'X-Hearth-Client': 'tab-1' },
      body: JSON.stringify({ state: sampleState })
    });
    assert.equal(putRes.status, 200);
    const putJson = await putRes.json();
    assert.equal(putJson.revision, 1);

    // Verify SSE broadcast arrives
    const broadcastChunk = await reader.read();
    const text = decoder.decode(broadcastChunk.value);
    assert.match(text, /event: state/);
    assert.match(text, /Family Taco Night/);

    // Verify GET /api/state returns saved state
    const loaded = await (await fetch(`${ctx.baseUrl}/api/state`)).json();
    assert.equal(loaded.revision, 1);
    assert.equal(loaded.state.settings.familyName, 'Test Family');

    // Verify .ics export
    const icsRes = await fetch(`${ctx.baseUrl}/api/export.ics`);
    assert.equal(icsRes.status, 200);
    const ics = await icsRes.text();
    assert.match(ics, /BEGIN:VCALENDAR/);
    assert.match(ics, /SUMMARY:Family Taco Night/);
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

    const badRes = await fetch(`${ctx.baseUrl}/api/photos/..%2Fhearth-state.json`);
    assert.equal(badRes.status, 400);
  } finally {
    await ctx.close();
  }
});

test('blocks SSRF targets on /api/ics/fetch', async () => {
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
    }
  } finally {
    await ctx.close();
  }
});
