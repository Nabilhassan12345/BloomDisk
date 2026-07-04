const express = require('express');
const path = require('path');
const fs = require('fs');
const os = require('os');
const crypto = require('crypto');
const { execSync, execFile, execFileSync } = require('child_process');

const app = express();
const PORT = process.env.PORT || 3847;

app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const HOME = os.homedir();

const PROTECTED = new Set([
  '/', '/System', '/Library', '/usr', '/bin', '/sbin', '/etc', '/var', '/tmp',
  '/private', '/Applications', HOME
]);

function duSize(targetPath, timeoutMs = 120000) {
  try {
    const output = execFileSync('du', ['-sk', targetPath], {
      timeout: timeoutMs,
      encoding: 'utf8',
      stdio: ['pipe', 'pipe', 'ignore']
    });
    const kb = parseInt(output.trim().split(/\s+/)[0], 10);
    return isNaN(kb) ? 0 : kb * 1024;
  } catch (err) {
    if (err.stdout && String(err.stdout).trim()) {
      const kb = parseInt(String(err.stdout).trim().split(/\s+/)[0], 10);
      if (!isNaN(kb)) return kb * 1024;
    }
    return 0;
  }
}

function duSizeAsync(targetPath, timeoutMs = 300000) {
  return new Promise((resolve) => {
    execFile('du', ['-sk', targetPath], { timeout: timeoutMs }, (error, stdout) => {
      let size = 0;
      if (stdout && stdout.trim()) {
        const kb = parseInt(stdout.trim().split(/\s+/)[0], 10);
        if (!isNaN(kb)) size = kb * 1024;
      }
      resolve(size);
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

  const items = [];
  for (const entry of entries) {
    if (!showHidden && (entry.name.startsWith('.') || entry.name === '.DS_Store' || entry.name.startsWith('._'))) continue;
    const fullPath = path.join(targetPath, entry.name);
    try {
      const isDir = entry.isDirectory();
      const isSymlink = entry.isSymbolicLink();
      let size = 0;
      let modified = null;
      let isHidden = entry.name.startsWith('.');
      if (!isDir && !isSymlink) {
        const st = fs.statSync(fullPath);
        size = st.size;
        modified = st.mtime;
      } else if (isDir) {
        const st = fs.statSync(fullPath);
        modified = st.mtime;
      }
      items.push({
        name: entry.name,
        path: fullPath,
        size,
        isDirectory: isDir,
        isSymlink,
        isHidden,
        modified,
        extension: isDir ? 'folder' : path.extname(entry.name).toLowerCase()
      });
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
    const output = execSync('df -k /', { timeout: 3000, encoding: 'utf8' });
    const parts = output.trim().split('\n')[1].split(/\s+/);
    const total = parseInt(parts[1], 10) * 1024;
    const available = parseInt(parts[3], 10) * 1024;
    const used = total - available;

    let diskName = 'Macintosh HD';
    try {
      diskName = execSync('diskutil info / 2>/dev/null | grep "Volume Name"', { timeout: 2000, encoding: 'utf8' })
        .split(':')[1]?.trim() || diskName;
    } catch (_) {}

    let macModel = '';
    try { macModel = execSync('sysctl -n hw.model 2>/dev/null', { timeout: 1000, encoding: 'utf8' }).trim(); } catch (_) {}
    let macOS = '';
    try { macOS = execSync('sw_vers -productVersion 2>/dev/null', { timeout: 1000, encoding: 'utf8' }).trim(); } catch (_) {}
    let chip = '';
    try { chip = execSync('sysctl -n machdep.cpu.brand_string 2>/dev/null || sysctl -n hw.optional.arm64 2>/dev/null', { timeout: 1000, encoding: 'utf8' }).trim(); } catch (_) {}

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
    const output = execSync('df -k', { timeout: 5000, encoding: 'utf8' });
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
      const available = parseInt(parts[3], 10) * 1024;
      if (isNaN(total) || total === 0) continue;

      volumes.push({
        name: mountPoint === '/' ? 'Macintosh HD' : path.basename(mountPoint) || mountPoint,
        path: mountPoint,
        total,
        used: total - available,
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
const STORAGE_ZONES = () => {
  const home = HOME;
  return [
    { id: 'system', name: 'macOS System', path: '/System', icon: '⚙️', color: '#748ffc' },
    { id: 'library', name: 'System Library', path: '/Library', icon: '🏛️', color: '#5c7cfa' },
    { id: 'applications', name: 'Applications', path: '/Applications', icon: '📦', color: '#38d9a9' },
    { id: 'users', name: 'Users', path: '/Users', icon: '👤', color: '#7c6cf0' },
    { id: 'home', name: 'My Home Folder', path: home, icon: '🏠', color: '#f772a0' },
    { id: 'private', name: 'System Data', path: '/private/var', icon: '🔒', color: '#e64980' },
    { id: 'opt', name: 'Optional Software', path: '/opt', icon: '🔧', color: '#ffa94d' },
    { id: 'usr', name: 'Unix Resources', path: '/usr', icon: '📂', color: '#22b8cf' },
    { id: 'caches', name: 'User Caches', path: path.join(home, 'Library/Caches'), icon: '🗄️', color: '#ff922b' },
    { id: 'containers', name: 'App Containers', path: path.join(home, 'Library/Containers'), icon: '📱', color: '#cc5de8' },
    { id: 'logs', name: 'System Logs', path: '/private/var/log', icon: '📃', color: '#636e72' },
    { id: 'mobile', name: 'iOS Backups', path: path.join(home, 'Library/Application Support/MobileSync'), icon: '📲', color: '#4dabf7' },
    { id: 'mail', name: 'Mail Data', path: path.join(home, 'Library/Mail'), icon: '✉️', color: '#ff6b6b' },
    { id: 'photos', name: 'Photos Library', path: path.join(home, 'Pictures/Photos Library.photoslibrary'), icon: '🖼️', color: '#ffd43b' },
    { id: 'icloud', name: 'iCloud Drive', path: path.join(home, 'Library/Mobile Documents/com~apple~CloudDocs'), icon: '☁️', color: '#69db7c' },
    { id: 'trash', name: 'Trash', path: path.join(home, '.Trash'), icon: '🗑️', color: '#868e96' },
  ];
};

app.get('/api/storage-map', async (req, res) => {
  const root = req.query.path || '/';
  const quick = req.query.quick === '1';
  const zones = STORAGE_ZONES();

  if (quick) {
    const results = zones.map(zone => ({ ...zone, exists: fs.existsSync(zone.path), size: 0 }));
    return res.json({ root, zones: results });
  }

  const results = await Promise.all(zones.map(async (zone) => {
    const exists = fs.existsSync(zone.path);
    let size = 0;
    if (exists) size = await duSizeAsync(zone.path, 90000);
    return { ...zone, exists, size };
  }));

  results.sort((a, b) => b.size - a.size);
  res.json({ root, zones: results });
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

    res.json({
      name: path.basename(targetPath) || targetPath,
      path: targetPath,
      parentPath: path.dirname(targetPath),
      isRoot: targetPath === '/',
      isDirectory: stat.isDirectory(),
      modified: stat.mtime,
      items: result.items,
      totalSize: result.items.reduce((s, i) => s + i.size, 0),
      itemCount: result.items.length
    });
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

  execFile('du', ['-sk', targetPath], { timeout: 300000 }, (error, stdout) => {
    let size = 0;
    if (stdout && stdout.trim()) {
      const kb = parseInt(stdout.trim().split(/\s+/)[0], 10);
      if (!isNaN(kb)) size = kb * 1024;
    }
    let itemCount = 0;
    try { itemCount = fs.readdirSync(targetPath).length; } catch (_) {}
    res.json({ path: targetPath, size, itemCount });
  });
});

// ═══════════════════════════════════════════
//  BATCH SIZE (parallel folder sizing)
// ═══════════════════════════════════════════
app.post('/api/batch-size', async (req, res) => {
  const paths = req.body.paths;
  if (!Array.isArray(paths) || paths.length === 0) return res.status(400).json({ error: 'paths array required' });
  if (paths.length > 20) return res.status(400).json({ error: 'Max 20 paths per batch' });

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
    { name: 'System', path: '/System', icon: '⚙️', color: '#748ffc', group: 'system' },
    { name: 'System Library', path: '/Library', icon: '🏛️', color: '#5c7cfa', group: 'system' },
    { name: 'System Data', path: '/private/var', icon: '🔒', color: '#e64980', group: 'system' },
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
  const targetPath = req.body.path;
  if (!targetPath) return res.status(400).json({ error: 'Path required' });
  if (PROTECTED.has(path.resolve(targetPath))) return res.status(403).json({ error: 'Protected system path' });

  try {
    const rp = path.resolve(targetPath);
    if (!fs.existsSync(rp)) return res.status(404).json({ error: 'Not found' });
    const st = fs.lstatSync(rp);
    const sizeBefore = st.isDirectory() ? duSize(rp, 30000) : st.size;

    try {
      if (st.isDirectory()) fs.rmSync(rp, { recursive: true, force: true });
      else fs.unlinkSync(rp);
    } catch (err) {
      execSync(`osascript -e 'do shell script "rm -rf \\"${rp.replace(/"/g, '\\"')}\\"" with administrator privileges'`);
    }

    res.json({ success: true, deletedPath: rp, freedSpace: sizeBefore });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/trash', (req, res) => {
  const targetPath = req.body.path;
  if (!targetPath) return res.status(400).json({ error: 'Path required' });

  try {
    const rp = path.resolve(targetPath);
    if (!fs.existsSync(rp)) return res.status(404).json({ error: 'Not found' });
    const st = fs.lstatSync(rp);
    const sizeBefore = st.isDirectory() ? duSize(rp, 30000) : st.size;

    try {
      execSync(`osascript -e 'tell application "Finder" to delete POSIX file "${rp.replace(/"/g, '\\"')}"'`, { timeout: 5000 });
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
      } catch (err2) {
        execSync(`osascript -e 'do shell script "rm -rf \\"${rp.replace(/"/g, '\\"')}\\"" with administrator privileges'`);
      }
    }
    res.json({ success: true, trashedPath: rp, freedSpace: sizeBefore });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/reveal', (req, res) => {
  try {
    execSync(`open -R "${path.resolve(req.body.path)}"`, { timeout: 3000 });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/open', (req, res) => {
  try {
    execSync(`open "${path.resolve(req.body.path)}"`, { timeout: 3000 });
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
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
    const runtimesOutput = execSync('xcrun simctl runtime list --json', { timeout: 15000, encoding: 'utf8' });
    const runtimesData = JSON.parse(runtimesOutput);
    for (const uuid in runtimesData) {
      const runtime = runtimesData[uuid];
      if (runtime.deletable) {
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
        execSync('xcrun simctl delete unavailable 2>/dev/null || xcrun simctl delete all', { timeout: 60000 });
      } else if (loc.id === 'simulators_all') {
        execSync('xcrun simctl delete all', { timeout: 60000 });
      } else if (loc.id.startsWith('runtime_')) {
        const uuid = loc.id.replace('runtime_', '');
        execSync(`xcrun simctl runtime delete ${uuid}`, { timeout: 120000 });
      } else if (loc.id === 'npmCache') {
        execSync('npm cache clean --force', { timeout: 60000 });
      } else if (fs.existsSync(loc.path)) {
        try {
          fs.rmSync(loc.path, { recursive: true, force: true });
          fs.mkdirSync(loc.path, { recursive: true });
        } catch (_) {
          execSync(`osascript -e 'do shell script "rm -rf \\"${loc.path.replace(/"/g, '\\"')}\\"/*" with administrator privileges'`, { timeout: 60000 });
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
    execSync('open "x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles"');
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
    const output = execSync('ps -eo pid,pcpu,rss,comm', { encoding: 'utf8', maxBuffer: 1024 * 1024 });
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
  const { pid } = req.body;
  if (!pid) return res.status(400).json({ error: 'PID required' });
  const pidNum = parseInt(pid, 10);

  try {
    execSync(`kill -9 ${pidNum}`);
    res.json({ success: true });
  } catch (err) {
    try {
      execSync(`osascript -e 'do shell script "kill -9 ${pidNum}" with administrator privileges'`, { timeout: 60000 });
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
        bundleId = execSync(`defaults read "${path.join(fullPath, 'Contents/Info')}" CFBundleIdentifier 2>/dev/null`, { timeout: 2000, encoding: 'utf8' }).trim();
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
      if (fs.existsSync(p)) {
        const size = duSize(p, 30000);
        try {
          fs.rmSync(p, { recursive: true, force: true });
        } catch (_) {
          execSync(`osascript -e 'do shell script "rm -rf \\"${p.replace(/"/g, '\\"')}\\"" with administrator privileges'`, { timeout: 60000 });
        }
        freedSpace += size;
      }
    } catch (err) {
      errors.push(`${path.basename(p)}: ${err.message}`);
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
      output = execSync('tmutil listlocalsnapshotdates / 2>/dev/null', { timeout: 10000, encoding: 'utf8' });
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
  const { name } = req.body;
  try {
    if (name === 'all') {
      try {
        execSync('tmutil deletelocalsnapshots /', { timeout: 60000 });
      } catch (_) {
        execSync(`osascript -e 'do shell script "tmutil deletelocalsnapshots /" with administrator privileges'`, { timeout: 60000 });
      }
    } else if (name) {
      try {
        execSync(`tmutil deletelocalsnapshots ${name}`, { timeout: 60000 });
      } catch (_) {
        execSync(`osascript -e 'do shell script "tmutil deletelocalsnapshots ${name}" with administrator privileges'`, { timeout: 60000 });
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
const HOST = '127.0.0.1';

function startServer(port) {
  const server = app.listen(port, HOST, () => {
    const url = `http://${HOST}:${port}`;
    console.log(`\n  🌻 DaisyDisk Analyzer Pro — ${url}\n`);
    console.log('  Press Ctrl+C to stop.\n');
    if (process.env.NO_OPEN !== '1') {
      try { execSync(`open "${url}"`, { timeout: 3000 }); } catch (_) {}
    }
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`\n  ⚠️  Port ${port} is in use. Trying ${port + 1}…\n`);
      startServer(port + 1);
    } else {
      console.error('Server error:', err.message);
      process.exit(1);
    }
  });
}

startServer(Number(PORT));
