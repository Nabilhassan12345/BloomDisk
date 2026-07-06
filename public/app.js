/* =============================================
   BloomDisk — Application Engine
   https://github.com/Nabilhassan12345/BloomDisk
   ============================================= */

// ── State ──
let currentPath = '';
let homeDir = '';
let currentView = 'sunburst';
let currentData = null;
let selectedItem = null;
let sortField = 'size';
let sortAsc = false;
let totalFreedSpace = parseInt(localStorage.getItem('freedSpace') || '0', 10);
let diskInfo = null;
let sunburstSegments = [];
let treemapRects = [];
let hoveredSegment = null;
let canvasSize = 0;
let showHidden = false;
let filterQuery = '';
let isScanning = false;
let scanTotal = 0;
let scanDone = 0;

let sizeFetchQueue = [];
let activeSizeWorkers = 0;
const MAX_CONCURRENT_SIZES = 6;

// Navigation history for multi-ring sunburst
let navHistory = [];

const COLORS = [
  '#f472b6', '#fb923c', '#a78bfa', '#4ade80', '#38bdf8', '#fbbf24',
  '#f87171', '#2dd4bf', '#c084fc', '#34d399', '#60a5fa', '#fcd34d',
  '#e879f9', '#fb7185', '#818cf8', '#6ee7b7', '#7dd3fc', '#fde047',
  '#fca5a5', '#5eead4', '#d8b4fe', '#86efac', '#93c5fd', '#fdba74',
  '#67e8f9', '#e9d5ff', '#a3e635', '#fda4af', '#a5b4fc', '#f0abfc'
];

const FILE_ICONS = {
  folder: '📁',
  '.js': '📜', '.ts': '📘', '.jsx': '⚛️', '.tsx': '⚛️', '.mjs': '📜', '.cjs': '📜',
  '.html': '🌐', '.css': '🎨', '.scss': '🎨', '.less': '🎨', '.json': '📋',
  '.md': '📝', '.txt': '📝', '.py': '🐍', '.rb': '💎', '.go': '🔷', '.rs': '🦀',
  '.java': '☕', '.swift': '🐦', '.kt': '🟣', '.png': '🖼️', '.jpg': '🖼️',
  '.jpeg': '🖼️', '.gif': '🖼️', '.svg': '🎯', '.webp': '🖼️', '.heic': '🖼️',
  '.mp3': '🎵', '.wav': '🎵', '.flac': '🎵', '.mp4': '🎬', '.mov': '🎬', '.mkv': '🎬',
  '.zip': '📦', '.tar': '📦', '.gz': '📦', '.rar': '📦', '.7z': '📦',
  '.dmg': '💿', '.iso': '💿', '.pkg': '📦', '.pdf': '📕', '.doc': '📘', '.docx': '📘',
  '.app': '📱', '.db': '🗄️', '.sqlite': '🗄️', '.log': '📃', unknown: '📄'
};

document.addEventListener('DOMContentLoaded', init);

async function init() {
  updateLoadingText('Connecting to your Mac…');

  try {
    const diskRes = await fetch('/api/disk-info');
    diskInfo = await diskRes.json();
    homeDir = diskInfo.homeDir;
    currentPath = homeDir;
    navHistory = [{ path: homeDir, name: 'Home', size: 0 }];

    updateDiskCard(diskInfo);
    updateFreedSpace();
    loadVolumes();
    loadCategories();
    await loadPath(homeDir);
    checkFDA();

    setTimeout(() => document.getElementById('loadingOverlay').classList.add('hidden'), 500);
  } catch (err) {
    updateLoadingText('Error: ' + err.message);
    setTimeout(() => document.getElementById('loadingOverlay').classList.add('hidden'), 2000);
  }

  setupDeleteModal();
  setupKeyboard();
  setupContextMenu();

  window.addEventListener('resize', debounce(() => {
    if (currentData) renderCurrentView();
  }, 200));
}

function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

function setupKeyboard() {
  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
    if (e.key === 'ArrowUp' || e.key === 'Backspace') { e.preventDefault(); navigateUp(); }
    if (e.key === 'Delete' && selectedItem) { e.preventDefault(); deleteSelectedItem(); }
    if (e.key === 'Enter' && selectedItem?.isDirectory) navigateTo(selectedItem.path);
    if (e.key === 'f' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); document.getElementById('quickSearch').focus(); }
    if (e.key === 'Escape') closeAllModals();
  });
}

function closeAllModals() {
  ['deleteModal', 'smartModal', 'duplicatesModal', 'activityModal', 'searchModal', 'storageMapModal', 'largestModal']
    .forEach(id => { const el = document.getElementById(id); if (el) el.style.display = 'none'; });
  closeActivityMonitor();
  hideContextMenu();
}

function updateLoadingText(t) { document.getElementById('loadingText').textContent = t; }

// ── Disk Card ──
function updateDiskCard(info) {
  document.getElementById('diskName').textContent = info.diskName || 'Macintosh HD';
  const detail = [info.macModel, info.chip, info.macOSVersion ? `macOS ${info.macOSVersion}` : ''].filter(Boolean).join(' • ');
  document.getElementById('diskDetail').textContent = detail || info.platform;
  document.getElementById('diskUsed').textContent = formatSize(info.disk.used);
  document.getElementById('diskFree').textContent = formatSize(info.disk.available);
  document.getElementById('diskTotal').textContent = formatSize(info.disk.total);
  const pct = info.disk.total ? (info.disk.used / info.disk.total * 100) : 0;
  const pctStr = pct.toFixed(1);
  const fill = document.getElementById('diskUsageFill');
  const pctEl = document.getElementById('diskUsagePct');
  if (pctEl) pctEl.textContent = `${pctStr}% used`;
  fill.classList.remove('usage-ok', 'usage-warn', 'usage-danger');
  fill.classList.add(pct >= 90 ? 'usage-danger' : pct >= 75 ? 'usage-warn' : 'usage-ok');
  setTimeout(() => { fill.style.width = pctStr + '%'; }, 200);

  const memUsed = info.totalMemory - info.freeMemory;
  const memPct = (memUsed / info.totalMemory * 100).toFixed(0);
  document.getElementById('memoryFill').style.width = memPct + '%';
  document.getElementById('memoryValue').textContent = `${formatSize(memUsed)} / ${formatSize(info.totalMemory)}`;
}

async function loadVolumes() {
  try {
    const volumes = await (await fetch('/api/volumes')).json();
    const sel = document.getElementById('volumeSelect');
    sel.innerHTML = volumes.map(v =>
      `<option value="${escPath(v.path)}" ${v.path === '/' ? 'selected' : ''}>${esc(v.name)} — ${formatSize(v.used)} used</option>`
    ).join('');
  } catch (_) {}
}

function switchVolume(mountPath) {
  if (mountPath) navigateTo(mountPath);
}

// ── Categories ──
const GROUP_LABELS = { disk: '💽 Disk', system: '⚙️ System', user: '👤 User', apps: '📦 Apps', cloud: '☁️ Cloud' };

async function loadCategories() {
  try {
    const res = await fetch('/api/categories');
    const categories = await res.json();
    const container = document.getElementById('categoryList');
    container.innerHTML = '';

    let styleEl = document.getElementById('catStyles');
    if (!styleEl) { styleEl = document.createElement('style'); styleEl.id = 'catStyles'; document.head.appendChild(styleEl); }
    let css = '';
    let idx = 0;
    let lastGroup = null;

    for (const cat of categories) {
      if (!cat.exists) continue;

      if (cat.group && cat.group !== lastGroup) {
        lastGroup = cat.group;
        const header = document.createElement('div');
        header.className = 'category-group-label';
        header.textContent = GROUP_LABELS[cat.group] || cat.group;
        container.appendChild(header);
      }

      const i = idx++;
      const item = document.createElement('div');
      item.className = 'category-item';
      item.id = `cat-${i}`;
      item.dataset.path = cat.path;
      item.innerHTML = `
        <span class="category-icon">${cat.icon}</span>
        <div class="category-info">
          <span class="category-name">${esc(cat.name)}</span>
          <span class="category-size" id="cat-size-${i}">Scanning…</span>
        </div>
        <div class="category-bar"><div class="category-bar-fill" id="cat-bar-${i}" style="width:0%;background:${cat.color}"></div></div>`;
      item.addEventListener('click', () => navigateTo(cat.path));
      container.appendChild(item);
      css += `#cat-${i}::before{background:${cat.color}}\n`;

      if (cat.path === '/') {
        document.getElementById(`cat-size-${i}`).textContent = formatSize(diskInfo?.disk.used || 0);
        document.getElementById(`cat-bar-${i}`).style.width = '100%';
        continue;
      }

      fetch(`/api/size?path=${encodeURIComponent(cat.path)}`).then(r => r.json()).then(data => {
        const el = document.getElementById(`cat-size-${i}`);
        const bar = document.getElementById(`cat-bar-${i}`);
        if (!el) return;
        el.textContent = `${formatSize(data.size)}${data.itemCount ? ' • ' + data.itemCount + ' items' : ''}`;
        const ref = diskInfo?.disk?.used || diskInfo?.disk?.total || 1;
        bar.style.width = Math.min((data.size / ref * 100), 100) + '%';
      }).catch(() => {});
    }
    styleEl.textContent = css;
  } catch (_) {}
}

