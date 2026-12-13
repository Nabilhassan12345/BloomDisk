'use strict';
/**
 * BloomDisk safety helpers — pure functions, no side effects on import.
 * Used by server.js and unit-tested in test/.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

/** Paths that may never be deleted/trashed themselves (compared after realpath). */
function buildProtectedSet(home = os.homedir()) {
  const base = [
    '/', '/System', '/Library', '/Applications', '/Users', '/Volumes',
    '/usr', '/bin', '/sbin', '/etc', '/var', '/tmp', '/opt', '/dev', '/cores',
    '/private', '/private/etc', '/private/var', '/private/tmp',
    '/System/Volumes', '/System/Volumes/Data',
    home,
  ];
  const set = new Set();
  for (const p of base) {
    set.add(path.resolve(p));
    try { set.add(fs.realpathSync(p)); } catch (_) { /* may not exist on this OS */ }
  }
  return set;
}

/** Subtrees that may never be modified (everything below these is off limits). */
function buildProtectedTrees() {
  const trees = [
    '/System', '/bin', '/sbin', '/etc', '/dev', '/private/etc', '/private/var/db',
    '/usr/bin', '/usr/sbin', '/usr/lib', '/usr/libexec', '/usr/share',
  ];
  const out = new Set();
  for (const p of trees) {
    out.add(path.resolve(p));
    try { out.add(fs.realpathSync(p)); } catch (_) { /* ignore */ }
  }
  return [...out];
}

function isInside(child, parent) {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

/**
 * Validate a user-supplied path string. Returns the normalized absolute path
 * or throws SafetyError. Does not touch the filesystem.
 */
class SafetyError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = 'SafetyError';
    this.status = status;
  }
}

function sanitizePathInput(input) {
  if (typeof input !== 'string' || input.length === 0) throw new SafetyError('Path required');
  if (input.length > 4096) throw new SafetyError('Path too long');
  if (input.includes('\0')) throw new SafetyError('Invalid path (null byte)');
  if (!path.isAbsolute(input)) throw new SafetyError('Absolute path required');
  if (input.split(/[\\/]+/).includes('..')) throw new SafetyError('Path traversal is not allowed');
  return path.resolve(input);
}

/**
 * Resolve the path that a destructive operation will actually act on.
 * The final component is NOT followed (deleting a symlink removes the link,
 * never its target), but every parent directory is resolved with realpath so a
 * symlinked parent cannot smuggle the operation into a protected location.
 */
function resolveForDelete(input) {
  const abs = sanitizePathInput(input);
  const parent = path.dirname(abs);
  let realParent;
  try { realParent = fs.realpathSync(parent); } catch (_) { throw new SafetyError('Not found', 404); }
  return path.join(realParent, path.basename(abs));
}

/**
 * Validate a delete/trash target. Returns { realPath, stat } or throws SafetyError.
 * Options allow tests to inject a fake home directory.
 */
function validateDeleteTarget(input, { home = os.homedir() } = {}) {
  const abs = sanitizePathInput(input);
  const protectedSet = buildProtectedSet(home);
  const trees = buildProtectedTrees();

  const realHome = (() => { try { return fs.realpathSync(home); } catch (_) { return home; } })();

  const check = (c) => {
    if (protectedSet.has(c)) throw new SafetyError('Protected system path', 403);
    if (trees.some(t => isInside(c, t))) throw new SafetyError('Protected system path', 403);
    // Ancestors of the home directory (e.g. /Users) are never deletable.
    for (const h of [home, realHome]) {
      if (isInside(h, c)) throw new SafetyError('Protected system path', 403);
    }
  };

  // Check the literal path first so protected paths report 403 even if absent on this OS.
  check(abs);
  const realPath = resolveForDelete(input);
  check(realPath);

  let st;
  try { st = fs.lstatSync(realPath); } catch (_) { throw new SafetyError('Not found', 404); }
  return { realPath, stat: st };
}

/** Roots (relative to home) where uninstall leftovers legitimately live. */
const LEFTOVER_ROOTS = [
  'Library/Application Support', 'Library/Caches', 'Library/Logs',
  'Library/Preferences', 'Library/Containers', 'Library/Saved Application State',
  'Library/HTTPStorages', 'Library/WebKit', 'Library/Group Containers',
];

/**
 * Restrict /api/apps/uninstall to app bundles and their per-app leftovers.
 */
