const express = require('express');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const { execFile, execFileSync } = require('child_process');
const safety = require('./lib/safety');

const app = express();
const PORT = process.env.PORT || 3847;

// Host/Origin guard first: blocks DNS rebinding and cross-site (CSRF) requests.
app.disable('x-powered-by');
app.use(safety.createRequestGuard());
app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const HOME = os.homedir();
const IS_DARWIN = process.platform === 'darwin';

/** Symlinked root entries on macOS that duplicate paths (e.g. var → private/var). */
const MACOS_ROOT_DUPLICATE_NAMES = new Set(['etc', 'tmp', 'var', 'home']);

/** Run a command without a shell. Returns trimmed stdout. */
function run(cmd, args = [], timeout = 5000) {
  return execFileSync(cmd, args, { timeout, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 8 * 1024 * 1024 });
}

function runAsync(cmd, args = [], timeout = 60000) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { timeout }, (err, stdout, stderr) => {
      if (err) { err.stderr = stderr; return reject(err); }
      resolve(stdout);
    });
  });
}

/** Run an AppleScript snippet with positional arguments (never string-interpolated). */
function osascript(lines, args = [], timeout = 60000) {
  const flags = lines.flatMap(l => ['-e', l]);
  return execFileSync('osascript', [...flags, ...args], { timeout, stdio: ['ignore', 'pipe', 'pipe'] });
}

/** Remove a path with administrator privileges; path is passed as an argv item. */
function adminRemove(target, { recreate = false } = {}) {
  osascript([
    'on run argv',
    'set p to item 1 of argv',
    `do shell script "/bin/rm -rf -- " & quoted form of p${recreate ? ' & " && /bin/mkdir -p -- " & quoted form of p' : ''} with administrator privileges`,
    'end run'
  ], [target]);
}

/** Map a SafetyError (or other) to an HTTP response. */
function sendError(res, err) {
  const status = err instanceof safety.SafetyError ? err.status : 500;
  res.status(status).json({ error: err.message });
}

function duArgs(targetPath) {
  // Always pass an absolute path so it can never be parsed as an option.
  const abs = path.resolve(String(targetPath));
  // -x: do not cross filesystem / mount boundaries (prevents inflated totals)
  return IS_DARWIN ? ['-skx', abs] : ['-sk', abs];
}

function parseDuKb(stdout) {
  if (!stdout || !String(stdout).trim()) return 0;
  const kb = parseInt(String(stdout).trim().split(/\s+/)[0], 10);
  return isNaN(kb) ? 0 : kb * 1024;
}

function getMacDiskMount() {
  const dataVol = '/System/Volumes/Data';
  if (IS_DARWIN && fs.existsSync(dataVol)) return dataVol;
  return '/';
}

function getDiskStats(mountPoint) {
  const mp = mountPoint || getMacDiskMount();
  const output = run('df', ['-k', mp], 3000);
  const parts = output.trim().split('\n')[1].split(/\s+/);
  const total = parseInt(parts[1], 10) * 1024;
  const usedColumn = parseInt(parts[2], 10) * 1024;
  const available = parseInt(parts[3], 10) * 1024;
  // total − available matches macOS Storage settings; used column is APFS-reported only
  const usedFromAvail = total - available;
  const used = Number.isFinite(usedFromAvail) && usedFromAvail > 0 ? usedFromAvail : usedColumn;
  return {
    total: isNaN(total) ? 0 : total,
    used: isNaN(used) ? 0 : used,
    available: isNaN(available) ? 0 : available,
    mountPoint: mp
  };
}

/** APFS volume sizes from diskutil — matches macOS Storage accounting better than du alone. */
function getApfsStats() {
  if (!IS_DARWIN) return null;
  try {
    const out = run('diskutil', ['apfs', 'list'], 8000);
    const containerMatch = out.match(/Capacity In Use By Volumes:\s+(\d+)/);
    const dataMatch = out.match(/\(Data\)[\s\S]*?Capacity Consumed:\s+(\d+)/);
    const systemMatch = out.match(/\(System\)[\s\S]*?Capacity Consumed:\s+(\d+)/);
    return {
      containerUsed: containerMatch ? parseInt(containerMatch[1], 10) : 0,
      dataConsumed: dataMatch ? parseInt(dataMatch[1], 10) : 0,
      systemConsumed: systemMatch ? parseInt(systemMatch[1], 10) : 0,
    };
  } catch (_) {
    return null;
  }
}

/** Real macOS system files — never use /System alone (it includes /System/Volumes/Data). */
const MACOS_SYSTEM_PATHS = [
  '/System/Library',
  '/System/Applications',
  '/System/iOSSupport',
  '/System/DriverKit',
];

/** Top-level folders on the Data volume (for System Data residual). */
const DATA_VOLUME_PATHS = ['/Applications', '/Users', '/Library', '/private', '/opt', '/usr'];

async function duSizePaths(paths, timeoutMs = 90000) {
  const sizes = await Promise.all(
    paths.map(p => (fs.existsSync(p) ? duSizeAsync(p, timeoutMs) : Promise.resolve(0)))
  );
  return sizes.reduce((a, b) => a + b, 0);
}

async function estimateSystemDataSize() {
  const apfs = getApfsStats();
  if (apfs?.containerUsed && apfs.systemConsumed) {
    const [apps, users, library, opt] = await Promise.all([
      duSizeAsync('/Applications', 90000),
      duSizeAsync('/Users', 90000),
      duSizeAsync('/Library', 90000),
      fs.existsSync('/opt') ? duSizeAsync('/opt', 90000) : 0,
    ]);
    // Matches macOS Settings "System Data" ≈ container used minus named categories
    return Math.max(0, apfs.containerUsed - apps - users - library - opt - apfs.systemConsumed);
  }
  const accounted = await duSizePaths(DATA_VOLUME_PATHS);
  const dataConsumed = apfs?.dataConsumed || getDiskStats().used;
  return Math.max(0, dataConsumed - accounted);
}