// ── Navigation ──
async function navigateTo(p) {
  currentPath = p;
  selectedItem = null;
  filterQuery = '';
  document.getElementById('quickSearch').value = '';
  updateInfoPanel(null);
  updateCategoryHighlight(p);
  sizeFetchQueue = [];
  document.getElementById('contentArea').classList.add('nav-transition');
  setTimeout(() => document.getElementById('contentArea').classList.remove('nav-transition'), 300);
  await loadPath(p);
}

function updateCategoryHighlight(path) {
  document.querySelectorAll('.category-item').forEach(el => {
    el.classList.toggle('active', el.dataset.path === path);
  });
}

function navigateUp() {
  if (!currentData || currentData.isRoot) return;
  navigateTo(currentData.parentPath);
}

async function loadPath(dirPath) {
  try {
    const res = await fetch(`/api/list?path=${encodeURIComponent(dirPath)}&hidden=${showHidden ? '1' : '0'}`);
    currentData = await res.json();
    if (currentData.error) { showToast('⚠️', currentData.error); return; }

    if (currentData.diskStats) {
      diskInfo = { ...diskInfo, disk: currentData.diskStats };
      updateDiskCard(diskInfo);
    }

    if (currentData.measuredSize > 0) {
      currentData.totalSize = currentData.measuredSize;
    }

    updateNavHistory(dirPath, currentData.name);
    updateBreadcrumb(dirPath);
    renderCurrentView();

    if (!currentData.isRoot) {
      fetch(`/api/size?path=${encodeURIComponent(dirPath)}`).then(r => r.json()).then(sizeData => {
        if (currentData?.path === dirPath) {
          currentData.measuredSize = sizeData.size || 0;
          currentData.totalSize = sizeData.size || 0;
          currentData.sizeSource = sizeData.source || 'du';
          if (navHistory.length) {
            navHistory[navHistory.length - 1].size = currentData.measuredSize;
          }
          renderCurrentView();
        }
      }).catch(() => {});
    } else if (navHistory.length) {
      navHistory[navHistory.length - 1].size = getFolderDisplaySize(currentData, currentData.items);
    }

    const dirs = currentData.items.filter(i => i.isDirectory && !i.overlaps);
    scanTotal = dirs.length;
    scanDone = 0;
    isScanning = dirs.length > 0;
    updateScanProgress();

    sizeFetchQueue = dirs.map(i => i.path);
    processSizeQueue();
  } catch (err) {
    showToast('❌', 'Failed to load: ' + err.message);
  }
}

function updateNavHistory(dirPath, name) {
  const existing = navHistory.findIndex(h => h.path === dirPath);
  if (existing >= 0) navHistory = navHistory.slice(0, existing + 1);
  else navHistory.push({ path: dirPath, name: name || pathBasename(dirPath), size: 0 });
  if (navHistory.length > 5) navHistory = navHistory.slice(-5);
}

function pathBasename(p) {
  const parts = p.split('/').filter(Boolean);
  return parts.length ? parts[parts.length - 1] : '/';
}

function getScannableItems(items) {
  return (items || []).filter(i => !i.overlaps);
}

function getChildrenSizeSum(items) {
  return getScannableItems(items).reduce((s, i) => s + (i.size || 0), 0);
}

/** Authoritative folder total from df (root) or du (folders). */
function getFolderDisplaySize(data, items) {
  if (data?.diskStats?.used) return data.diskStats.used;
  if (data?.isRoot && diskInfo?.disk?.used) return diskInfo.disk.used;
  if (data?.measuredSize > 0) return data.measuredSize;
  return getChildrenSizeSum(items) || 0;
}

/** Denominator for chart segments — uses du total when children fit inside it. */
function getProportionBase(data, items) {
  const scannable = getScannableItems(items);
  const childrenSum = scannable.reduce((s, i) => s + (i.size || 0), 0);
  const measured = getFolderDisplaySize(data, items);
  if (measured > 0 && childrenSum > 0 && childrenSum <= measured * 1.05) {
    return measured;
  }
  return childrenSum > 0 ? childrenSum : 1;
}

function sizesOverlapAtRoot(data, items) {
  if (!data?.isRoot) {
    const measured = data?.measuredSize || 0;
    const childrenSum = getChildrenSizeSum(items);
    return measured > 0 && childrenSum > measured * 1.05;
  }
  const childrenSum = getChildrenSizeSum(items);
  const display = getFolderDisplaySize(data, items);
  return childrenSum > display * 1.05 && display > 0;
}

function updateScanProgress() {
  const bar = document.getElementById('scanProgress');
  const fill = document.getElementById('scanProgressBar');
  if (!isScanning || scanTotal === 0) { bar.style.display = 'none'; return; }
  bar.style.display = 'block';
  fill.style.width = (scanDone / scanTotal * 100) + '%';
  if (scanDone >= scanTotal) setTimeout(() => { bar.style.display = 'none'; isScanning = false; }, 400);
}

async function processSizeQueue() {
  while (sizeFetchQueue.length > 0 && activeSizeWorkers < MAX_CONCURRENT_SIZES) {
    activeSizeWorkers++;
    const p = sizeFetchQueue.shift();
    fetch(`/api/size?path=${encodeURIComponent(p)}`).then(r => r.json()).then(data => {
      if (currentData?.items) {
        const item = currentData.items.find(i => i.path === data.path);
        if (item) {
          item.size = data.size;
          if (data.itemCount) item.itemCount = data.itemCount;
          if (!currentData.measuredSize) {
            currentData.totalSize = getChildrenSizeSum(currentData.items);
          }
          updateViewsAfterSizeChange(item);
        }
      }
      scanDone++;
      updateScanProgress();
    }).catch(() => { scanDone++; updateScanProgress(); })
      .finally(() => { activeSizeWorkers--; processSizeQueue(); });
  }
}

function toggleHidden() {
  showHidden = document.getElementById('showHiddenToggle').checked;
  loadPath(currentPath);
}

function filterCurrentView() {
  filterQuery = document.getElementById('quickSearch').value.toLowerCase().trim();
  renderCurrentView();
}

function getFilteredItems() {
  if (!currentData?.items) return [];
  if (!filterQuery) return currentData.items;
  return currentData.items.filter(i => i.name.toLowerCase().includes(filterQuery));
}

function scanCurrentPath() {
  document.getElementById('contentArea').classList.add('scan-pulse');
  setTimeout(() => document.getElementById('contentArea').classList.remove('scan-pulse'), 400);
  navigateTo(currentPath);
}

