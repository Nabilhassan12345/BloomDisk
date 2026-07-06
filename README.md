# BloomDisk

**See your Mac's storage bloom.** — An open-source disk space analyzer for macOS with interactive sunburst charts, smart cleanup, and deep system scanning.

![BloomDisk demo](docs/demo/bloomdisk-demo.gif)

[![macOS](https://img.shields.io/badge/macOS-12+-000000?style=flat&logo=apple&logoColor=white)](https://www.apple.com/macos/)
[![Node.js](https://img.shields.io/badge/Node.js-18+-339933?style=flat&logo=node.js&logoColor=white)](https://nodejs.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

> **Not affiliated with DaisyDisk or any commercial disk utility.** BloomDisk is an independent, MIT-licensed project inspired by classic sunburst disk visualization patterns.

---

## Why BloomDisk?

| | BloomDisk | Typical paid tools |
|---|-----------|------------------|
| **Price** | Free & open source | Paid license |
| **Privacy** | 100% local, no telemetry | Varies |
| **Hackable** | Web UI + Node.js API | Closed source |
| **Dev cleanup** | Xcode, npm, simulators built-in | Often extra |

---

## Features

- **Sunburst chart** — Interactive multi-ring visualization; click to drill down, click center to go up
- **Treemap, list & grid views** — Sort, filter, and compare file sizes
- **Storage map** — See where space goes: System, Apps, Caches, iCloud, Mail, and more
- **Largest files** — Find space hogs (≥10 MB) in any folder
- **Smart cleanup** — Safe removal of dev caches (Xcode, npm, pip, Homebrew, simulators)
- **Duplicates finder** — Detect identical large files
- **Activity monitor** — View and kill heavy processes
- **Full system access** — Browse `/System`, `/Library`, `/private/var` with Full Disk Access
- **Delete & trash** — Move to Trash or delete permanently (with admin fallback)

---

## Demo

See [docs/demo/DEMO.md](docs/demo/DEMO.md) for how to record and add the README GIF.

---

## Quick start

### Option 1 — Terminal

```bash
git clone https://github.com/Nabilhassan12345/BloomDisk.git
cd BloomDisk
npm install
npm start
```

Opens automatically at **http://127.0.0.1:3847**

### Option 2 — Double-click (macOS)

Double-click **`Launch BloomDisk.command`** in Finder.

### Option 3 — Launcher script

```bash
./start.sh
```

---

## Full Disk Access (recommended)

To scan System Data, Mail, Messages, and other protected folders:

1. **System Settings → Privacy & Security → Full Disk Access**
2. Enable **Terminal** or **Cursor** (whichever runs BloomDisk)
3. Restart the app

---

## Keyboard shortcuts

| Key | Action |
|-----|--------|
| `↑` / `Backspace` | Go up one folder |
| `Enter` | Open selected folder |
| `Delete` | Delete selected item |
| `⌘F` | Focus filter box |
| `Escape` | Close modals |

---

## Project structure

```
bloomdisk/
├── server.js          # Express API — disk scanning, delete, cleanup
├── package.json
├── public/
│   ├── index.html     # App shell
│   ├── app.js         # Sunburst, treemap, navigation, modals
│   └── styles.css     # Premium dark theme
├── start.sh           # Terminal launcher
└── Launch BloomDisk.command
```

---

## API

| Endpoint | Description |
|----------|-------------|
| `GET /api/health` | Server health check |
| `GET /api/disk-info` | Disk usage, Mac model, macOS version |
| `GET /api/list?path=` | List folder contents |
| `GET /api/size?path=` | Calculate folder size |
| `GET /api/storage-map?quick=1` | Storage zones (instant) |
| `GET /api/largest-files?path=` | Top large files |
| `GET /api/categories` | Quick access locations |
| `DELETE /api/delete` | Permanently delete |
| `POST /api/trash` | Move to Trash |

---

## Contributing

We welcome contributions! See [CONTRIBUTING.md](CONTRIBUTING.md).

**Good first issues:** light theme, Linux support, Homebrew formula, CLI mode.

---

## Security

BloomDisk can delete files. Protected paths cannot be removed. See [SECURITY.md](SECURITY.md) to report vulnerabilities.

---

## License

[MIT](LICENSE) — free to use, modify, and distribute.

---

## Star us

If BloomDisk helped you reclaim disk space, **[star the repo](https://github.com/Nabilhassan12345/BloomDisk)** — it helps others discover the project.