function duSize(targetPath, timeoutMs = 120000) {
  const resolved = path.resolve(targetPath);
  if (resolved === '/') return getDiskStats().used;

  try {
    const output = execFileSync('du', duArgs(targetPath), {
      timeout: timeoutMs,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'ignore']
    });
    return parseDuKb(output);
  } catch (err) {
    return parseDuKb(err.stdout);
  }
}

function duSizeAsync(targetPath, timeoutMs = 300000) {
  if (typeof targetPath !== 'string' || targetPath.includes('\0')) return Promise.resolve(0);
  const resolved = path.resolve(targetPath);
  if (resolved === '/') return Promise.resolve(getDiskStats().used);

  return new Promise((resolve) => {
    execFile('du', duArgs(targetPath), { timeout: timeoutMs }, (error, stdout) => {
      resolve(parseDuKb(stdout));
    });
  });
}

function safeStat(p) {
  try { return fs.lstatSync(p); } catch (_) { return null; }
}

function listDir(targetPath, { showHidden = false } = {}) {
  let entries;
  try { entries = fs.readdirSync(targetPath, { withFileTypes: true }); }
  catch (_) { return { error: 'Permission denied' }; }

  const isRoot = path.resolve(targetPath) === '/';
  const items = [];
  for (const entry of entries) {
    if (!showHidden && (entry.name.startsWith('.') || entry.name === '.DS_Store' || entry.name.startsWith('._'))) continue;

    const fullPath = path.join(targetPath, entry.name);
    try {
      const isSymlink = entry.isSymbolicLink();
      // Skip macOS root symlinks that duplicate other folders (var, tmp, etc.)
      if (isRoot && IS_DARWIN && isSymlink && MACOS_ROOT_DUPLICATE_NAMES.has(entry.name)) continue;

      const lst = safeStat(fullPath);
      if (!lst) continue;

      const isDir = lst.isDirectory();
      let size = 0;
      let modified = lst.mtime;
      const isHidden = entry.name.startsWith('.');

      if (!isDir) {
        size = lst.isFile() ? lst.size : 0;
      }

      const item = {
        name: entry.name,
        path: fullPath,
        size,
        isDirectory: isDir,
        isSymlink,
        isHidden,
        modified,
        extension: isDir ? 'folder' : path.extname(entry.name).toLowerCase()
      };

      if (isSymlink) {
        try { item.linkTarget = fs.readlinkSync(fullPath); } catch (_) {}
        item.overlaps = isRoot && IS_DARWIN;
      }

      items.push(item);
    } catch (_) {}
  }

  items.sort((a, b) => {
    if (a.isDirectory && !b.isDirectory) return -1;
    if (!a.isDirectory && b.isDirectory) return 1;
    if (b.size !== a.size) return b.size - a.size;
    return a.name.localeCompare(b.name);
  });

  return { items };
}