async function revealInFinder() {
  try { await fetch('/api/reveal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: currentPath }) }); } catch (_) {}
}

async function revealSelected() {
  if (!selectedItem) return;
  try { await fetch('/api/reveal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: selectedItem.path }) }); } catch (_) {}
}

// ── Breadcrumb ──
function updateBreadcrumb(dirPath) {
  const bc = document.getElementById('breadcrumb');
  bc.innerHTML = '';
  const parts = dirPath.split('/').filter(Boolean);
  let accumulated = '';

  const rootBtn = document.createElement('button');
  rootBtn.className = 'breadcrumb-item' + (dirPath === '/' ? ' current' : '');
  rootBtn.innerHTML = dirPath === '/' ? '<span class="bc-icon">💽</span> Root' : '<span class="bc-icon">🏠</span> Home';
  rootBtn.onclick = () => navigateTo(dirPath === '/' ? '/' : homeDir);
  bc.appendChild(rootBtn);

  parts.forEach((part, i) => {
    accumulated += '/' + part;
    const pathCopy = accumulated;
    const isLast = i === parts.length - 1;
    const sep = document.createElement('span');
    sep.className = 'breadcrumb-sep';
    sep.textContent = '›';
    bc.appendChild(sep);
    const btn = document.createElement('button');
    btn.className = 'breadcrumb-item' + (isLast ? ' current' : '');
    btn.textContent = part;
    btn.onclick = () => navigateTo(pathCopy);
    bc.appendChild(btn);
  });
  bc.scrollLeft = bc.scrollWidth;
}

// ── Views ──
function setView(view) {
  currentView = view;
  document.querySelectorAll('.toggle-btn').forEach(b => b.classList.remove('active'));
  const btnId = 'btn' + view.charAt(0).toUpperCase() + view.slice(1);
  const btn = document.getElementById(btnId);
  if (btn) btn.classList.add('active');
  document.querySelectorAll('.view-panel').forEach(p => p.classList.remove('active'));
  document.getElementById(view + 'View').classList.add('active');
  renderCurrentView();
}

function renderCurrentView() {
  if (!currentData) return;
  if (currentView === 'sunburst') renderSunburst(currentData);
  if (currentView === 'treemap') renderTreemap(currentData);
  if (currentView === 'list') renderListView(currentData);
  if (currentView === 'grid') renderGridView(currentData);
}

function updateViewsAfterSizeChange(changedItem) {
  if (currentView === 'list') {
    const row = document.querySelector(`.list-item[data-path="${CSS.escape(changedItem.path)}"]`);
    if (row) {
      const maxSize = Math.max(...currentData.items.map(i => i.size), 1);
      row.querySelector('.list-item-size').innerHTML = formatSize(changedItem.size);
      const bar = row.querySelector('.list-item-size-bar-fill');
      if (bar) { bar.style.width = (changedItem.size / maxSize * 100).toFixed(1) + '%'; bar.style.background = getSizeColor(changedItem.size, maxSize); }
    } else {
      renderListView(currentData);
    }
  } else if (currentView === 'grid') {
    const tile = document.querySelector(`.grid-item[data-path="${CSS.escape(changedItem.path)}"]`);
    if (tile) tile.querySelector('.grid-item-size').textContent = formatSize(changedItem.size);
    else renderGridView(currentData);
  } else {
    renderCurrentView();
  }
  if (selectedItem?.path === changedItem.path) updateInfoPanel(changedItem);
}

// ══════════════════════════════════════════════
//  MULTI-RING SUNBURST
// ══════════════════════════════════════════════

function renderSunburst(data) {
  const canvas = document.getElementById('sunburstCanvas');
  const ctx = canvas.getContext('2d');
  const containerEl = document.querySelector('.sunburst-container');

  const availH = containerEl.clientHeight - 40;
  const availW = containerEl.clientWidth - 320;
  canvasSize = Math.min(Math.max(Math.min(availH, availW), 300), 620);

  const dpr = window.devicePixelRatio || 1;
  canvas.width = canvasSize * dpr;
  canvas.height = canvasSize * dpr;
  canvas.style.width = canvasSize + 'px';
  canvas.style.height = canvasSize + 'px';
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const cx = canvasSize / 2;
  const cy = canvasSize / 2;
  const maxR = canvasSize / 2 - 10;
  const centerR = maxR * 0.18;

  ctx.clearRect(0, 0, canvasSize, canvasSize);
  sunburstSegments = [];

  const items = [...getScannableItems(getFilteredItems())].sort((a, b) => b.size - a.size);
  const proportionBase = getProportionBase(data, items);
  const displaySize = getFolderDisplaySize(data, items);
  const overlap = sizesOverlapAtRoot(data, items);

  const historyCount = Math.min(navHistory.length - 1, 2);
  const ringCount = 1 + historyCount;
  const ringWidth = (maxR - centerR) / ringCount;

  // Draw history rings (outer = older)
  for (let h = 0; h < historyCount; h++) {
    const histIdx = navHistory.length - 2 - h;
    if (histIdx < 0) continue;
    const hist = navHistory[histIdx];
    const r1 = centerR + ringWidth * (h + 1);
    const r2 = r1 + ringWidth - 2;
    const color = COLORS[histIdx % COLORS.length];

    ctx.beginPath();
    ctx.arc(cx, cy, r2, 0, Math.PI * 2);
    ctx.arc(cx, cy, r1, Math.PI * 2, 0, true);
    ctx.closePath();
    const g = ctx.createRadialGradient(cx, cy, r1, cx, cy, r2);
    g.addColorStop(0, color + '44');
    g.addColorStop(1, color + '88');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.2)';
    ctx.lineWidth = 0.5;
    ctx.stroke();

    sunburstSegments.push({
      path: hist.path, name: hist.name, size: hist.size, isDirectory: true,
      r1, r2, a1: 0, a2: Math.PI * 2, color, isHistory: true
    });
  }

  // Current children ring
  const innerR = centerR + ringWidth * historyCount;
  const outerR = maxR;

  if (items.length > 0) {
    let angle = -Math.PI / 2;
    items.forEach((child, i) => {
      const fraction = Math.max(child.size / proportionBase, items.length > 20 ? 0.005 : 0.01);
      const sweep = Math.PI * 2 * fraction;
      const gap = Math.min(0.006, sweep * 0.04);
      const a1 = angle + gap;
      const a2 = angle + sweep - gap;
      if (a2 > a1) {
        const color = COLORS[i % COLORS.length];
        ctx.beginPath();
        ctx.arc(cx, cy, outerR, a1, a2);
        ctx.arc(cx, cy, innerR, a2, a1, true);
        ctx.closePath();
        const midA = (a1 + a2) / 2;
        const g = ctx.createLinearGradient(
          cx + Math.cos(midA) * innerR, cy + Math.sin(midA) * innerR,
          cx + Math.cos(midA) * outerR, cy + Math.sin(midA) * outerR
        );
        g.addColorStop(0, color);
        g.addColorStop(1, lightenColor(color, 25));
        ctx.fillStyle = g;
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.25)';
        ctx.lineWidth = 0.5;
        ctx.stroke();
        sunburstSegments.push({ path: child.path, name: child.name, size: child.size, isDirectory: child.isDirectory, r1: innerR, r2: outerR, a1, a2, color });
      }
      angle += sweep;
    });
  } else {
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.arc(cx, cy, innerR, Math.PI * 2, 0, true);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    ctx.fill();
  }

  // Center
  const cg = ctx.createRadialGradient(cx, cy, 0, cx, cy, centerR);
  cg.addColorStop(0, 'rgba(22,22,26,0.98)');
  cg.addColorStop(1, 'rgba(9,9,11,0.98)');
  ctx.beginPath();
  ctx.arc(cx, cy, centerR - 2, 0, Math.PI * 2);
  ctx.fillStyle = cg;
  ctx.fill();
  ctx.strokeStyle = 'rgba(236,72,153,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  document.getElementById('centerSize').textContent = formatSize(displaySize);
  document.getElementById('centerName').textContent = data.name || pathBasename(currentPath);
  document.getElementById('centerHint').textContent = isScanning
    ? 'Scanning sizes…'
    : overlap
      ? (data.isRoot ? 'Top-level folders may overlap on macOS' : 'Child sizes exceed folder total — showing relative share')
      : 'Click center to go up';

  buildLegend(items, proportionBase, data);
  setupCanvasEvents(canvas, cx, cy, displaySize, centerR);
}

function lightenColor(hex, amount) {
  let r, g, b;
  if (hex.startsWith('#')) {
    const n = parseInt(hex.slice(1), 16);
    r = (n >> 16) & 255; g = (n >> 8) & 255; b = n & 255;
  } else return hex;
  return `rgb(${Math.min(255, r + amount)},${Math.min(255, g + amount)},${Math.min(255, b + amount)})`;
}

function setupCanvasEvents(canvas, cx, cy, rootSize, centerR) {
  canvas.onmousemove = (e) => {
    const rect = canvas.getBoundingClientRect();
    const scale = canvasSize / rect.width;
    const x = (e.clientX - rect.left) * scale;
    const y = (e.clientY - rect.top) * scale;
    const seg = findSegment(x, y, cx, cy);

    if (seg !== hoveredSegment) {
      hoveredSegment = seg;
      if (seg) {
        canvas.style.cursor = 'pointer';
        document.getElementById('centerSize').textContent = formatSize(seg.size);
        document.getElementById('centerName').textContent = seg.name;
        document.getElementById('centerHint').textContent = seg.isHistory ? 'Click to go back' : seg.isDirectory ? 'Click to open' : 'File — click to select';
        highlightLegend(seg.name);
      } else {
        canvas.style.cursor = 'default';
        document.getElementById('centerSize').textContent = formatSize(rootSize || 0);
        document.getElementById('centerName').textContent = currentData.name || '/';
        document.getElementById('centerHint').textContent = isScanning ? 'Scanning…' : 'Hover to explore';
        highlightLegend(null);
      }
    }
  };

  canvas.onclick = (e) => {
    const rect = canvas.getBoundingClientRect();
    const scale = canvasSize / rect.width;
    const x = (e.clientX - rect.left) * scale;
    const y = (e.clientY - rect.top) * scale;
    const dx = x - cx, dy = y - cy;
    const dist = Math.sqrt(dx * dx + dy * dy);

    if (dist < centerR) { navigateUp(); return; }

    const seg = findSegment(x, y, cx, cy);
    if (!seg) return;
    if (seg.isHistory) navigateTo(seg.path);
    else if (seg.isDirectory) navigateTo(seg.path);
    else selectItemByPath(seg.path, seg.name, seg.size, false);
  };

  canvas.onmouseleave = () => {
    hoveredSegment = null;
    canvas.style.cursor = 'default';
    document.getElementById('centerSize').textContent = formatSize(rootSize || 0);
    document.getElementById('centerName').textContent = currentData.name || '/';
    highlightLegend(null);
  };
}

function findSegment(x, y, cx, cy) {
  const dx = x - cx, dy = y - cy;
  const dist = Math.sqrt(dx * dx + dy * dy);
  let angle = Math.atan2(dy, dx);
  if (angle < 0) angle += Math.PI * 2;

  for (const s of sunburstSegments) {
    let a1 = s.a1, a2 = s.a2;
    if (a1 < 0) a1 += Math.PI * 2;
    if (a2 < 0) a2 += Math.PI * 2;
    const inRing = dist >= s.r1 && dist <= s.r2;
    let inAngle;
    if (a1 <= a2) inAngle = angle >= a1 && angle <= a2;
    else inAngle = angle >= a1 || angle <= a2;
    if (inRing && inAngle) return s;
  }
  return null;
}

function buildLegend(items, proportionBase, data) {
  const legend = document.getElementById('sunburstLegend');
  legend.innerHTML = '';
  if (!items?.length) return;

  const scannable = getScannableItems(items);

  scannable.slice(0, 20).forEach((child, i) => {
    const pct = proportionBase ? ((child.size / proportionBase) * 100).toFixed(1) : '0';
    const color = COLORS[i % COLORS.length];
    const item = document.createElement('div');
    item.className = 'legend-item';
    item.dataset.name = child.name;
    item.innerHTML = `
      <div class="legend-color" style="background:${color}"></div>
      <div class="legend-info"><span class="legend-name">${esc(child.name)}</span><span class="legend-size">${child.isDirectory && !child.size ? 'Scanning…' : formatSize(child.size)}</span></div>
      <span class="legend-percent">${pct}%</span>`;
    item.addEventListener('click', () => child.isDirectory ? navigateTo(child.path) : selectItemByPath(child.path, child.name, child.size, false));
    item.addEventListener('mouseenter', () => {
      document.getElementById('centerSize').textContent = formatSize(child.size);
      document.getElementById('centerName').textContent = child.name;
    });
    legend.appendChild(item);
  });
}

function highlightLegend(name) {
  document.querySelectorAll('.legend-item').forEach(el => {
    el.style.background = name && el.dataset.name === name ? 'var(--bg-hover)' : '';
  });
}

// ══════════════════════════════════════════════
//  TREEMAP
// ══════════════════════════════════════════════

function renderTreemap(data) {
  const canvas = document.getElementById('treemapCanvas');
  const panel = document.getElementById('treemapView');
  const w = panel.clientWidth - 40;
  const h = panel.clientHeight - 40;
  const dpr = window.devicePixelRatio || 1;

  canvas.width = w * dpr;
  canvas.height = h * dpr;
  canvas.style.width = w + 'px';
  canvas.style.height = h + 'px';

  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);

  treemapRects = [];
  const items = [...getScannableItems(getFilteredItems())].sort((a, b) => b.size - a.size);
  const total = getProportionBase(data, items);

  if (!items.length) {
    ctx.fillStyle = 'var(--text-tertiary)';
    ctx.font = "14px 'Plus Jakarta Sans', sans-serif";
    ctx.textAlign = 'center';
    ctx.fillText('Empty folder', w / 2, h / 2);
    return;
  }

  layoutTreemap(items, 20, 20, w - 40, h - 40);
  treemapRects.forEach((r, i) => {
    if (!r || r.w < 2 || r.h < 2) return;
    const item = r.item;
    const color = COLORS[i % COLORS.length];
    ctx.fillStyle = color;
    ctx.fillRect(r.x, r.y, r.w - 1, r.h - 1);
    ctx.strokeStyle = 'rgba(0,0,0,0.3)';
    ctx.lineWidth = 1;
    ctx.strokeRect(r.x, r.y, r.w - 1, r.h - 1);
    if (r.w > 50 && r.h > 30 && item) {
      ctx.fillStyle = '#fff';
      ctx.font = `600 ${Math.min(12, r.h / 4)}px 'Plus Jakarta Sans', sans-serif`;
      ctx.textAlign = 'left';
      const label = item.name.length > 18 ? item.name.slice(0, 16) + '…' : item.name;
      ctx.fillText(label, r.x + 6, r.y + 16);
      ctx.font = `400 ${Math.min(10, r.h / 5)}px 'Plus Jakarta Sans', sans-serif`;
      ctx.fillStyle = 'rgba(255,255,255,0.8)';
      ctx.fillText(formatSize(item.size), r.x + 6, r.y + 30);
    }
  });

  canvas.onclick = (e) => {
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const hit = treemapRects.find(r => r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
    if (!hit?.item) return;
    if (hit.item.isDirectory) navigateTo(hit.item.path);
    else selectItemByPath(hit.item.path, hit.item.name, hit.item.size, false, hit.item);
  };
  canvas.onmousemove = (e) => {
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const hit = treemapRects.find(r => r && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h);
    canvas.style.cursor = hit ? 'pointer' : 'default';
  };
}

function layoutTreemap(items, x, y, w, h) {
  if (!items.length) return;
  if (items.length === 1) {
    treemapRects.push({ x, y, w, h, item: items[0] });
    return;
  }

  const mid = Math.ceil(items.length / 2);
  const left = items.slice(0, mid);
  const right = items.slice(mid);
  const leftSize = left.reduce((s, i) => s + Math.max(i.size, 1), 0);
  const rightSize = right.reduce((s, i) => s + Math.max(i.size, 1), 0);
  const ratio = leftSize / (leftSize + rightSize);

  if (w >= h) {
    const lw = w * ratio;
    layoutTreemap(left, x, y, lw, h);
    layoutTreemap(right, x + lw, y, w - lw, h);
  } else {
    const lh = h * ratio;
    layoutTreemap(left, x, y, w, lh);
    layoutTreemap(right, x, y + lh, w, h - lh);
  }
}

// ══════════════════════════════════════════════
//  LIST & GRID
// ══════════════════════════════════════════════

function renderListView(data) {
  const body = document.getElementById('listBody');
  const items = getFilteredItems();

  if (!items.length) {
    body.innerHTML = `<div class="empty-state"><div class="empty-state-icon">📂</div><h3 class="empty-state-title">${filterQuery ? 'No matches' : 'Empty Folder'}</h3><p class="empty-state-desc">${filterQuery ? 'Try a different filter.' : 'No files or folders here.'}</p></div>`;
    return;
  }

  body.innerHTML = '';
  const sorted = sortItems(items);
  const maxSize = Math.max(...sorted.map(i => i.size), 1);

  sorted.forEach(item => {
    const row = document.createElement('div');
    row.className = 'list-item' + (selectedItem?.path === item.path ? ' selected' : '');
    row.dataset.path = item.path;
    const icon = getFileIcon(item);
    const scanning = item.isDirectory && !item.size;
    row.innerHTML = `
      <span class="list-item-icon">${icon}</span>
      <span class="list-item-name ${item.isHidden ? 'is-hidden' : ''}">${esc(item.name)}</span>
      <span class="list-item-size">${scanning ? '<span class="scanning-tag">SCANNING</span>' : formatSize(item.size)}</span>
      <div class="list-item-size-bar"><div class="list-item-size-bar-fill" style="width:${(item.size / maxSize * 100).toFixed(1)}%;background:${getSizeColor(item.size, maxSize)}"></div></div>
      <span class="list-item-type"><span class="type-badge">${item.isDirectory ? 'DIR' : (item.extension || 'FILE').replace('.', '').toUpperCase().slice(0, 5)}</span></span>
      <span class="list-item-modified">${formatDate(item.modified)}</span>
      <span class="list-item-actions">
        ${item.isDirectory ? `<button class="action-btn" onclick="event.stopPropagation();navigateTo('${escPath(item.path)}')" title="Open">📂</button>` : ''}
        <button class="action-btn delete" onclick="event.stopPropagation();confirmDelete('${escPath(item.path)}','${esc(item.name)}',${item.size},${item.isDirectory})" title="Delete">🗑️</button>
      </span>`;
    row.addEventListener('click', () => {
      document.querySelectorAll('.list-item.selected').forEach(el => el.classList.remove('selected'));
      row.classList.add('selected');
      selectItemByPath(item.path, item.name, item.size, item.isDirectory, item);
    });
    row.addEventListener('dblclick', () => { if (item.isDirectory) navigateTo(item.path); });
    row.addEventListener('contextmenu', e => showContextMenu(e, item));
    body.appendChild(row);
  });
}

function renderGridView(data) {
  const body = document.getElementById('gridBody');
  const items = getFilteredItems();
  body.innerHTML = '';

  if (!items.length) {
    body.innerHTML = `<div class="empty-state grid-empty"><div class="empty-state-icon">📂</div><h3 class="empty-state-title">${filterQuery ? 'No matches' : 'Empty Folder'}</h3><p class="empty-state-desc">${filterQuery ? 'Try a different filter.' : 'No files or folders here.'}</p></div>`;
    return;
  }

  sortItems(items).forEach(item => {
    const tile = document.createElement('div');
    tile.className = 'grid-item' + (selectedItem?.path === item.path ? ' selected' : '');
    tile.dataset.path = item.path;
    tile.innerHTML = `
      <span class="grid-item-icon">${getFileIcon(item)}</span>
      <span class="grid-item-name" title="${esc(item.name)}">${esc(item.name)}</span>
      <span class="grid-item-size">${item.isDirectory && !item.size ? 'Scanning…' : formatSize(item.size)}</span>
      <button class="grid-item-delete" onclick="event.stopPropagation();confirmDelete('${escPath(item.path)}','${esc(item.name)}',${item.size},${item.isDirectory})" title="Delete">✕</button>`;
    tile.addEventListener('click', () => {
      document.querySelectorAll('.grid-item.selected').forEach(el => el.classList.remove('selected'));
      tile.classList.add('selected');
      selectItemByPath(item.path, item.name, item.size, item.isDirectory, item);
    });
    tile.addEventListener('dblclick', () => { if (item.isDirectory) navigateTo(item.path); });
    tile.addEventListener('contextmenu', e => showContextMenu(e, item));
    body.appendChild(tile);
  });
}

function sortBy(field) {
  if (sortField === field) sortAsc = !sortAsc;
  else { sortField = field; sortAsc = field === 'name'; }
  renderCurrentView();
}

function sortItems(items) {
  return [...items].sort((a, b) => {
    let c = 0;
    if (sortField === 'name') c = a.name.localeCompare(b.name);
    else if (sortField === 'modified') c = new Date(b.modified || 0) - new Date(a.modified || 0);
    else c = b.size - a.size;
    return sortAsc ? -c : c;
  });
}

// ── Selection ──
function selectItemByPath(filePath, name, size, isDir, itemData) {
  selectedItem = { path: filePath, name, size, isDirectory: isDir, ...(itemData || {}) };
  updateInfoPanel(selectedItem);
}

function updateInfoPanel(item) {
  const el = id => document.getElementById(id);
  if (!item) {
    el('infoPanelIcon').textContent = '📁';
    el('infoPanelName').textContent = 'No item selected';
    el('infoPanelPath').textContent = 'Select an item to see details';
    el('infoPanelSize').textContent = '—';
    el('infoPanelItems').textContent = '—';
    el('infoPanelModified').textContent = '—';
    el('infoPanelActions').style.display = 'none';
    return;
  }
  el('infoPanelIcon').textContent = getFileIcon(item);
  el('infoPanelName').textContent = item.name;
  el('infoPanelPath').textContent = item.path;
  el('infoPanelSize').textContent = item.isDirectory && !item.size ? 'Scanning…' : formatSize(item.size);
  el('infoPanelItems').textContent = item.isDirectory ? (item.itemCount ?? '—') : '—';
  el('infoPanelModified').textContent = item.modified ? formatDate(item.modified) : '—';
  el('infoPanelActions').style.display = 'flex';
  document.getElementById('infoBtnOpen').textContent = item.isDirectory ? '📂 Open' : '📄 Open';
}

function openSelectedItem() {
  if (!selectedItem) return;
  if (selectedItem.isDirectory) navigateTo(selectedItem.path);
  else fetch('/api/open', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: selectedItem.path }) });
}

