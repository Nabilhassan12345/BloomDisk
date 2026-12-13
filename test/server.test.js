'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { startServer } = require('../server');

let server, port, tmp;

function request(method, urlPath, { headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const payload = body === undefined ? undefined : (typeof body === 'string' ? body : JSON.stringify(body));
    const req = http.request({
      host: '127.0.0.1', port, method, path: urlPath,
      headers: {
        ...(payload !== undefined ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {}),
        ...headers,
      },
    }, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        let json; try { json = JSON.parse(data); } catch (_) {}
        resolve({ status: res.statusCode, headers: res.headers, text: data, json });
      });
    });
    req.on('error', reject);
    if (payload !== undefined) req.write(payload);
    req.end();
  });
}

before(async () => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bloomdisk-srv-')));
  server = startServer(0, { open: false, quiet: true, fallback: false });
  await new Promise((r) => server.once('listening', r));
  port = server.address().port;
});

after(async () => {
  await new Promise((r) => server.close(r));
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('binds to 127.0.0.1 only', () => {
  assert.equal(server.address().address, '127.0.0.1');
});

test('serves the UI at /', async () => {
  const res = await request('GET', '/', { headers: { Host: `127.0.0.1:${port}` } });
  assert.equal(res.status, 200);
  assert.match(res.text, /<html/i);
  assert.equal(res.headers['x-content-type-options'], 'nosniff');
  assert.equal(res.headers['access-control-allow-origin'], undefined);
});

test('health endpoint responds', async () => {
  const res = await request('GET', '/api/health');
  assert.equal(res.status, 200);
  assert.equal(res.json.ok, true);
});

test('rejects foreign Host header (DNS rebinding)', async () => {
  const res = await request('GET', '/api/health', { headers: { Host: 'evil.example.com' } });
  assert.equal(res.status, 403);
  const res2 = await request('GET', '/api/health', { headers: { Host: `evil.example.com:${port}` } });
  assert.equal(res2.status, 403);
});

test('rejects cross-origin POST', async () => {
  const f = path.join(tmp, 'victim.txt');
  fs.writeFileSync(f, 'x');
  const res = await request('POST', '/api/trash', { headers: { Origin: 'https://evil.example.com' }, body: { path: f } });
  assert.equal(res.status, 403);
  assert.ok(fs.existsSync(f));
});

test('rejects cross-origin DELETE and leaves the file intact', async () => {
  const f = path.join(tmp, 'victim2.txt');
  fs.writeFileSync(f, 'x');
  const res = await request('DELETE', '/api/delete', { headers: { Origin: 'http://evil.example.com' }, body: { path: f } });
  assert.equal(res.status, 403);
  assert.ok(fs.existsSync(f));
});

test('rejects cross-site fetch metadata and non-JSON bodies', async () => {
  const f = path.join(tmp, 'victim3.txt');
  fs.writeFileSync(f, 'x');
  const a = await request('DELETE', '/api/delete', { headers: { 'Sec-Fetch-Site': 'cross-site' }, body: { path: f } });
  assert.equal(a.status, 403);
  const b = await request('DELETE', '/api/delete', { headers: { 'Content-Type': 'text/plain' }, body: `{"path":"${f}"}` });
  assert.equal(b.status, 415);
  assert.ok(fs.existsSync(f));
});

test('same-origin DELETE of a fixture file succeeds', async () => {
  const f = path.join(tmp, 'disposable.txt');
  fs.writeFileSync(f, 'x');
  const res = await request('DELETE', '/api/delete', { headers: { Origin: `http://127.0.0.1:${port}`, 'Sec-Fetch-Site': 'same-origin' }, body: { path: f } });
  assert.equal(res.status, 200);
  assert.equal(res.json.success, true);
  assert.equal(fs.existsSync(f), false);
});

test('DELETE refuses protected, relative, traversal and null-byte paths', async () => {
  for (const p of ['/', '/System', '/etc', os.homedir(), 'relative.txt', `${tmp}/../etc/hosts`, `${tmp}/a\0b`]) {
    const res = await request('DELETE', '/api/delete', { body: { path: p } });
    assert.ok([400, 403, 404].includes(res.status), `${JSON.stringify(p)} -> ${res.status}`);
    assert.notEqual(res.status, 200);
  }
  assert.ok(fs.existsSync('/etc/hosts'));
});

test('trash/open/reveal reject bad paths; kill-process rejects bad pids', async () => {
  assert.equal((await request('POST', '/api/trash', { body: { path: '/' } })).status, 403);
  assert.equal((await request('POST', '/api/open', { body: { path: '../x' } })).status, 400);
  assert.equal((await request('POST', '/api/reveal', { body: {} })).status, 400);
  assert.equal((await request('POST', '/api/kill-process', { body: { pid: '1; touch /tmp/pwned' } })).status, 400);
  assert.equal((await request('POST', '/api/kill-process', { body: { pid: 1 } })).status, 400);
  assert.equal(fs.existsSync('/tmp/pwned'), false);
});

test('time-machine delete rejects injected snapshot names', async () => {
  const res = await request('POST', '/api/time-machine/delete', { body: { name: '2024-01-01-000000; touch /tmp/pwned2' } });
  assert.equal(res.status, 400);
  assert.equal(fs.existsSync('/tmp/pwned2'), false);
});

test('uninstall refuses arbitrary paths', async () => {
  const f = path.join(tmp, 'keep.txt');
  fs.writeFileSync(f, 'x');
  const res = await request('POST', '/api/apps/uninstall', { body: { paths: [f] } });
  assert.equal(res.status, 200);
  assert.equal(res.json.errors.length, 1);
  assert.ok(fs.existsSync(f));
});
