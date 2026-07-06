# BloomDisk User Guide

**BloomDisk** is a free, open-source disk space analyzer for Mac. It runs entirely on your computer — no account, no cloud, no subscription.

This guide explains what BloomDisk does, how to install it, and how to use every feature.

---

## What is BloomDisk?

BloomDisk answers one question: **where did my disk space go?**

Instead of a vague "System Data" bar in macOS Settings, BloomDisk shows you:

- A **sunburst chart** of your folders sized by space used
- **Exact file and folder sizes** you can sort, filter, and explore
- **Tools to clean up** dev caches, duplicates, and junk safely

Think of it as a visual X-ray for your Mac's storage — you click, drill down, and find what's huge.

### Who is it for?

| You are… | BloomDisk helps you… |
|----------|----------------------|
| **Any Mac user** | Find large files, free up space, understand "System Data" |
| **Developer** | Clean Xcode, npm, simulators, Docker caches in one click |
| **Student** | Reclaim space before a deadline without paying for tools |
| **Power user** | Scan system folders, kill heavy processes, manage snapshots |
| **Privacy-conscious** | Keep everything local — nothing is uploaded anywhere |

### What BloomDisk is NOT

- Not affiliated with DaisyDisk or any paid disk utility
- Not a cloud service — it only runs on `localhost`
- Not magic — macOS protects some folders until you grant Full Disk Access

---

## Install & launch

### Requirements