function deleteSelectedItem() {
  if (selectedItem) confirmDelete(selectedItem.path, selectedItem.name, selectedItem.size, selectedItem.isDirectory);
}

// ── Delete ──
let pendingDeletePath = '';

function confirmDelete(filePath, name, size, isDir) {
  pendingDeletePath = filePath;
  document.getElementById('deleteModalTitle').textContent = isDir ? 'Delete Folder?' : 'Delete File?';
  document.getElementById('deleteModalDesc').textContent = `"${name}" (${formatSize(size)}) will be ${isDir ? 'recursively ' : ''}removed.`;
  document.getElementById('deleteModalPath').textContent = filePath;
  document.getElementById('deleteModal').style.display = 'flex';
}

function setupDeleteModal() {
  document.getElementById('deleteCancelBtn').onclick = closeModal;
  document.getElementById('deleteTrashBtn').onclick = async () => { const p = pendingDeletePath; closeModal(); await doTrash(p); };
  document.getElementById('deletePermBtn').onclick = async () => {
    if (!confirm('Permanently delete this item? This cannot be undone.')) return;
    closeModal();
    await doDelete(pendingDeletePath);
  };
  document.getElementById('deleteModal').onclick = e => { if (e.target.id === 'deleteModal') closeModal(); };
}

function closeModal() { document.getElementById('deleteModal').style.display = 'none'; pendingDeletePath = ''; }

