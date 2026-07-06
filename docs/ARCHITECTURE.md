# BloomDisk Architecture

Technical overview for contributors, fork maintainers, and developers who want to extend BloomDisk.

---

## Design philosophy

BloomDisk is intentionally simple:

1. **Local-first** — single Node.js process, no database, no cloud
2. **Thin server, rich client** — filesystem work on the server; visualization in the browser
3. **macOS-native** — uses `du`, `df`, `diskutil`, `osascript` where the OS is best
4. **No build step** — vanilla HTML/CSS/JS, zero bundler for easy hacking
5. **Privacy by default** — binds to `127.0.0.1`, no telemetry hooks

---

## High-level architecture

```
┌─────────────────────────────────────────────────────────────┐
│                        Browser (public/)                     │
│  index.html ── app.js ── styles.css                         │
│  Sunburst · Treemap · List · Grid · Modals                  │
└──────────────────────────┬──────────────────────────────────┘
                           │ fetch() REST API
                           │ http://127.0.0.1:3847
┌──────────────────────────▼──────────────────────────────────┐
│                     server.js (Express)                    │
│  Static files · JSON API · child_process (du, df, osascript) │
└──────────────────────────┬──────────────────────────────────┘
                           │
┌──────────────────────────▼──────────────────────────────────┐
│                     macOS Filesystem                         │
│  APFS volumes · firmlinks · protected paths · Full Disk Access│
└─────────────────────────────────────────────────────────────┘
```

---

## Repository layout

```
BloomDisk/
├── server.js                 # Express API + filesystem operations
├── package.json              # Dependencies: express, open
├── start.sh                  # Launcher (kills stale port, npm install)
├── Launch BloomDisk.command  # macOS double-click entry point
├── public/
│   ├── index.html            # App shell, modals, layout
│   ├── app.js                # UI engine (~1600 lines)
│   └── styles.css            # Design system + components
├── docs/
│   ├── USER_GUIDE.md         # End-user documentation
│   ├── ARCHITECTURE.md       # This file
│   └── demo/DEMO.md          # README GIF recording guide
├── CONTRIBUTING.md
├── SECURITY.md
└── LICENSE                   # MIT
```

---

## Server (`server.js`)

### Core helpers

| Function | Purpose |
|----------|---------|
| `getMacDiskMount()` | Returns `/System/Volumes/Data` on modern macOS (real user data volume) |
| `getDiskStats()` | Parses `df -k` for total / used / free |
| `duSize()` / `duSizeAsync()` | Folder size via `du -skx` (no cross-mount inflation on macOS) |
| `listDir()` | Reads directory entries; skips duplicate root symlinks on macOS |
| `safeStat()` | Error-safe `lstatSync` |

### macOS size accuracy

| Problem | Solution |
|---------|----------|
| `df /` reads sealed system volume (~12 GB) | Use `/System/Volumes/Data` for disk stats |
| Summing `/` children double-counts firmlinks | Root total from `df`; chart uses relative proportions |
| `du` crosses mount points | `du -skx` on darwin |
| Duplicate root entries (`var` → `private/var`) | Filtered in `listDir()` |

### Protected paths

`PROTECTED` set blocks deletion of `/`, `/System`, `/Applications`, home root, etc.

### API surface

#### Disk & volumes

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/health` | GET | `{ ok, port, uptime }` |
| `/api/disk-info` | GET | Disk stats, Mac model, RAM, macOS version |
| `/api/volumes` | GET | Mounted APFS volumes from `df` |

#### Navigation & sizing

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/list?path=` | GET | Directory listing + metadata |
| `/api/size?path=` | GET | Folder size (`du` or `df` at root) |
| `/api/batch-size` | POST | Parallel sizing (max 20 paths) |
| `/api/categories` | GET | Quick-access sidebar locations |
| `/api/search?path=&q=` | GET | Recursive filename search |

#### Analysis

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/storage-map` | GET | Zone breakdown (primary + subset zones) |
| `/api/largest-files?path=` | GET | Top files ≥10 MB |
| `/api/duplicates?path=` | GET | Hash-based duplicate detection |

#### Cleanup & management

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/smart-scan` | GET | Scan known cache locations |
| `/api/smart-clean` | POST | Delete selected caches |
| `/api/delete` | DELETE | Permanent delete |
| `/api/trash` | POST | Move to Trash via Finder/osascript |
| `/api/reveal` | POST | `open -R` in Finder |
| `/api/open` | POST | `open` with default app |