function validateUninstallTarget(input, { home = os.homedir(), applicationsDirs } = {}) {
  const { realPath, stat } = validateDeleteTarget(input, { home });
  const appDirs = (applicationsDirs || ['/Applications', path.join(home, 'Applications')])
    .map(d => { try { return fs.realpathSync(d); } catch (_) { return path.resolve(d); } });
  const realHome = (() => { try { return fs.realpathSync(home); } catch (_) { return home; } })();

  const isAppBundle = appDirs.some(d => path.dirname(realPath) === d) &&
    realPath.endsWith('.app') && stat.isDirectory();
  const isLeftover = LEFTOVER_ROOTS.some(r => {
    const root = path.join(realHome, r);
    return path.dirname(realPath) === root;
  });
  if (!isAppBundle && !isLeftover) {
    throw new SafetyError('Not an application bundle or app leftover', 403);
  }
  return { realPath, stat };
}

// ── Request guards (DNS rebinding / CSRF) ──────────────────────────────

const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]']);

function parseHostHeader(value) {
  if (typeof value !== 'string' || !value) return null;
  const m = /^(\[[^\]]+\]|[^:]+)(?::(\d+))?$/.exec(value.trim().toLowerCase());
  if (!m) return null;
  return { hostname: m[1], port: m[2] ? Number(m[2]) : 80 };
}

function isAllowedHost(hostHeader, port) {
  const h = parseHostHeader(hostHeader);
  return !!h && LOOPBACK_HOSTS.has(h.hostname) && h.port === port;
}

function isAllowedOrigin(originHeader, port) {
  if (typeof originHeader !== 'string') return false;
  let u;
  try { u = new URL(originHeader); } catch (_) { return false; }
  if (u.protocol !== 'http:') return false;
  const hostname = u.hostname === '::1' ? '[::1]' : u.hostname;
  return LOOPBACK_HOSTS.has(hostname) && Number(u.port || 80) === port;
}

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Express middleware factory. Rejects:
 *  - any request whose Host is not loopback:<actual port> (DNS rebinding)
 *  - mutating requests from a foreign Origin / cross-site fetch (CSRF)
 *  - mutating requests that are not JSON (blocks simple-form CSRF)
 */
function createRequestGuard() {
  return function requestGuard(req, res, next) {
    const port = req.socket.localPort;
    if (!isAllowedHost(req.headers.host, port)) {
      return res.status(403).json({ error: 'Forbidden: invalid Host header' });
    }
    if (!SAFE_METHODS.has(req.method)) {
      const origin = req.headers.origin;
      if (origin !== undefined && !isAllowedOrigin(origin, port)) {
        return res.status(403).json({ error: 'Forbidden: cross-origin request blocked' });
      }
      const site = req.headers['sec-fetch-site'];
      if (site !== undefined && site !== 'same-origin' && site !== 'none') {
        return res.status(403).json({ error: 'Forbidden: cross-site request blocked' });
      }
      // No Origin and no Sec-Fetch-Site means a non-browser client (curl, tests).
      // Browsers always send one of them on mutating requests.
      const hasBody = Number(req.headers['content-length'] || 0) > 0 || req.headers['transfer-encoding'];
      if (hasBody && !/^application\/json\b/i.test(req.headers['content-type'] || '')) {
        return res.status(415).json({ error: 'Content-Type must be application/json' });
      }
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    next();
  };
}

// ── Other validators ───────────────────────────────────────────────────

const UUID_RE = /^[0-9A-Fa-f]{8}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{4}-[0-9A-Fa-f]{12}$/;
const SNAPSHOT_RE = /^\d{4}-\d{2}-\d{2}-\d{6}$/;

function isValidUuid(s) { return typeof s === 'string' && UUID_RE.test(s); }
function isValidSnapshotDate(s) { return typeof s === 'string' && SNAPSHOT_RE.test(s); }

/** Returns a positive integer PID or null. Refuses PID 0/1 and this process. */
function parsePid(value) {
  const n = typeof value === 'number' ? value : (/^\d+$/.test(String(value)) ? Number(value) : NaN);
  if (!Number.isInteger(n) || n <= 1 || n > 4194304) return null;
  if (n === process.pid) return null;
  return n;
}

module.exports = {
  SafetyError,
  buildProtectedSet,
  buildProtectedTrees,
  isInside,
  sanitizePathInput,
  resolveForDelete,
  validateDeleteTarget,
  validateUninstallTarget,
  parseHostHeader,
  isAllowedHost,
  isAllowedOrigin,
  createRequestGuard,
  isValidUuid,
  isValidSnapshotDate,
  parsePid,
};