async function doTrash(filePath) {
  try {
    const res = await fetch('/api/trash', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: filePath }) });
    const r = await res.json();
    if (r.success) {
      totalFreedSpace += r.freedSpace || 0;
      localStorage.setItem('freedSpace', totalFreedSpace);
      updateFreedSpace();
      showToast('✅', `Moved to Trash: ${pathBasename(filePath)}`);
      selectedItem = null; updateInfoPanel(null);
      await loadPath(currentPath); loadCategories();
    } else showToast('❌', r.error || 'Failed');
  } catch (err) { showToast('❌', err.message); }
}

async function doDelete(filePath) {
  try {
    const res = await fetch('/api/delete', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: filePath }) });
    const r = await res.json();
    if (r.success) {
      totalFreedSpace += r.freedSpace || 0;
      localStorage.setItem('freedSpace', totalFreedSpace);
      updateFreedSpace();
      showToast('✅', `Deleted: ${pathBasename(filePath)}`);
      selectedItem = null; updateInfoPanel(null);
      await loadPath(currentPath); loadCategories();
    } else showToast('❌', r.error || 'Failed');
  } catch (err) { showToast('❌', err.message); }
}

function updateFreedSpace() { document.getElementById('freedSpace').textContent = formatSize(totalFreedSpace); }

// ── Storage Map ──
function openStorageMap() {
  document.getElementById('storageMapModal').style.display = 'flex';
  document.getElementById('storageMapList').innerHTML = '<div class="loading-spinner smart-spinner"><div class="spinner-ring"></div><div class="spinner-ring"></div><div class="spinner-ring"></div></div>';
  document.getElementById('storageMapChart').innerHTML = '';
  runStorageMap();
}

function closeStorageMap() { document.getElementById('storageMapModal').style.display = 'none'; }

async function runStorageMap() {
  try {
    const data = await (await fetch('/api/storage-map')).json();
    const zones = data.zones.filter(z => z.exists);
    const diskUsed = data.diskStats?.used || diskInfo?.disk?.used || 1;
    const primaryZones = zones.filter(z => !z.subset);
    const quickAccess = zones.filter(z => z.subset);

    renderStorageMapUI(primaryZones, quickAccess, diskUsed, data.systemDataNote);

    await Promise.all(zones.map(async (zone) => {
      if (zone.computed || zone.size > 0) return;
      try {
        const sizeData = await (await fetch(`/api/size?path=${encodeURIComponent(zone.path)}`)).json();
        zone.size = sizeData.size || 0;
        const el = document.getElementById(`smap-size-${zone.id}`);
        if (el) el.textContent = formatSize(zone.size);
        const bar = document.getElementById(`smap-bar-${zone.id}`);
        if (bar && !zone.subset) {
          const pct = Math.min((zone.size / diskUsed) * 100, 100);
          bar.style.width = pct.toFixed(1) + '%';
        }
      } catch (_) {}
    }));

    primaryZones.sort((a, b) => b.size - a.size);
    quickAccess.sort((a, b) => b.size - a.size);
    renderStorageMapUI(primaryZones, quickAccess, diskUsed, data.systemDataNote);
  } catch (e) {
    document.getElementById('storageMapList').innerHTML = '<p class="modal-message error">Failed to load storage map</p>';
  }
}