- **macOS 12+** (Monterey or newer)
- **Node.js 18+** — [download](https://nodejs.org/) if you don't have it

### Option 1 — Terminal (recommended)

```bash
git clone https://github.com/Nabilhassan12345/BloomDisk.git
cd BloomDisk
npm install
npm start
```

Your browser opens at **http://127.0.0.1:3847**

### Option 2 — Double-click

Open **`Launch BloomDisk.command`** in Finder. It installs dependencies automatically on first run.

### Option 3 — Launcher script

```bash
./start.sh
```

### Stop the app

Press **Ctrl+C** in the terminal, or close the terminal window.

---

## First launch walkthrough

When BloomDisk opens, you'll see three areas:

```
┌─────────────┬──────────────────────────────────────┐
│  SIDEBAR    │  MAIN VIEW (sunburst / list / grid)  │
│             │                                      │
│  Disk stats │  Interactive chart + file browser    │
│  Quick nav  │                                      │
│  Tools      ├──────────────────────────────────────┤
│             │  INFO BAR — selected file details    │
└─────────────┴──────────────────────────────────────┘
```

1. **Wait for the scan** — BloomDisk loads your home folder first
2. **Check the disk card** — Used / Free / Total should match **About This Mac → Storage**
3. **Click a sunburst segment** — drill into that folder
4. **Click the center** — go back up one level

---

## Understanding the sunburst chart

The sunburst is the heart of BloomDisk.

| Action | How |
|--------|-----|
| **Drill into a folder** | Click a colored segment |
| **Go back up** | Click the center circle |
| **See folder name & size** | Hover a segment |
| **Jump from legend** | Click an item in the right-side list |

**Reading the center:**
- The big number = total size of the current folder
- At disk root (`/`), this matches your **real disk used** from macOS
- Individual top-level folders may show larger sizes than the disk total — macOS paths overlap at root. Drill into specific folders for precise numbers.

---

## Views & navigation

Switch views with the toolbar buttons (top right):

| View | Best for |
|------|----------|
| **Sunburst** | Visual overview, quick exploration |
| **Treemap** | Comparing folder sizes side-by-side |
| **List** | Sorting by name, size, date; bulk actions |
| **Grid** | Browsing like Finder with size labels |

**Other navigation:**
- **Breadcrumb** — click any path segment to jump there
- **Quick Access** (sidebar) — jump to Home, Downloads, Developer, etc.
- **Filter box** — type to filter items in the current folder
- **↑ button** — go up one folder

---

## Sidebar tools

### Disk card

Shows your Mac model, disk usage bar, RAM usage, and volume picker. Numbers come from the real APFS data volume — the same source macOS uses.

### Storage Map

Opens a breakdown by zone: System, Applications, Users, Caches, etc.

- Bars show **% of your total disk used**
- "Quick access" items (Developer, Mail, Trash) live *inside* other zones — they don't add on top

### Smart Cleanup

Scans safe-to-delete developer junk:

- Xcode DerivedData, Archives, simulators
- npm, pip, Yarn, Homebrew caches
- Browser caches, HuggingFace, Playwright, VS Code/Cursor caches

**Always review** the list before clicking Clean. BloomDisk only targets known cache paths.

### App Uninstaller

Lists installed apps and their leftover files in `~/Library`. Select apps and uninstall to reclaim space from orphaned support files.

### Snapshot Manager

Lists **local Time Machine snapshots** (often hidden in "System Data"). Deleting them can free gigabytes immediately.

### Activity Monitor

Shows running processes by CPU/RAM. Kill stuck processes without opening Activity Monitor.

### Largest Files

Finds files **≥10 MB** in the current folder tree. Great for hunting forgotten videos, disk images, and old downloads.

---

## Top bar actions

| Button | Action |
|--------|--------|
| **Filter** | Search items in current folder |
| **Hidden** | Toggle hidden files (`.folders`) |
| **View toggles** | Sunburst / Treemap / List / Grid |
| **Search** | Deep recursive filename search |
| **Duplicates** | Find identical large files |
| **Rescan** | Refresh sizes for current folder |
| **Reveal** | Show current folder in Finder |
| **Go up** | Parent folder |

---

## Deleting files

Right-click any item (or use the info bar) to:

- **Open** — launch with default app
- **Reveal in Finder** — show in Finder
- **Move to Trash** — safe, recoverable
- **Delete permanently** — cannot be undone

Protected paths (`/`, `/System`, `/Applications`, your home root) **cannot** be deleted through BloomDisk.

---

## Full Disk Access

macOS blocks apps from reading Mail, Messages, and some system folders by default.

To scan everything:

1. Open **System Settings → Privacy & Security → Full Disk Access**
2. Enable **Terminal** or **Cursor** (whichever you use to run BloomDisk)
3. Quit and restart BloomDisk

If access is missing, a red banner appears at the top with a shortcut to Settings.

---

## Keyboard shortcuts

| Key | Action |
|-----|--------|
| `↑` or `Backspace` | Go up one folder |
| `Enter` | Open selected folder |
| `Delete` | Delete selected item |
| `⌘F` | Focus filter box |
| `Escape` | Close modals |

---

## Tips for maximum space recovery

1. **Start with Smart Cleanup** — often 10–40 GB for developers
2. **Check Snapshot Manager** — local TM snapshots hide in System Data
3. **Run Largest Files** on `~/Downloads` and `~/Movies`
4. **Search for `.dmg` and `.zip`** — forgotten installers add up
5. **Drill into `~/Library/Developer`** — Xcode alone can be 50+ GB
6. **Use Duplicates** on `~/Pictures` or `~/Documents`

---

## Understanding the numbers

| Location | Accuracy |
|----------|----------|
| **Sidebar Used/Free/Total** | Matches macOS Storage (APFS Data volume) |
| **Inside a normal folder** | Precise `du` measurement |
| **Disk root `/`** | Center shows real disk used; top-level folders may overlap |
| **Storage map zones** | Each zone measured independently; quick-access items are subsets |

---

## Troubleshooting

| Problem | Fix |
|---------|-----|
| **Port already in use** | Run `./start.sh` — it kills the old process automatically |
| **Permission denied** | Grant Full Disk Access (see above) |
| **Sizes show "Scanning…"** | Large folders take time — wait for the progress bar |
| **Numbers seem wrong at root** | Normal on macOS — drill into specific folders |
| **npm install fails** | Ensure Node.js 18+ is installed: `node -v` |

---

## Privacy & safety

- BloomDisk binds to **127.0.0.1 only** — not accessible from other devices
- **No telemetry, analytics, or accounts**
- **MIT licensed** — inspect the code yourself
- See [SECURITY.md](../SECURITY.md) for vulnerability reporting

---

## Get help & contribute

- **Bug?** [Open an issue](https://github.com/Nabilhassan12345/BloomDisk/issues/new?template=bug_report.yml)
- **Feature idea?** [Request it](https://github.com/Nabilhassan12345/BloomDisk/issues/new?template=feature_request.yml)
- **Want to contribute code?** See [CONTRIBUTING.md](../CONTRIBUTING.md) and [ARCHITECTURE.md](ARCHITECTURE.md)
- **Star the repo** if BloomDisk helped you — it helps others find it
