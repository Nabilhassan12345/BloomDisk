# DaisyDisk Analyzer Pro v2

A beautiful, full-featured disk space analyzer for macOS — inspired by [DaisyDisk](https://daisydiskapp.com/) but built as a local web app you control.

![DaisyDisk Pro](https://img.shields.io/badge/macOS-only-000000?style=flat&logo=apple&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-18+-339933?style=flat&logo=node.js&logoColor=white)

## Features

- **Interactive Sunburst Chart** — DaisyDisk-style visualization with multi-ring navigation history
- **Treemap View** — Rectangular space map for quick size comparison
- **List & Grid Views** — Sortable file browser with size bars
- **Storage Map** — Apple-style breakdown with live progressive loading
- **Largest Files** — Find the biggest space hogs (≥10 MB) anywhere on disk
- **Volume Picker** — Switch between mounted drives and APFS volumes
- **Right-Click Menu** — Open, Reveal, Trash, Delete from list/grid
- **RAM Monitor** — Live memory usage in the sidebar
- **Deep System Scanning** — Browse `/System`, `/Library`, `/private/var`, and all user folders
- **Smart Cleanup** — One-click removal of Xcode caches, npm/pip/yarn caches, simulators, and more
- **Duplicates Finder** — Find and delete identical large files
- **Activity Monitor** — View and kill resource-heavy processes
- **Search** — Recursive filename search in any folder
- **Delete & Trash** — Move to Trash or permanently delete (with admin fallback)
- **Full Disk Access** — Prompts for FDA when needed to scan protected macOS folders

## Quick Start

```bash
cd "daisy disk 2"
npm install
npm start
```

The app opens automatically at **http://localhost:3847**

## Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `↑` / `Backspace` | Go up one folder |
| `Enter` | Open selected folder |
| `Delete` | Delete selected item |
| `⌘F` | Focus filter box |
| `Escape` | Close modals |

## Full Disk Access (Recommended)

To scan System Data, Messages, Mail, and other protected folders:

1. Open **System Settings → Privacy & Security → Full Disk Access**
2. Enable access for **Terminal** or **Cursor** (whichever runs the app)
3. Restart the app

Click the red banner in the app to jump directly to Settings.

## Project Structure

```
daisy disk 2/
├── server.js          # Express API — disk scanning, delete, cleanup
├── package.json
└── public/
    ├── index.html     # App shell
    ├── app.js         # Sunburst, treemap, navigation, modals
    └── styles.css     # Premium dark theme
```

## API Endpoints

| Endpoint | Description |
|----------|-------------|
| `GET /api/disk-info` | Disk usage, Mac model, macOS version |
| `GET /api/list?path=` | List folder contents |
| `GET /api/size?path=` | Calculate folder size (async) |
| `GET /api/storage-map` | Storage breakdown by zone |
| `GET /api/categories` | Quick access sidebar locations |
| `GET /api/search?path=&q=` | Recursive file search |
| `DELETE /api/delete` | Permanently delete |
| `POST /api/trash` | Move to Trash |
| `GET /api/smart-scan` | Scan dev caches |
| `POST /api/smart-clean` | Clean selected caches |
| `GET /api/duplicates?path=` | Find duplicate files |
| `GET /api/processes` | Running processes |

## Safety

Protected paths (`/`, `/System`, `/Applications`, your home folder root) cannot be deleted. Always review items before permanent deletion. Smart Cleanup only targets known safe cache locations.

## License

MIT — For personal use on your own Mac.