function renderStorageMapUI(primaryZones, quickAccess, diskUsed, systemDataNote) {
  const chart = document.getElementById('storageMapChart');
  const withSize = primaryZones.filter(z => z.size > 0);
  chart.innerHTML = withSize.slice(0, 8).map(z => {
    const pct = diskUsed ? Math.min((z.size / diskUsed * 100), 100).toFixed(1) : 0;
    return `<div class="storage-bar-row" onclick="closeStorageMap();navigateTo('${escPath(z.path)}')">
      <span class="storage-bar-icon">${z.icon}</span>
      <div class="storage-bar-info"><span class="storage-bar-name">${esc(z.name)}</span><div class="storage-bar-track"><div class="storage-bar-fill" id="smap-bar-${z.id}" style="width:${pct}%;background:${z.color}"></div></div></div>
      <span class="storage-bar-size" id="smap-size-${z.id}">${z.size ? formatSize(z.size) : 'Scanning…'}</span>
    </div>`;
  }).join('');

  const list = document.getElementById('storageMapList');
  const renderZone = (z) => `
    <div class="smart-item storage-map-item" onclick="closeStorageMap();navigateTo('${escPath(z.path)}')">
      <span class="storage-map-list-icon">${z.icon}</span>
      <div class="smart-item-info"><span class="smart-item-name">${esc(z.name)}${z.subset ? ' <span class="smart-tag-muted">(quick access)</span>' : ''}${z.computed ? ' <span class="smart-tag-muted">(est.)</span>' : ''}</span><span class="smart-item-desc">${esc(z.description || z.path)}</span></div>
      <div class="smart-item-size" id="smap-size-${z.id}">${z.size ? formatSize(z.size) : 'Scanning…'}</div>
    </div>`;

  list.innerHTML = [
    primaryZones.length ? '<div class="category-group-label">Disk zones</div>' : '',
    ...primaryZones.map(renderZone),
    quickAccess.length ? '<div class="category-group-label storage-map-section-label">Quick access (inside zones above)</div>' : '',
    ...quickAccess.map(renderZone),
    systemDataNote ? `<p class="storage-map-note">${esc(systemDataNote)}</p>` : ''
  ].join('');
}

// ── Smart Cleanup ──
let smartLocations = [];

function openSmartCleanup() {
  document.getElementById('smartModal').style.display = 'flex';
  document.getElementById('smartList').innerHTML = '<div class="loading-spinner smart-spinner"><div class="spinner-ring"></div><div class="spinner-ring"></div><div class="spinner-ring"></div></div><p class="modal-loading-text">Scanning caches…</p>';
  document.getElementById('smartSummary').style.display = 'none';
  document.getElementById('smartCleanBtn').disabled = true;
  runSmartScan();
}

function closeSmartCleanup() { document.getElementById('smartModal').style.display = 'none'; }

async function runSmartScan() {
  try {
    smartLocations = await (await fetch('/api/smart-scan')).json();
    renderSmartList();
  } catch (_) {
    document.getElementById('smartList').innerHTML = '<p class="modal-message error">Failed to scan</p>';
  }
}

function renderSmartList() {
  const list = document.getElementById('smartList');
  list.innerHTML = '';
  let hasItems = false;

  smartLocations.filter(l => l.size > 0).forEach(loc => {
    hasItems = true;
    const id = `chk_${loc.id}`;
    const item = document.createElement('div');
    item.className = 'smart-item';
    item.innerHTML = `
      <input type="checkbox" id="${id}" value="${loc.id}" class="smart-item-checkbox" checked onchange="updateSmartTotal()">
      <label for="${id}" class="smart-item-info"><span class="smart-item-name">${esc(loc.name)}</span><span class="smart-item-desc">${esc(loc.desc)}</span></label>
      <div class="smart-item-size">${formatSize(loc.size)}</div>`;
    list.appendChild(item);
  });

  if (!hasItems) {
    list.innerHTML = '<p class="modal-message empty">No junk found! Your Mac is clean. ✨</p>';
    document.getElementById('smartSummary').style.display = 'none';
  } else {
    document.getElementById('smartSummary').style.display = 'flex';
    document.getElementById('smartCleanBtn').disabled = false;
    updateSmartTotal();
  }
}

function updateSmartTotal() {
  const checked = document.querySelectorAll('.smart-item-checkbox:checked');
  let total = 0;
  checked.forEach(chk => { const loc = smartLocations.find(l => l.id === chk.value); if (loc) total += loc.size; });
  document.getElementById('smartTotalSize').textContent = formatSize(total);
  document.getElementById('smartCleanBtn').disabled = checked.length === 0;
}

async function executeSmartClean() {
  const ids = Array.from(document.querySelectorAll('.smart-item-checkbox:checked')).map(c => c.value);
  if (!ids.length) return;
  const btn = document.getElementById('smartCleanBtn');
  btn.disabled = true; btn.textContent = 'Cleaning…';
  try {
    const data = await (await fetch('/api/smart-clean', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ids }) })).json();
    if (data.success) {
      showToast('✨', 'Smart Cleanup complete!');
      data.errors?.forEach(e => showToast('⚠️', e));
      totalFreedSpace += data.freedSpace || 0;
      localStorage.setItem('freedSpace', totalFreedSpace);
      updateFreedSpace();
      closeSmartCleanup();
      await loadPath(currentPath); loadCategories();
    }
  } catch (err) { showToast('❌', err.message); }
  btn.disabled = false; btn.textContent = 'Clean Selected';
}

// ── Duplicates ──
let duplicateGroups = [];

function openDuplicatesModal() {
  document.getElementById('duplicatesModal').style.display = 'flex';
  document.getElementById('duplicatesDesc').textContent = `Scanning ${currentPath} for duplicates (>5MB)…`;
  document.getElementById('duplicatesList').innerHTML = '<div class="loading-spinner smart-spinner"><div class="spinner-ring"></div><div class="spinner-ring"></div><div class="spinner-ring"></div></div>';
  runDuplicatesScan(currentPath);
}

function closeDuplicatesModal() { document.getElementById('duplicatesModal').style.display = 'none'; }

async function runDuplicatesScan(path) {
  try {
    const data = await (await fetch(`/api/duplicates?path=${encodeURIComponent(path)}`)).json();
    duplicateGroups = data.groups;
    renderDuplicatesList();
  } catch (e) {
    document.getElementById('duplicatesList').innerHTML = `<p class="modal-message error">Failed: ${esc(e.message)}</p>`;
  }
}

function renderDuplicatesList() {
  const list = document.getElementById('duplicatesList');
  list.innerHTML = '';
  if (!duplicateGroups?.length) {
    list.innerHTML = '<p class="modal-message empty">No large duplicates found! ✨</p>';
    document.getElementById('duplicatesDesc').textContent = 'Scan complete.';
    return;
  }
  document.getElementById('duplicatesDesc').textContent = `Found ${duplicateGroups.length} duplicate groups.`;
  duplicateGroups.forEach((group, gIdx) => {
    const wasted = group.size * (group.files.length - 1);
    const groupEl = document.createElement('div');
    groupEl.className = 'dup-group';
    let html = `<div class="dup-group-header"><strong>Group ${gIdx + 1} — ${formatSize(group.size)} each</strong><span class="smart-item-size">Wasting ${formatSize(wasted)}</span></div>`;
    group.files.forEach((file, fIdx) => {
      const id = `dup_${gIdx}_${fIdx}`;
      html += `<div class="dup-file-row"><input type="checkbox" class="dup-checkbox" id="${id}" data-path="${esc(file)}" data-size="${group.size}" ${fIdx === 0 ? '' : 'checked'} onchange="updateDuplicatesTotal()"><label for="${id}">${esc(file)}</label></div>`;
    });
    groupEl.innerHTML = html;
    list.appendChild(groupEl);
  });
  document.getElementById('duplicatesSummary').style.display = 'flex';
  updateDuplicatesTotal();
}

function updateDuplicatesTotal() {
  const checked = document.querySelectorAll('.dup-checkbox:checked');
  let total = 0;
  checked.forEach(c => { total += parseInt(c.dataset.size, 10); });
  document.getElementById('duplicatesTotalSize').textContent = formatSize(total);
  document.getElementById('duplicatesCleanBtn').disabled = checked.length === 0;
}

async function executeDuplicatesClean() {
  const paths = Array.from(document.querySelectorAll('.dup-checkbox:checked')).map(c => c.dataset.path);
  if (!paths.length) return;
  let freed = 0, count = 0;
  for (const p of paths) {
    try {
      const data = await (await fetch('/api/trash', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: p }) })).json();
      if (data.success) { count++; freed += data.freedSpace || 0; }
    } catch (_) {}
  }
  totalFreedSpace += freed;
  localStorage.setItem('freedSpace', totalFreedSpace);
  updateFreedSpace();
  showToast('✨', `Trashed ${count} duplicate files`);
  closeDuplicatesModal();
  await loadPath(currentPath); loadCategories();
}

// ── Search ──
function openSearchModal() {
  document.getElementById('searchModal').style.display = 'flex';
  document.getElementById('searchInput').value = '';
  document.getElementById('searchResults').innerHTML = '';
  document.getElementById('searchDesc').textContent = `Search recursively in ${currentPath}`;
  setTimeout(() => document.getElementById('searchInput').focus(), 100);
}

function closeSearchModal() { document.getElementById('searchModal').style.display = 'none'; }

