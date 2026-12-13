'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const safety = require('../lib/safety');

let tmp;      // real path of the temp fixture root
let home;     // fake home inside tmp

before(() => {
  tmp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'bloomdisk-test-')));
  home = path.join(tmp, 'home');
  fs.mkdirSync(path.join(home, 'Library', 'Caches', 'SomeApp'), { recursive: true });
  fs.writeFileSync(path.join(home, 'Library', 'Caches', 'SomeApp', 'blob.bin'), 'x'.repeat(100));
  fs.mkdirSync(path.join(tmp, 'outside'));
  fs.writeFileSync(path.join(tmp, 'outside', 'precious.txt'), 'keep me');
});

after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const rejects = (p, status) => assert.throws(
  () => safety.validateDeleteTarget(p, { home }),
  (e) => e instanceof safety.SafetyError && (status === undefined || e.status === status)
);

test('rejects protected system paths', () => {
  for (const p of ['/', '/System', '/Library', '/Applications', '/usr', '/bin', '/sbin', '/etc', '/var', '/tmp', '/private', '/Users', '/Volumes']) {
    rejects(p, 403);
  }
});

test('rejects everything inside immutable system trees', () => {
  for (const p of ['/System/Library', '/bin/ls', '/usr/bin/env', '/sbin/mount', '/etc/hosts']) {
    rejects(p);
  }
});

test('rejects the home root and its ancestors', () => {
  rejects(home, 403);
  rejects(tmp, 403);            // ancestor of home
  rejects(path.dirname(tmp), 403);
});

test('rejects empty, non-string, relative and null-byte input', () => {
  for (const p of [undefined, null, '', 42, {}, [], 'relative/path', './x', 'a\0b', '/tmp/x\0y']) {
    rejects(p, 400);
  }
});

test('rejects ../ traversal', () => {
  rejects(path.join(home, 'Library', 'Caches') + '/../../../outside/precious.txt', 400);
  rejects('/etc/../etc/hosts', 400);
  rejects(home + '/..', 400);
});

test('rejects non-existent targets with 404', () => {
  rejects(path.join(home, 'nope'), 404);
  rejects(path.join(home, 'nope', 'deeper'), 404);
});

test('symlinked parent cannot smuggle a protected target', { skip: process.platform === 'win32' }, () => {
  const link = path.join(home, 'sneaky');
  fs.symlinkSync('/etc', link);
  try {
    rejects(path.join(link, 'hosts'));   // resolves to /etc/hosts
  } finally { fs.unlinkSync(link); }
});

test('symlink to protected dir: only the link itself is targeted, never the target', { skip: process.platform === 'win32' }, () => {
  const link = path.join(home, 'link-to-etc');
  fs.symlinkSync('/etc', link);
  try {
    const { realPath, stat } = safety.validateDeleteTarget(link, { home });
    assert.equal(realPath, link);
    assert.ok(stat.isSymbolicLink());
    fs.unlinkSync(realPath);
    assert.ok(fs.existsSync('/etc'));
  } finally { fs.rmSync(link, { force: true }); }
});

test('symlink escape out of a cache dir does not delete the outside file', { skip: process.platform === 'win32' }, () => {
  const link = path.join(home, 'Library', 'Caches', 'escape');
  fs.symlinkSync(path.join(tmp, 'outside'), link);
  try {
    const { realPath } = safety.validateDeleteTarget(path.join(link, 'precious.txt'), { home });
    // Resolved to the real location, so callers act on the true target.
    assert.equal(realPath, path.join(tmp, 'outside', 'precious.txt'));
    const { realPath: lp } = safety.validateDeleteTarget(link, { home });
    fs.rmSync(lp, { recursive: true, force: true });   // removes link only
    assert.ok(fs.existsSync(path.join(tmp, 'outside', 'precious.txt')));
  } finally { fs.rmSync(link, { force: true }); }
});

test('accepts a disposable cache directory inside the fixture and deleting it works', () => {
  const target = path.join(home, 'Library', 'Caches', 'SomeApp');
  const { realPath, stat } = safety.validateDeleteTarget(target, { home });
  assert.equal(realPath, target);
  assert.ok(stat.isDirectory());
  fs.rmSync(realPath, { recursive: true, force: true });
  assert.equal(fs.existsSync(target), false);
  assert.ok(fs.existsSync(path.join(home, 'Library', 'Caches')));
});

test('accepts a plain file in the fixture', () => {
  const f = path.join(home, 'file.txt');
  fs.writeFileSync(f, 'hi');
  assert.equal(safety.validateDeleteTarget(f, { home }).realPath, f);
});

test('uninstall target: only .app bundles and per-app leftovers', () => {
  const apps = path.join(tmp, 'Applications');
  fs.mkdirSync(path.join(apps, 'Foo.app'), { recursive: true });
  fs.mkdirSync(path.join(apps, 'NotAnApp'), { recursive: true });
  const opts = { home, applicationsDirs: [apps] };

  assert.ok(safety.validateUninstallTarget(path.join(apps, 'Foo.app'), opts));
  const leftover = path.join(home, 'Library', 'Application Support', 'Foo');
  fs.mkdirSync(leftover, { recursive: true });
  assert.ok(safety.validateUninstallTarget(leftover, opts));

  for (const bad of [path.join(apps, 'NotAnApp'), path.join(home, 'Documents'), path.join(tmp, 'outside', 'precious.txt'), path.join(home, 'Library', 'Application Support')]) {
    fs.mkdirSync(path.dirname(bad), { recursive: true });
    if (!fs.existsSync(bad)) fs.mkdirSync(bad, { recursive: true });
    assert.throws(() => safety.validateUninstallTarget(bad, opts), safety.SafetyError, bad);
  }
});

test('Host header validation (DNS rebinding)', () => {
  assert.ok(safety.isAllowedHost('127.0.0.1:3847', 3847));
  assert.ok(safety.isAllowedHost('localhost:3847', 3847));
  assert.ok(safety.isAllowedHost('[::1]:3847', 3847));
  for (const h of ['evil.com:3847', '127.0.0.1.evil.com:3847', '127.0.0.1:9999', 'localhost', '', undefined, '0.0.0.0:3847', 'localhost:3847@evil.com']) {
    assert.equal(safety.isAllowedHost(h, 3847), false, String(h));
  }
});

test('Origin validation', () => {
  assert.ok(safety.isAllowedOrigin('http://127.0.0.1:3847', 3847));
  assert.ok(safety.isAllowedOrigin('http://localhost:3847', 3847));
  for (const o of ['https://evil.com', 'http://evil.com:3847', 'null', 'http://127.0.0.1:1', 'https://127.0.0.1:3847', undefined, '']) {
    assert.equal(safety.isAllowedOrigin(o, 3847), false, String(o));
  }
});

test('argument validators', () => {
  assert.ok(safety.isValidUuid('123E4567-E89B-12D3-A456-426614174000'));
  assert.equal(safety.isValidUuid('abc; rm -rf /'), false);
  assert.ok(safety.isValidSnapshotDate('2024-01-31-123456'));
  assert.equal(safety.isValidSnapshotDate('2024-01-31-123456; reboot'), false);
  assert.equal(safety.parsePid('123'), 123);
  for (const v of [0, 1, -5, '12; ls', 'abc', 1.5, undefined, process.pid]) assert.equal(safety.parsePid(v), null, String(v));
});