// ═══════════════════════════════════════════
//  DISK INFO
// ═══════════════════════════════════════════
app.get('/api/disk-info', (req, res) => {
  try {
    const { total, used, available } = getDiskStats();

    let diskName = 'Macintosh HD';
    try {
      const line = run('diskutil', ['info', '/'], 2000).split('\n').find(l => l.includes('Volume Name'));
      diskName = line?.split(':')[1]?.trim() || diskName;
    } catch (_) {}

    let macModel = '';
    try { macModel = run('sysctl', ['-n', 'hw.model'], 1000).trim(); } catch (_) {}
    let macOS = '';
    try { macOS = run('sw_vers', ['-productVersion'], 1000).trim(); } catch (_) {}
    let chip = '';
    try { chip = run('sysctl', ['-n', 'machdep.cpu.brand_string'], 1000).trim(); } catch (_) {}
    if (!chip) {
      try { chip = run('sysctl', ['-n', 'hw.optional.arm64'], 1000).trim(); } catch (_) {}
    }

    res.json({
      hostname: os.hostname(),
      platform: os.platform(),
      arch: os.arch(),
      macModel,
      macOSVersion: macOS,
      chip: chip === '1' ? 'Apple Silicon' : chip,
      diskName,
      totalMemory: os.totalmem(),
      freeMemory: os.freemem(),
      disk: { total, used, available },
      homeDir: HOME,
      username: os.userInfo().username
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════
//  VOLUMES
// ═══════════════════════════════════════════
app.get('/api/volumes', (req, res) => {
  try {
    const output = run('df', ['-k'], 5000);
    const lines = output.trim().split('\n').slice(1);
    const volumes = [];
    const seen = new Set();

    for (const line of lines) {
      const parts = line.trim().split(/\s+/);
      if (parts.length < 5) continue;
      const mountPoint = parts[parts.length - 1];
      if (!mountPoint.startsWith('/') || mountPoint === '/dev') continue;
      if (mountPoint.includes('CoreSimulator') || mountPoint.includes('Cryptex')) continue;
      if (mountPoint.startsWith('/System/Volumes/') && !mountPoint.endsWith('/Data')) continue;
      if (seen.has(mountPoint)) continue;
      seen.add(mountPoint);

      const total = parseInt(parts[1], 10) * 1024;
      const used = parseInt(parts[2], 10) * 1024;
      const available = parseInt(parts[3], 10) * 1024;
      if (isNaN(total) || total === 0) continue;

      volumes.push({
        name: mountPoint === '/' ? 'Macintosh HD' : path.basename(mountPoint) || mountPoint,
        path: mountPoint,
        total,
        used: isNaN(used) ? total - available : used,
        available,
        filesystem: parts[0]
      });
    }

    volumes.sort((a, b) => (a.path === '/' ? -1 : b.path === '/' ? 1 : a.path.localeCompare(b.path)));
    res.json(volumes);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════
//  STORAGE BREAKDOWN (Apple-style map)
// ═══════════════════════════════════════════
/** Non-overlapping top-level zones — subset paths are quick-access only (marked subset). */
const STORAGE_ZONES = () => {
  const home = HOME;
  return [
    { id: 'system', name: 'macOS', paths: MACOS_SYSTEM_PATHS, path: '/System/Library', icon: '⚙️', color: '#a78bfa' },
    { id: 'applications', name: 'Applications', path: '/Applications', icon: '📦', color: '#4ade80' },
    { id: 'users', name: 'Users', path: '/Users', icon: '👤', color: '#f472b6' },
    { id: 'library', name: 'System Library', path: '/Library', icon: '🏛️', color: '#60a5fa' },
    { id: 'systemdata', name: 'System Data', path: '/private', icon: '🔒', color: '#fb923c', computed: true,
      description: 'APFS overhead, snapshots & hidden system files (matches macOS Settings catch-all)' },
    { id: 'opt', name: 'Optional Software', path: '/opt', icon: '🔧', color: '#fbbf24' },
    { id: 'volumes', name: 'Other Volumes', path: '/Volumes', icon: '💽', color: '#94a3b8' },
    // Quick-access (inside paths above — not additive)
    { id: 'var', name: 'Logs & Caches', path: '/private/var', icon: '🗄️', color: '#fb923c', subset: true },
    { id: 'developer', name: 'Developer', path: path.join(home, 'Library/Developer'), icon: '👨‍💻', color: '#2dd4bf', subset: true },
    { id: 'caches', name: 'User Caches', path: path.join(home, 'Library/Caches'), icon: '🧹', color: '#fb7185', subset: true },
    { id: 'containers', name: 'App Containers', path: path.join(home, 'Library/Containers'), icon: '📱', color: '#c084fc', subset: true },
    { id: 'mail', name: 'Mail Data', path: path.join(home, 'Library/Mail'), icon: '✉️', color: '#f87171', subset: true },
    { id: 'photos', name: 'Photos Library', path: path.join(home, 'Pictures/Photos Library.photoslibrary'), icon: '🖼️', color: '#fcd34d', subset: true },
    { id: 'icloud', name: 'iCloud Drive', path: path.join(home, 'Library/Mobile Documents/com~apple~CloudDocs'), icon: '☁️', color: '#86efac', subset: true },
    { id: 'trash', name: 'Trash', path: path.join(home, '.Trash'), icon: '🗑️', color: '#71717a', subset: true },
  ];
};

async function zoneSize(zone) {
  if (zone.computed && zone.id === 'systemdata') return estimateSystemDataSize();
  if (zone.paths?.length) return duSizePaths(zone.paths);
  if (zone.path && fs.existsSync(zone.path)) return duSizeAsync(zone.path, 90000);
  return 0;
}

app.get('/api/storage-map', async (req, res) => {
  const root = req.query.path || '/';
  const quick = req.query.quick === '1';
  const zones = STORAGE_ZONES();

  if (quick) {
    const results = zones.map(zone => ({ ...zone, exists: true, size: 0 }));
    return res.json({ root, zones: results });
  }

  const systemDataSize = await estimateSystemDataSize();
  const results = await Promise.all(zones.map(async (zone) => {
    const exists = zone.computed || zone.paths?.length
      ? zone.paths?.every(p => fs.existsSync(p)) ?? true
      : fs.existsSync(zone.path);
    let size = 0;
    if (exists) size = await zoneSize(zone);
    return { ...zone, exists, size };
  }));

  results.sort((a, b) => b.size - a.size);
  const disk = getDiskStats();
  const apfs = getApfsStats();
  const primary = results.filter(z => !z.subset);
  res.json({
    root,
    zones: results,
    diskStats: disk,
    apfsStats: apfs,
    primaryZones: primary,
    systemDataNote: 'System Data includes APFS snapshots, VM swap, and space macOS labels as "System Data" in Settings — not just /private/var.',
  });
});

// ═══════════════════════════════════════════
//  LARGEST FILES
// ═══════════════════════════════════════════
app.get('/api/largest-files', (req, res) => {
  const targetPath = path.resolve(req.query.path || HOME);
  const limit = Math.min(parseInt(req.query.limit, 10) || 50, 200);
  const minSize = parseInt(req.query.minSize, 10) || 10 * 1024 * 1024;
  const maxDepth = parseInt(req.query.depth, 10) || 10;
  const files = [];

  function walk(dir, depth) {
    if (files.length >= limit * 3 || depth > maxDepth) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }

    for (const entry of entries) {
      if (entry.name.startsWith('.') && entry.name !== '.Trash') continue;
      const fp = path.join(dir, entry.name);
      try {
        if (entry.isDirectory()) {
          if (entry.name === 'node_modules' && depth > 2) continue;
          walk(fp, depth + 1);
        } else if (entry.isFile()) {
          const st = fs.statSync(fp);
          if (st.size >= minSize) {
            files.push({
              name: entry.name,
              path: fp,
              size: st.size,
              modified: st.mtime,
              extension: path.extname(entry.name).toLowerCase()
            });
          }
        }
      } catch (_) {}
    }
  }

  try {
    if (!fs.existsSync(targetPath)) return res.status(404).json({ error: 'Not found' });
    walk(targetPath, 0);
    files.sort((a, b) => b.size - a.size);
    res.json({ target: targetPath, minSize, files: files.slice(0, limit) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════
//  LIST
// ═══════════════════════════════════════════
app.get('/api/list', (req, res) => {
  const targetPath = path.resolve(req.query.path || HOME);
  const showHidden = req.query.hidden === '1';

  try {
    if (!fs.existsSync(targetPath)) return res.status(404).json({ error: 'Path not found' });
    const stat = safeStat(targetPath);
    if (!stat) return res.status(403).json({ error: 'Permission denied' });

    const result = listDir(targetPath, { showHidden });
    if (result.error) return res.status(403).json({ error: result.error });

    const isRoot = path.resolve(targetPath) === '/';
    const payload = {
      name: path.basename(targetPath) || targetPath,
      path: targetPath,
      parentPath: path.dirname(targetPath),
      isRoot,
      isDirectory: stat.isDirectory(),
      modified: stat.mtime,
      items: result.items,
      totalSize: null,
      measuredSize: null,
      itemCount: result.items.length,
      sizeNote: isRoot && IS_DARWIN
        ? 'Disk total from system. Top-level folders may overlap on macOS.'
        : null
    };

    if (isRoot) {
      const disk = getDiskStats();
      payload.diskStats = disk;
      payload.measuredSize = disk.used;
      payload.totalSize = disk.used;
    }

    res.json(payload);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════
//  ASYNC SIZE
// ═══════════════════════════════════════════
app.get('/api/size', (req, res) => {
  const targetPath = req.query.path;
  if (!targetPath) return res.status(400).json({ error: 'Path required' });

  const resolved = path.resolve(targetPath);
  if (resolved === '/') {
    const disk = getDiskStats();
    let itemCount = 0;
    try { itemCount = fs.readdirSync('/').length; } catch (_) {}
    return res.json({ path: '/', size: disk.used, itemCount, source: 'df' });
  }

  // macOS "System Data" is APFS-unattributed space, not du(/private) alone
  if (IS_DARWIN && resolved === '/private') {
    estimateSystemDataSize().then(size => {
      let itemCount = 0;
      try { itemCount = fs.readdirSync('/private').length; } catch (_) {}
      res.json({ path: '/private', size, itemCount, source: 'apfs-estimate' });
    });
    return;
  }

  execFile('du', duArgs(targetPath), { timeout: 300000 }, (error, stdout) => {
    const size = parseDuKb(stdout);
    let itemCount = 0;
    try { itemCount = fs.readdirSync(targetPath).length; } catch (_) {}
    res.json({ path: targetPath, size, itemCount, source: 'du' });
  });
});

// ═══════════════════════════════════════════
//  BATCH SIZE (parallel folder sizing)
// ═══════════════════════════════════════════
app.post('/api/batch-size', async (req, res) => {
  const paths = req.body.paths;
  if (!Array.isArray(paths) || paths.length === 0) return res.status(400).json({ error: 'paths array required' });
  if (paths.length > 20) return res.status(400).json({ error: 'Max 20 paths per batch' });

  if (!paths.every(p => typeof p === 'string' && p.length > 0 && p.length <= 4096 && !p.includes('\0'))) {
    return res.status(400).json({ error: 'paths must be non-empty strings' });
  }

  const results = await Promise.all(paths.map(async (p) => ({
    path: p,
    size: await duSizeAsync(p, 120000),
    itemCount: (() => { try { return fs.readdirSync(p).length; } catch (_) { return 0; } })()
  })));

  res.json(results);
});

// ═══════════════════════════════════════════
//  SEARCH
// ═══════════════════════════════════════════
app.get('/api/search', (req, res) => {
  const targetPath = path.resolve(req.query.path || HOME);
  const query = (req.query.q || '').toLowerCase().trim();
  const limit = Math.min(parseInt(req.query.limit, 10) || 100, 500);
  if (!query) return res.json({ results: [] });

  const results = [];
  const maxDepth = parseInt(req.query.depth, 10) || 8;

  function walk(dir, depth) {
    if (results.length >= limit || depth > maxDepth) return;
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (_) { return; }

    for (const entry of entries) {
      if (results.length >= limit) return;
      if (entry.name.startsWith('.') && entry.name !== '.Trash') continue;
      const fp = path.join(dir, entry.name);
      const match = entry.name.toLowerCase().includes(query);
      try {
        if (match) {
          const st = fs.statSync(fp);
          results.push({
            name: entry.name,
            path: fp,
            size: st.isDirectory() ? 0 : st.size,
            isDirectory: st.isDirectory(),
            modified: st.mtime
          });
        }
        if (entry.isDirectory()) walk(fp, depth + 1);
      } catch (_) {}
    }
  }

  try {
    walk(targetPath, 0);
    results.sort((a, b) => b.size - a.size);
    res.json({ query, target: targetPath, results });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════
//  CATEGORIES
// ═══════════════════════════════════════════
app.get('/api/categories', (req, res) => {
  const cats = [
    { name: 'Macintosh HD', path: '/', icon: '💽', color: '#f772a0', group: 'disk' },
    { name: 'macOS', path: '/System/Library', icon: '⚙️', color: '#748ffc', group: 'system' },
    { name: 'System Library', path: '/Library', icon: '🏛️', color: '#5c7cfa', group: 'system' },
    { name: 'System Data', path: '/private', icon: '🔒', color: '#e64980', group: 'system' },
    { name: 'Logs & Caches', path: '/private/var', icon: '🗄️', color: '#ff922b', group: 'system' },
    { name: 'Applications', path: '/Applications', icon: '📦', color: '#38d9a9', group: 'apps' },
    { name: 'User Library', path: path.join(HOME, 'Library'), icon: '📚', color: '#845ef7', group: 'user' },
    { name: 'Caches', path: path.join(HOME, 'Library/Caches'), icon: '🗄️', color: '#ff922b', group: 'user' },
    { name: 'Containers', path: path.join(HOME, 'Library/Containers'), icon: '📱', color: '#cc5de8', group: 'user' },
    { name: 'Developer', path: path.join(HOME, 'Library/Developer'), icon: '👨‍💻', color: '#20c997', group: 'user' },
    { name: 'Documents', path: path.join(HOME, 'Documents'), icon: '📄', color: '#5c7cfa', group: 'user' },
    { name: 'Downloads', path: path.join(HOME, 'Downloads'), icon: '⬇️', color: '#ff6b6b', group: 'user' },
    { name: 'Desktop', path: path.join(HOME, 'Desktop'), icon: '🖥️', color: '#51cf66', group: 'user' },
    { name: 'Pictures', path: path.join(HOME, 'Pictures'), icon: '🖼️', color: '#ffa94d', group: 'user' },
    { name: 'Music', path: path.join(HOME, 'Music'), icon: '🎵', color: '#cc5de8', group: 'user' },
    { name: 'Movies', path: path.join(HOME, 'Movies'), icon: '🎬', color: '#ff922b', group: 'user' },
    { name: 'iCloud Drive', path: path.join(HOME, 'Library/Mobile Documents/com~apple~CloudDocs'), icon: '☁️', color: '#69db7c', group: 'cloud' },
    { name: 'Mail', path: path.join(HOME, 'Library/Mail'), icon: '✉️', color: '#4dabf7', group: 'cloud' },
    { name: 'Trash', path: path.join(HOME, '.Trash'), icon: '🗑️', color: '#636e72', group: 'disk' },
  ];

  res.json(cats.map(cat => ({ ...cat, exists: fs.existsSync(cat.path), size: 0 })));
});

// ═══════════════════════════════════════════
//  DELETE / TRASH / REVEAL / OPEN
// ═══════════════════════════════════════════
app.delete('/api/delete', (req, res) => {
  try {
    const { realPath: rp, stat: st } = safety.validateDeleteTarget(req.body?.path);
    const sizeBefore = st.isDirectory() ? duSize(rp, 30000) : st.size;

    try {
      if (st.isDirectory()) fs.rmSync(rp, { recursive: true, force: true });
      else fs.unlinkSync(rp);
    } catch (_) {
      adminRemove(rp);
    }

    res.json({ success: true, deletedPath: rp, freedSpace: sizeBefore });
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/trash', (req, res) => {
  try {
    const { realPath: rp, stat: st } = safety.validateDeleteTarget(req.body?.path);
    const sizeBefore = st.isDirectory() ? duSize(rp, 30000) : st.size;

    try {
      osascript([
        'on run argv',
        'tell application "Finder" to delete POSIX file (item 1 of argv)',
        'end run'
      ], [rp], 5000);
    } catch (_) {
      try {
        const trashDir = path.join(HOME, '.Trash');
        let dest = path.join(trashDir, path.basename(rp));
        let c = 1;
        while (fs.existsSync(dest)) {
          const ext = path.extname(rp);
          dest = path.join(trashDir, `${path.basename(rp, ext)} ${c}${ext}`);
          c++;
        }
        fs.renameSync(rp, dest);
      } catch (_) {
        adminRemove(rp);
      }
    }
    res.json({ success: true, trashedPath: rp, freedSpace: sizeBefore });
  } catch (err) {
    sendError(res, err);
  }
});

/** Validate a path for open/reveal: absolute, no traversal/null bytes, must exist. */
function existingPathFromBody(body) {
  const abs = safety.sanitizePathInput(body?.path);
  if (!fs.existsSync(abs)) throw new safety.SafetyError('Not found', 404);
  return abs;
}

app.post('/api/reveal', (req, res) => {
  try {
    execFileSync('open', ['-R', existingPathFromBody(req.body)], { timeout: 3000 });
    res.json({ success: true });
  } catch (err) {
    sendError(res, err);
  }
});

app.post('/api/open', (req, res) => {
  try {
    execFileSync('open', [existingPathFromBody(req.body)], { timeout: 3000 });
    res.json({ success: true });
  } catch (err) {
    sendError(res, err);
  }
});

// ═══════════════════════════════════════════
//  SMART CLEANUP
// ═══════════════════════════════════════════
const SMART_LOCATIONS = [
  { id: 'simulators', name: 'Unavailable Xcode Simulators', path: '/Library/Developer/CoreSimulator/Volumes', type: 'command', desc: 'Broken virtual devices for iOS testing' },
  { id: 'simulators_all', name: 'ALL Xcode Simulators', path: '/Library/Developer/CoreSimulator', type: 'command', desc: 'Wipe all simulator device instances (recover ~5GB+)' },
  { id: 'derivedData', name: 'Xcode Derived Data', path: path.join(HOME, 'Library/Developer/Xcode/DerivedData'), type: 'folder', desc: 'Cached build files for Xcode projects' },
  { id: 'archives', name: 'Xcode Archives', path: path.join(HOME, 'Library/Developer/Xcode/Archives'), type: 'folder', desc: 'Old app builds and debug symbols' },
  { id: 'deviceSupport', name: 'iOS DeviceSupport', path: path.join(HOME, 'Library/Developer/Xcode/iOS DeviceSupport'), type: 'folder', desc: 'Cached symbol files for physical iOS devices' },
  { id: 'npmCache', name: 'NPM Cache', path: path.join(HOME, '.npm'), type: 'folder', desc: 'Node package manager cache' },
  { id: 'pnpmCache', name: 'PNPM Global Store', path: path.join(HOME, 'Library/pnpm/store'), type: 'folder', desc: 'PNPM package cache' },
  { id: 'yarnCache', name: 'Yarn Cache', path: path.join(HOME, 'Library/Caches/Yarn'), type: 'folder', desc: 'Yarn package cache' },
  { id: 'pipCache', name: 'Python PIP Cache', path: path.join(HOME, '.cache/pip'), type: 'folder', desc: 'Python pip package cache' },
  { id: 'gradleCache', name: 'Gradle Cache', path: path.join(HOME, '.gradle/caches'), type: 'folder', desc: 'Android build system cache' },
  { id: 'homebrewCache', name: 'Homebrew Cache', path: path.join(HOME, 'Library/Caches/Homebrew'), type: 'folder', desc: 'Homebrew download cache' },
  { id: 'browserCache', name: 'Browser Caches', path: path.join(HOME, 'Library/Caches'), type: 'folder', desc: 'Safari, Chrome, and other browser caches' },
  { id: 'spotlight', name: 'Spotlight Index', path: path.join(HOME, 'Library/Metadata/CoreSpotlight'), type: 'folder', desc: 'Spotlight metadata cache' },
  { id: 'wallpaperAerials', name: 'Apple Aerial Wallpapers', path: '/Library/Application Support/com.apple.wallpaper/aerials/videos', type: 'folder', desc: 'Downloaded dynamic screensaver videos (safe to delete, OS will re-download)' },
  { id: 'codexRuntimes', name: 'Codex Runtimes Cache', path: path.join(HOME, '.cache/codex-runtimes'), type: 'folder', desc: 'Cached runtimes for Codex/Gemini tools' },
  { id: 'huggingfaceCache', name: 'HuggingFace Cache', path: path.join(HOME, '.cache/huggingface'), type: 'folder', desc: 'Downloaded HuggingFace AI model files (safe to clear)' },
  { id: 'playwrightCache', name: 'Playwright Browser Cache', path: path.join(HOME, 'Library/Caches/ms-playwright-go'), type: 'folder', desc: 'Playwright test runner browser binaries' },
  { id: 'vscodeVSIXs', name: 'VS Code Extension Downloads', path: path.join(HOME, 'Library/Application Support/Code/CachedExtensionVSIXs'), type: 'folder', desc: 'Cached VS Code extension installation packages' },
  { id: 'vscodeCachedData', name: 'VS Code Cache Data', path: path.join(HOME, 'Library/Application Support/Code/CachedData'), type: 'folder', desc: 'VS Code internal optimization caches' },
  { id: 'cursorCachedData', name: 'Cursor Cache Data', path: path.join(HOME, 'Library/Application Support/Cursor/CachedData'), type: 'folder', desc: 'Cursor internal optimization caches' }
];

let dynamicSmartLocations = [];

app.get('/api/smart-scan', (req, res) => {
  dynamicSmartLocations = [];
  const results = [];

  for (const loc of SMART_LOCATIONS) {
    let size = 0;
    try {
      if (fs.existsSync(loc.path)) size = duSize(loc.path, 60000);
    } catch (_) {}
    results.push({ ...loc, size });
  }

  // Xcode Simulator Runtime Images (the massive hidden system data runtimes)
  try {
    const runtimesOutput = run('xcrun', ['simctl', 'runtime', 'list', '--json'], 15000);
    const runtimesData = JSON.parse(runtimesOutput);
    for (const uuid in runtimesData) {
      const runtime = runtimesData[uuid];
      if (runtime.deletable && safety.isValidUuid(uuid)) {
        let size = runtime.sizeBytes || 0;
        if (size === 0 && runtime.path && fs.existsSync(runtime.path)) {
          try {
            size = fs.statSync(runtime.path).size;
          } catch (_) {}
        }
        if (size === 0) size = 8 * 1024 * 1024 * 1024; // Default estimate 8GB
        
        const platformName = runtime.platformIdentifier ? runtime.platformIdentifier.split('.').pop().replace('simulator', '') : 'iOS';
        const formattedPlatform = platformName === 'xr' ? 'visionOS' : platformName;
        
        const loc = {
          id: `runtime_${uuid}`,
          name: `Xcode ${formattedPlatform} ${runtime.version} Simulator Runtime`,
          path: runtime.path || '',
          type: 'runtime',
          desc: `Simulator OS system disk image (Build ${runtime.build})`,
          size
        };
        results.push(loc);
        dynamicSmartLocations.push(loc);
      }
    }
  } catch (_) {}

  for (const [dir, prefix, label] of [
    [path.join(HOME, '.pyenv/versions'), 'pyenv_', 'Python'],
    [path.join(HOME, '.nvm/versions/node'), 'nvm_', 'Node.js']
  ]) {
    try {
      if (!fs.existsSync(dir)) continue;
      for (const ver of fs.readdirSync(dir)) {
        const p = path.join(dir, ver);
        if (!safeStat(p)?.isDirectory()) continue;
        const size = duSize(p, 10000);
        const loc = { id: `${prefix}${ver}`, name: `${label} ${ver}`, path: p, type: 'folder', desc: `Installed ${label} toolchain`, size };
        results.push(loc);
        dynamicSmartLocations.push(loc);
      }
    } catch (_) {}
  }

  results.sort((a, b) => b.size - a.size);
  res.json(results);
});

app.post('/api/smart-clean', (req, res) => {
  const { ids } = req.body;
  if (!ids || !Array.isArray(ids)) return res.status(400).json({ error: 'IDs array required' });

  const errors = [];
  let freedSpace = 0;

  for (const id of ids) {
    const loc = SMART_LOCATIONS.find(l => l.id === id) || dynamicSmartLocations.find(l => l.id === id);
    if (!loc) continue;

    try {
      const sizeBefore = loc.size || (fs.existsSync(loc.path) ? duSize(loc.path, 30000) : 0);
      if (loc.id === 'simulators') {
        // Only unavailable devices — never fall back to deleting everything.
        run('xcrun', ['simctl', 'delete', 'unavailable'], 60000);
      } else if (loc.id === 'simulators_all') {
        run('xcrun', ['simctl', 'delete', 'all'], 60000);
      } else if (loc.id.startsWith('runtime_')) {
        const uuid = loc.id.replace('runtime_', '');
        if (!safety.isValidUuid(uuid)) throw new Error('Invalid runtime id');
        run('xcrun', ['simctl', 'runtime', 'delete', uuid], 120000);
      } else if (loc.id === 'npmCache') {
        run('npm', ['cache', 'clean', '--force'], 60000);
      } else if (fs.existsSync(loc.path)) {
        const { realPath } = safety.validateDeleteTarget(loc.path);
        try {
          fs.rmSync(realPath, { recursive: true, force: true });
          fs.mkdirSync(realPath, { recursive: true });
        } catch (_) {
          adminRemove(realPath, { recreate: true });
        }
      }
      freedSpace += sizeBefore;
    } catch (err) {
      errors.push(`${loc.name}: ${err.message}`);
    }
  }

  res.json({ success: true, errors, freedSpace });
});

// ═══════════════════════════════════════════
//  DUPLICATES
// ═══════════════════════════════════════════
app.get('/api/duplicates', (req, res) => {
  const targetPath = req.query.path || HOME;
  try {
    const rp = path.resolve(targetPath);
    if (!fs.existsSync(rp)) return res.status(404).json({ error: 'Not found' });

    const sizeMap = new Map();

    function walk(dir) {
      try {
        for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
          if (f.name.startsWith('.')) continue;
          if (f.name === 'Library' && dir === HOME) continue;
          const fp = path.join(dir, f.name);
          try {
            if (f.isDirectory()) walk(fp);
            else if (f.isFile()) {
              const st = fs.statSync(fp);
              if (st.size > 5 * 1024 * 1024) {
                if (!sizeMap.has(st.size)) sizeMap.set(st.size, []);
                sizeMap.get(st.size).push(fp);
              }
            }
          } catch (_) {}
        }
      } catch (_) {}
    }

    walk(rp);
    const duplicates = [];

    for (const [size, paths] of sizeMap.entries()) {
      if (paths.length <= 1) continue;
      const hashMap = new Map();
      for (const p of paths) {
        try {
          const fd = fs.openSync(p, 'r');
          const buf = Buffer.alloc(1048576);
          const bytesRead = fs.readSync(fd, buf, 0, 1048576, 0);
          fs.closeSync(fd);
          const hash = crypto.createHash('md5').update(buf.slice(0, bytesRead)).digest('hex');
          if (!hashMap.has(hash)) hashMap.set(hash, []);
          hashMap.get(hash).push(p);
        } catch (_) {}
      }
      for (const [, group] of hashMap.entries()) {
        if (group.length > 1) duplicates.push({ size, files: group });
      }
    }

    duplicates.sort((a, b) => (b.size * (b.files.length - 1)) - (a.size * (a.files.length - 1)));
    res.json({ target: rp, groups: duplicates.slice(0, 100) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════
//  PERMISSIONS
// ═══════════════════════════════════════════
app.get('/api/check-permissions', (req, res) => {
  try {
    fs.readdirSync('/Library/Messages');
    res.json({ hasFDA: true });
  } catch (err) {
    res.json({ hasFDA: !(err.code === 'EPERM' || err.code === 'EACCES') });
  }
});

app.post('/api/request-permissions', (req, res) => {
  try {
    execFileSync('open', ['x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles'], { timeout: 5000 });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════
//  ACTIVITY MONITOR
// ═══════════════════════════════════════════
app.get('/api/processes', (req, res) => {
  try {
    const output = run('ps', ['-eo', 'pid,pcpu,rss,comm'], 5000);
    const processes = [];

    for (const line of output.trim().split('\n').slice(1)) {
      const parts = line.trim().split(/\s+/);
      if (parts.length < 4) continue;
      const pid = parts[0];
      const cpu = parseFloat(parts[1]) || 0;
      const memKB = parseInt(parts[2], 10) || 0;
      const comm = parts.slice(3).join(' ');
      if (cpu > 0.1 || memKB > 50000) {
        processes.push({ pid, cpu, mem: memKB * 1024, command: comm });
      }
    }

    processes.sort((a, b) => b.mem - a.mem || b.cpu - a.cpu);
    res.json(processes.slice(0, 100));
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/kill-process', (req, res) => {
  const pidNum = safety.parsePid(req.body?.pid);
  if (pidNum === null) return res.status(400).json({ error: 'Valid PID required' });

  try {
    process.kill(pidNum, 'SIGKILL');
    res.json({ success: true });
  } catch (err) {
    try {
      osascript([
        'on run argv',
        'do shell script "/bin/kill -9 " & quoted form of (item 1 of argv) with administrator privileges',
        'end run'
      ], [String(pidNum)]);
      res.json({ success: true });
    } catch (e) {
      res.status(500).json({ error: e.message });
    }
  }
});

// ═══════════════════════════════════════════
//  APP UNINSTALLER & LEFTOVERS
// ═══════════════════════════════════════════
app.get('/api/apps/list', (req, res) => {
  try {
    const appsDir = '/Applications';
    if (!fs.existsSync(appsDir)) return res.json([]);
    const entries = fs.readdirSync(appsDir, { withFileTypes: true });
    
    const results = [];
    for (const entry of entries) {
      if (!entry.name.endsWith('.app')) continue;
      const fullPath = path.join(appsDir, entry.name);
      const appName = entry.name.replace('.app', '');
      
      // Get Bundle Identifier using native defaults command
      let bundleId = '';
      try {
        bundleId = run('defaults', ['read', path.join(fullPath, 'Contents/Info'), 'CFBundleIdentifier'], 2000).trim();
      } catch (_) {}
      
      // Check for matching directories in Library
      const possibleDirs = [
        path.join(HOME, 'Library/Application Support', appName),
        path.join(HOME, 'Library/Caches', appName),
        path.join(HOME, 'Library/Logs', appName),
        path.join(HOME, 'Library/Preferences', `${bundleId || 'com.company.' + appName}.plist`)
      ];
      if (bundleId) {
        possibleDirs.push(
          path.join(HOME, 'Library/Application Support', bundleId),
          path.join(HOME, 'Library/Caches', bundleId),
          path.join(HOME, 'Library/Containers', bundleId),
          path.join(HOME, 'Library/Logs', bundleId)
        );
      }
      
      const uniquePaths = Array.from(new Set(possibleDirs.filter(p => fs.existsSync(p))));
      const leftovers = [];
      let leftoversSize = 0;
      
      for (const p of uniquePaths) {
        const size = duSize(p, 10000);
        if (size > 0) {
          leftovers.push({ path: p, size });
          leftoversSize += size;
        }
      }
      
      const appSize = duSize(fullPath, 15000);
      
      results.push({
        name: appName,
        path: fullPath,
        appSize,
        leftovers,
        leftoversSize,
        totalSize: appSize + leftoversSize
      });
    }
    
    results.sort((a, b) => b.totalSize - a.totalSize);
    res.json(results);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/apps/uninstall', (req, res) => {
  const { paths } = req.body;
  if (!paths || !Array.isArray(paths)) return res.status(400).json({ error: 'Paths array required' });
  
  const errors = [];
  let freedSpace = 0;
  
  for (const p of paths) {
    try {
      const { realPath } = safety.validateUninstallTarget(p);
      const size = duSize(realPath, 30000);
      try {
        fs.rmSync(realPath, { recursive: true, force: true });
      } catch (_) {
        adminRemove(realPath);
      }
      freedSpace += size;
    } catch (err) {
      errors.push(`${typeof p === 'string' ? path.basename(p) : 'invalid'}: ${err.message}`);
    }
  }

  res.json({ success: true, errors, freedSpace });
});

// ═══════════════════════════════════════════
//  TIME MACHINE SNAPSHOT MANAGER
// ═══════════════════════════════════════════
app.get('/api/time-machine/list', (req, res) => {
  try {
    let output = '';
    try {
      output = run('tmutil', ['listlocalsnapshotdates', '/'], 10000);
    } catch (_) {}
    
    const snapshots = [];
    const lines = output.trim().split('\n');
    for (const line of lines) {
      const cleaned = line.trim();
      if (!cleaned || cleaned.includes('Snapshot dates')) continue;
      snapshots.push({
        name: cleaned,
        date: cleaned
      });
    }
    
    res.json(snapshots);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/time-machine/delete', (req, res) => {
  const name = req.body?.name;
  try {
    if (name === 'all') {
      try {
        run('tmutil', ['deletelocalsnapshots', '/'], 60000);
      } catch (_) {
        osascript(['do shell script "/usr/bin/tmutil deletelocalsnapshots /" with administrator privileges'], [], 60000);
      }
    } else if (name) {
      if (!safety.isValidSnapshotDate(name)) return res.status(400).json({ error: 'Invalid snapshot name' });
      try {
        run('tmutil', ['deletelocalsnapshots', name], 60000);
      } catch (_) {
        osascript([
          'on run argv',
          'do shell script "/usr/bin/tmutil deletelocalsnapshots " & quoted form of (item 1 of argv) with administrator privileges',
          'end run'
        ], [name], 60000);
      }
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ═══════════════════════════════════════════
//  HEALTH CHECK
// ═══════════════════════════════════════════
app.get('/api/health', (req, res) => {
  res.json({ ok: true, port: PORT, uptime: process.uptime() });
});

// ═══════════════════════════════════════════
//  START
// ═══════════════════════════════════════════
// Bind to loopback only — never 0.0.0.0 / ::.
const HOST = '127.0.0.1';

/**
 * Start listening. Returns the http.Server. On EADDRINUSE tries the next port
 * (unless `fallback` is false, e.g. in tests). Port 0 picks an ephemeral port.
 */
function startServer(port = Number(PORT), { fallback = true, open = process.env.NO_OPEN !== '1', quiet = false } = {}) {
  const server = app.listen(port, HOST, () => {
    const actual = server.address().port;
    const url = `http://${HOST}:${actual}`;
    if (!quiet) {
      console.log(`\n  🌸 BloomDisk — ${url}\n`);
      console.log('  Press Ctrl+C to stop.\n');
    }
    if (open && IS_DARWIN) {
      try { execFileSync('open', [url], { timeout: 3000 }); } catch (_) {}
    }
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE' && fallback) {
      console.error(`\n  ⚠️  Port ${port} is in use. Trying ${port + 1}…\n`);
      startServer(port + 1, { fallback, open, quiet });
    } else {
      console.error('Server error:', err.message);
      process.exit(1);
    }
  });
  return server;
}

module.exports = { app, startServer, HOST };

if (require.main === module) startServer(Number(PORT));