async function runSearch() {
  const q = document.getElementById('searchInput').value.trim();
  if (!q) return;
  document.getElementById('searchResults').innerHTML = '<div class="loading-spinner smart-spinner"><div class="spinner-ring"></div><div class="spinner-ring"></div><div class="spinner-ring"></div></div>';
  try {
    const data = await (await fetch(`/api/search?path=${encodeURIComponent(currentPath)}&q=${encodeURIComponent(q)}`)).json();
    const list = document.getElementById('searchResults');
    list.innerHTML = '';
    document.getElementById('searchDesc').textContent = `Found ${data.results.length} results for "${q}"`;
    data.results.forEach(r => {
      const item = document.createElement('div');
      item.className = 'smart-item search-result-item';
      item.innerHTML = `<span>${r.isDirectory ? '📁' : '📄'}</span><div class="smart-item-info"><span class="smart-item-name">${esc(r.name)}</span><span class="smart-item-desc">${esc(r.path)}</span></div><div class="smart-item-size">${formatSize(r.size)}</div>`;
      item.onclick = () => { closeSearchModal(); r.isDirectory ? navigateTo(r.path) : selectItemByPath(r.path, r.name, r.size, false); };
      list.appendChild(item);
    });
  } catch (e) {
    document.getElementById('searchResults').innerHTML = '<p class="modal-message error">Search failed</p>';
  }
}

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('searchInput')?.addEventListener('keydown', e => { if (e.key === 'Enter') runSearch(); });
});

// ── FDA ──
async function checkFDA() {
  try {
    const data = await (await fetch('/api/check-permissions')).json();
    document.getElementById('fdaBanner').style.display = data.hasFDA ? 'none' : 'flex';
  } catch (_) {}
}

async function requestFDA() {
  try {
    await fetch('/api/request-permissions', { method: 'POST' });
    showToast('✨', 'Open System Settings → Privacy → Full Disk Access → enable Terminal/Cursor');
  } catch (_) { showToast('❌', 'Failed to open Settings'); }
}

// ── Activity Monitor ──
let activityInterval = null;

function openActivityMonitor() {
  document.getElementById('activityModal').style.display = 'flex';
  refreshActivityMonitor();
  activityInterval = setInterval(refreshActivityMonitor, 3000);
}

function closeActivityMonitor() {
  document.getElementById('activityModal').style.display = 'none';
  if (activityInterval) { clearInterval(activityInterval); activityInterval = null; }
}

async function refreshActivityMonitor() {
  try {
    const procs = await (await fetch('/api/processes')).json();
    const list = document.getElementById('activityList');
    if (list.querySelector('.loading-spinner')) list.innerHTML = '';
    list.innerHTML = procs.map(p => `
      <div class="smart-item activity-row">
        <div class="activity-info"><div class="activity-name">${esc(p.command)}</div><div class="activity-stats">PID ${p.pid} · CPU ${p.cpu.toFixed(1)}% · RAM ${formatSize(p.mem)}</div></div>
        <button class="btn btn-danger btn-small" onclick="killProcess('${p.pid}')">Kill</button>
      </div>`).join('');
  } catch (_) {
    document.getElementById('activityList').innerHTML = '<p class="modal-message error">Failed to load processes</p>';
  }
}

async function killProcess(pid) {
  if (!confirm('Force kill this process?')) return;
  try {
    const data = await (await fetch('/api/kill-process', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pid }) })).json();
    if (data.success) { showToast('✨', `Process ${pid} killed`); refreshActivityMonitor(); }
    else showToast('❌', data.error);
  } catch (e) { showToast('❌', e.message); }
}

// ── Toasts & Utils ──
function showToast(icon, message) {
  const c = document.getElementById('toastContainer');
  const t = document.createElement('div');
  t.className = 'toast';
  t.innerHTML = `<span class="toast-icon">${icon}</span><span class="toast-message">${esc(message)}</span><button class="toast-close" onclick="this.parentElement.remove()">✕</button>`;
  c.appendChild(t);
  setTimeout(() => t.remove(), 4500);
}

function formatSize(bytes) {
  if (!bytes || bytes <= 0) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB', 'TB'];
  const i = Math.floor(Math.log(bytes) / Math.log(1000));
  return (bytes / Math.pow(1000, i)).toFixed(i > 0 ? 1 : 0) + ' ' + u[Math.min(i, u.length - 1)];
}

function formatDate(d) {
  if (!d) return '—';
  const dt = new Date(d);
  const diff = Date.now() - dt;
  if (diff < 60000) return 'Just now';
  if (diff < 3600000) return Math.floor(diff / 60000) + 'm ago';
  if (diff < 86400000) return Math.floor(diff / 3600000) + 'h ago';
  if (diff < 604800000) return Math.floor(diff / 86400000) + 'd ago';
  return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: dt.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined });
}

function getFileIcon(item) {
  if (item.isDirectory) return '📁';
  return FILE_ICONS[item.extension || ''] || FILE_ICONS.unknown;
}

function getSizeColor(size, max) {
  const r = size / max;
  if (r > 0.6) return '#f87171';
  if (r > 0.3) return '#fb923c';
  if (r > 0.15) return '#a78bfa';
  return '#4ade80';
}

function esc(s) { return s ? String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;') : ''; }
function escPath(s) { return s ? s.replace(/\\/g, '\\\\').replace(/'/g, "\\'") : ''; }

// ── Context Menu ──
let ctxItem = null;

function setupContextMenu() {
  document.addEventListener('click', hideContextMenu);
  document.addEventListener('contextmenu', e => {
    if (!e.target.closest('.list-item') && !e.target.closest('.grid-item') && !e.target.closest('.legend-item')) {
      hideContextMenu();
    }
  });
}

function showContextMenu(e, item) {
  e.preventDefault();
  ctxItem = item;
  selectedItem = item;
  updateInfoPanel(item);
  const menu = document.getElementById('contextMenu');
  menu.style.display = 'block';
  menu.style.left = Math.min(e.clientX, window.innerWidth - 200) + 'px';
  menu.style.top = Math.min(e.clientY, window.innerHeight - 160) + 'px';
}

function hideContextMenu() {
  document.getElementById('contextMenu').style.display = 'none';
}

function ctxOpen() { hideContextMenu(); if (ctxItem?.isDirectory) navigateTo(ctxItem.path); else if (ctxItem) fetch('/api/open', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: ctxItem.path }) }); }
function ctxReveal() { hideContextMenu(); if (ctxItem) fetch('/api/reveal', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ path: ctxItem.path }) }); }
function ctxTrash() { hideContextMenu(); if (ctxItem) confirmDelete(ctxItem.path, ctxItem.name, ctxItem.size, ctxItem.isDirectory); }
function ctxDelete() {
  hideContextMenu();
  if (ctxItem && confirm('Permanently delete this item?')) doDelete(ctxItem.path);
}

// ── Largest Files ──
function openLargestFiles() {
  document.getElementById('largestModal').style.display = 'flex';
  document.getElementById('largestDesc').textContent = `Scanning ${currentPath} for files over 10 MB…`;
  document.getElementById('largestList').innerHTML = '<div class="loading-spinner smart-spinner"><div class="spinner-ring"></div><div class="spinner-ring"></div><div class="spinner-ring"></div></div>';
  runLargestFilesScan(currentPath);
}

function closeLargestFiles() { document.getElementById('largestModal').style.display = 'none'; }

async function runLargestFilesScan(scanPath) {
  try {
    const data = await (await fetch(`/api/largest-files?path=${encodeURIComponent(scanPath)}&limit=50&minSize=10485760`)).json();
    const list = document.getElementById('largestList');
    list.innerHTML = '';
    document.getElementById('largestDesc').textContent = data.files.length
      ? `Top ${data.files.length} largest files (≥10 MB) in ${scanPath}`
      : 'No large files found in this location.';

    data.files.forEach((f, i) => {
      const row = document.createElement('div');
      row.className = 'smart-item largest-file-row';
      row.innerHTML = `
        <span class="largest-rank">#${i + 1}</span>
        <div class="smart-item-info">
          <span class="smart-item-name">${esc(f.name)}</span>
          <span class="smart-item-desc">${esc(f.path)}</span>
        </div>
        <div class="largest-actions">
          <span class="smart-item-size">${formatSize(f.size)}</span>
          <button class="btn btn-small btn-reveal" onclick="event.stopPropagation();fetch('/api/reveal',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({path:'${escPath(f.path)}'})})">Reveal</button>
          <button class="btn btn-small btn-delete" onclick="event.stopPropagation();confirmDelete('${escPath(f.path)}','${esc(f.name)}',${f.size},false)">Delete</button>
        </div>`;
      row.onclick = () => selectItemByPath(f.path, f.name, f.size, false, f);
      list.appendChild(row);
    });
  } catch (e) {
    document.getElementById('largestList').innerHTML = `<p class="modal-message error">Scan failed: ${esc(e.message)}</p>`;
  }
}

// ── App Uninstaller ──
let appList = [];

function openAppUninstaller() {
  document.getElementById('uninstallerModal').style.display = 'flex';
  document.getElementById('uninstallerList').innerHTML = '<div class="loading-spinner smart-spinner"><div class="spinner-ring"></div><div class="spinner-ring"></div><div class="spinner-ring"></div></div><p class="modal-loading-text">Scanning Applications folder…</p>';
  document.getElementById('uninstallerSummary').style.display = 'none';
  document.getElementById('uninstallerCleanBtn').disabled = true;
  runAppsScan();
}