#### System tools

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/processes` | GET | Running processes |
| `/api/kill-process` | POST | Kill by PID |
| `/api/check-permissions` | GET | Full Disk Access status |
| `/api/request-permissions` | POST | Open System Settings |
| `/api/apps/list` | GET | Installed apps + leftovers |
| `/api/apps/uninstall` | POST | Remove app + support files |
| `/api/time-machine/list` | GET | Local APFS snapshots |
| `/api/time-machine/delete` | POST | Purge snapshots |

---

## Client (`public/app.js`)

### State model

```javascript
currentPath      // Active directory
currentData      // Latest /api/list response
currentView      // 'sunburst' | 'treemap' | 'list' | 'grid'
diskInfo         // Cached /api/disk-info
navHistory       // Sunburst ring history (max 5 levels)
sizeFetchQueue   // Async folder sizing queue (6 concurrent)
```

### Size display logic

| Function | Role |
|----------|------|
| `getFolderDisplaySize()` | Authoritative total — `df` at root, `du` elsewhere |
| `getProportionBase()` | Chart denominator — relative sibling shares |
| `getScannableItems()` | Filters overlapping macOS root entries |
| `sizesOverlapAtRoot()` | Shows user hint when paths overlap |

### Rendering pipeline

```
loadPath(path)
  → GET /api/list
  → renderCurrentView()
      → renderSunburst() | renderTreemap() | renderListView() | renderGridView()
  → GET /api/size (parent folder)
  → processSizeQueue() (parallel child du calls)
      → updateViewsAfterSizeChange() on each completion
```

### Sunburst engine

- HTML5 Canvas with devicePixelRatio scaling
- Multi-ring history from `navHistory`
- Segments stored in `sunburstSegments[]` for hit-testing
- Colors from harmonized `COLORS[]` palette

### Treemap engine

- Recursive squarified split (`layoutTreemap`)
- Click hit-test via `treemapRects[]`

---

## Data flow example: opening a folder

```
User clicks "Downloads" segment
        │
        ▼
navigateTo("~/Downloads")
        │
        ├── GET /api/list?path=/Users/you/Downloads
        │     └── { items: [...], measuredSize: null }
        │
        ├── renderSunburst() — immediate (sizes may be 0)
        │
        ├── GET /api/size?path=/Users/you/Downloads
        │     └── { size: 4294967296, source: "du" }
        │     └── updates center total
        │
        └── processSizeQueue()
              ├── GET /api/size?path=.../big-folder.zip
              ├── GET /api/size?path=.../project/
              └── re-render chart as sizes arrive
```

---

## Security model

| Layer | Protection |
|-------|------------|
| **Network** | `127.0.0.1` only — not exposed to LAN |
| **Deletion** | `PROTECTED` path set; admin prompt fallback |
| **Input** | Paths resolved with `path.resolve()` |
| **Smart cleanup** | Hardcoded safe paths only |
| **Reporting** | [SECURITY.md](../SECURITY.md) for private disclosure |

---

## Extension ideas (good first issues)

| Area | Idea |
|------|------|
| **Platform** | Linux `du`/`df` parity, Windows support |
| **CLI** | `bloomdisk scan ~/Downloads --json` |
| **Package** | Homebrew formula `brew install bloomdisk` |
| **UI** | Light theme, i18n, accessibility |
| **Performance** | Web Workers for treemap, incremental sunburst |
| **API** | WebSocket progress for long scans |

---

## Local development

```bash
git clone https://github.com/Nabilhassan12345/BloomDisk.git
cd BloomDisk
npm install
npm start
# App at http://127.0.0.1:3847

# Skip auto-open browser:
NO_OPEN=1 npm start
```

### Testing API manually

```bash
curl http://127.0.0.1:3847/api/health
curl http://127.0.0.1:3847/api/disk-info
curl "http://127.0.0.1:3847/api/list?path=$HOME"
curl "http://127.0.0.1:3847/api/size?path=$HOME/Downloads"
```

---

## Contributing

See [CONTRIBUTING.md](../CONTRIBUTING.md) for PR guidelines.

**Before submitting:**
1. Test on macOS with and without Full Disk Access
2. Verify disk numbers match **About This Mac → Storage**
3. No telemetry or external network calls
4. Keep changes focused — one feature per PR