function closeAppUninstaller() {
  document.getElementById('uninstallerModal').style.display = 'none';
}

async function runAppsScan() {
  try {
    const res = await fetch('/api/apps/list');
    appList = await res.json();
    renderAppList();
  } catch (_) {
    document.getElementById('uninstallerList').innerHTML = '<p class="modal-message error">Failed to scan apps</p>';
  }
}

function renderAppList() {
  const list = document.getElementById('uninstallerList');
  list.innerHTML = '';
  let hasItems = false;
  
  appList.forEach((app, index) => {
    hasItems = true;
    const appId = `app_chk_${index}`;
    const row = document.createElement('div');
    row.className = 'uninstaller-app-row';
    
    let leftoversHtml = '';
    if (app.leftovers.length > 0) {
      leftoversHtml = `
        <div class="uninstaller-leftovers-list collapsed" id="leftovers_${index}">
          ${app.leftovers.map((left, leftIndex) => {
            const leftId = `left_${index}_${leftIndex}`;
            return `
              <div class="uninstaller-leftover-item">
                <input type="checkbox" id="${leftId}" data-path="${escPath(left.path)}" class="uninstaller-leftover-chk" checked onchange="updateUninstallerTotal()">
                <label for="${leftId}" class="uninstaller-leftover-path" title="${esc(left.path)}">${esc(left.path)}</label>
                <span class="uninstaller-leftover-size">${formatSize(left.size)}</span>
              </div>
            `;
          }).join('')}
        </div>
      `;
    }
    
    row.innerHTML = `
      <div class="uninstaller-app-header">
        <input type="checkbox" id="${appId}" value="${index}" class="uninstaller-app-chk" onchange="toggleAppCheckbox(${index})">
        <span class="uninstaller-app-icon">📱</span>
        <div class="uninstaller-app-info">
          <label for="${appId}" class="uninstaller-app-name">${esc(app.name)}</label>
          <div class="uninstaller-app-path">${esc(app.path)}</div>
        </div>
        <span class="uninstaller-app-size">${formatSize(app.totalSize)}</span>
        ${app.leftovers.length > 0 ? `
          <button class="uninstaller-expand-btn" id="expand_btn_${index}" onclick="toggleLeftoversList(${index})">▼</button>
        ` : ''}
      </div>
      ${leftoversHtml}
    `;
    list.appendChild(row);
  });
  
  if (!hasItems) {
    list.innerHTML = '<p class="modal-message empty">No apps found.</p>';
    document.getElementById('uninstallerSummary').style.display = 'none';
  } else {
    document.getElementById('uninstallerSummary').style.display = 'flex';
    updateUninstallerTotal();
  }
}

function toggleAppCheckbox(index) {
  const appChk = document.getElementById(`app_chk_${index}`);
  const leftoversList = document.getElementById(`leftovers_${index}`);
  if (leftoversList) {
    const leftChks = leftoversList.querySelectorAll('.uninstaller-leftover-chk');
    leftChks.forEach(chk => { chk.checked = appChk.checked; });
  }
  updateUninstallerTotal();
}

function toggleLeftoversList(index) {
  const list = document.getElementById(`leftovers_${index}`);
  const btn = document.getElementById(`expand_btn_${index}`);
  list.classList.toggle('collapsed');
  btn.classList.toggle('active', !list.classList.contains('collapsed'));
}

function updateUninstallerTotal() {
  let total = 0;
  let checkedCount = 0;
  
  appList.forEach((app, index) => {
    const appChk = document.getElementById(`app_chk_${index}`);
    if (appChk && appChk.checked) {
      total += app.appSize;
      checkedCount++;
    }
    
    const leftoversList = document.getElementById(`leftovers_${index}`);
    if (leftoversList) {
      const leftChks = leftoversList.querySelectorAll('.uninstaller-leftover-chk:checked');
      leftChks.forEach(chk => {
        const path = chk.getAttribute('data-path');
        const leftItem = app.leftovers.find(l => l.path === path);
        if (leftItem) {
          total += leftItem.size;
          checkedCount++;
        }
      });
    }
  });
  
  document.getElementById('uninstallerTotalSize').textContent = formatSize(total);
  document.getElementById('uninstallerCleanBtn').disabled = checkedCount === 0;
}

async function executeUninstall() {
  const paths = [];
  appList.forEach((app, index) => {
    const appChk = document.getElementById(`app_chk_${index}`);
    if (appChk && appChk.checked) {
      paths.push(app.path);
    }
    const leftoversList = document.getElementById(`leftovers_${index}`);
    if (leftoversList) {
      const leftChks = leftoversList.querySelectorAll('.uninstaller-leftover-chk:checked');
      leftChks.forEach(chk => {
        paths.push(chk.getAttribute('data-path'));
      });
    }
  });
  
  if (paths.length === 0) return;
  if (!confirm(`Are you sure you want to uninstall and delete the selected apps and their leftovers (${formatSize(document.getElementById('uninstallerTotalSize').textContent)})?`)) return;
  
  const btn = document.getElementById('uninstallerCleanBtn');
  btn.disabled = true;
  btn.textContent = 'Uninstalling…';
  
  try {
    const res = await fetch('/api/apps/uninstall', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paths })
    });
    const data = await res.json();
    if (data.success) {
      showToast('✨', 'Uninstallation complete!');
      data.errors?.forEach(e => showToast('⚠️', e));
      totalFreedSpace += data.freedSpace || 0;
      localStorage.setItem('freedSpace', totalFreedSpace);
      updateFreedSpace();
      closeAppUninstaller();
      await loadPath(currentPath);
      loadCategories();
    }
  } catch (err) {
    showToast('❌', err.message);
  }
  btn.disabled = false;
  btn.textContent = 'Uninstall Selected';
}

// ── Time Machine Snapshot Manager ──
let snapshotList = [];

function openTimeMachineManager() {
  document.getElementById('tmModal').style.display = 'flex';
  document.getElementById('tmList').innerHTML = '<div class="loading-spinner smart-spinner"><div class="spinner-ring"></div><div class="spinner-ring"></div><div class="spinner-ring"></div></div><p class="modal-loading-text">Checking snapshot dates…</p>';
  document.getElementById('tmCleanBtn').style.display = 'none';
  runSnapshotsScan();
}

function closeTimeMachineManager() {
  document.getElementById('tmModal').style.display = 'none';
}

async function runSnapshotsScan() {
  try {
    const res = await fetch('/api/time-machine/list');
    snapshotList = await res.json();
    renderSnapshotList();
  } catch (_) {
    document.getElementById('tmList').innerHTML = '<p class="modal-message error">Failed to query snapshots</p>';
  }
}

function renderSnapshotList() {
  const list = document.getElementById('tmList');
  list.innerHTML = '';
  let hasItems = false;
  
  snapshotList.forEach(snap => {
    hasItems = true;
    const row = document.createElement('div');
    row.className = 'smart-item snapshot-row';
    row.innerHTML = `
      <span class="snapshot-icon">💾</span>
      <div class="smart-item-info">
        <span class="smart-item-name">Snapshot: ${esc(snap.name)}</span>
        <span class="smart-item-desc">Local APFS backup point</span>
      </div>
      <button class="btn btn-small btn-delete" onclick="deleteSingleSnapshot('${escPath(snap.name)}')">Delete</button>
    `;
    list.appendChild(row);
  });
  
  if (!hasItems) {
    list.innerHTML = '<p class="modal-message empty">No local snapshots found. ✨</p>';
    document.getElementById('tmCleanBtn').style.display = 'none';
  } else {
    document.getElementById('tmCleanBtn').style.display = 'block';
  }
}

async function deleteSingleSnapshot(name) {
  if (!confirm(`Are you sure you want to delete snapshot ${name}?`)) return;
  try {
    const res = await fetch('/api/time-machine/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name })
    });
    const data = await res.json();
    if (data.success) {
      showToast('✨', 'Snapshot deleted!');
      openTimeMachineManager();
      updateDiskInfo();
    }
  } catch (err) {
    showToast('❌', err.message);
  }
}

async function purgeSnapshots() {
  if (!confirm('Are you sure you want to delete ALL local snapshots? This will free up significant space.')) return;
  const btn = document.getElementById('tmCleanBtn');
  btn.disabled = true;
  btn.textContent = 'Deleting…';
  try {
    const res = await fetch('/api/time-machine/delete', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'all' })
    });
    const data = await res.json();
    if (data.success) {
      showToast('✨', 'All snapshots purged!');
      closeTimeMachineManager();
      updateDiskInfo();
    }
  } catch (err) {
    showToast('❌', err.message);
  }
  btn.disabled = false;
  btn.textContent = 'Delete All Snapshots';
}

async function updateDiskInfo() {
  try {
    const diskRes = await fetch('/api/disk-info');
    const newInfo = await diskRes.json();
    updateDiskCard(newInfo);
  } catch (_) {}
}
