<div align="center">

# 🌸 BloomDisk

### Your Mac says **"Storage Almost Full."** Again.<br/>Find the culprit in 30 seconds — free, local, open source.

[![macOS](https://img.shields.io/badge/macOS-12+-000000?style=for-the-badge&logo=apple&logoColor=white)](https://www.apple.com/macos/)
[![Node.js](https://img.shields.io/badge/Node.js-18+-339933?style=for-the-badge&logo=node.js&logoColor=white)](https://nodejs.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=for-the-badge)](LICENSE)
[![GitHub stars](https://img.shields.io/github/stars/Nabilhassan12345/BloomDisk?style=for-the-badge&logo=github&label=Stars)](https://github.com/Nabilhassan12345/BloomDisk/stargazers)

**[⭐ Star this repo](https://github.com/Nabilhassan12345/BloomDisk)** · **[📖 User Guide](docs/USER_GUIDE.md)** · **[🚀 Try it now](#-try-it-in-30-seconds)** · **[🏗️ Architecture](docs/ARCHITECTURE.md)**

![BloomDisk demo](docs/demo/bloomdisk-demo.gif)

*Beautiful sunburst charts. Deep system scanning. One-click dev cleanup.<br/>No subscription. No cloud upload. No "System Data" mystery.*

</div>

---

## 📚 Documentation

| Audience | Start here |
|----------|------------|
| **New users** | [User Guide](docs/USER_GUIDE.md) — install, features, tips, troubleshooting |
| **Developers** | [Architecture](docs/ARCHITECTURE.md) — API, data flow, how to extend |
| **Contributors** | [Contributing](CONTRIBUTING.md) — PR guidelines, good first issues |
| **All docs** | [docs/README.md](docs/README.md) — full documentation index |

---

## The problem every Mac user knows

> *"I have 512 GB. Where did it all go?"*

You click **About This Mac → Storage** and see a giant gray bar labeled **System Data**.  
You delete Downloads. Empty Trash. Still full.

**BloomDisk shows you exactly what's eating your disk** — in a gorgeous interactive sunburst you can click, drill into, and clean.

---

## Why people are switching

<table>
<tr>
<th width="50%">😤 Before BloomDisk</th>
<th width="50%">🌸 After BloomDisk</th>
</tr>
<tr>
<td>

- Guessing what's in "System Data"
- Paying $10–20 for disk utilities
- Xcode caches eating 40+ GB silently
- npm / pip / Docker junk everywhere
- Duplicate 4K videos you forgot about
- Apps sending your file list to the cloud

</td>
<td>

- **See every folder** sized and color-coded
- **Free forever** — MIT open source
- **Dev cleanup** for Xcode, simulators, caches
- **Largest files** ranked in one click
- **Duplicate finder** for big files
- **100% local** — nothing leaves your Mac

</td>
</tr>
</table>

---

## ✨ What you get

| Feature | What it does |
|---------|--------------|
| 🎯 **Sunburst chart** | Click any segment to drill down. Click center to go back. Instantly see what's huge. |
| 🗺️ **Storage map** | System, Apps, Caches, iCloud, Mail — know where every GB lives |
| 🧹 **Smart cleanup** | Safe one-click removal of Xcode, npm, pip, Homebrew, and simulator junk |
| 📦 **Largest files** | Top space hogs (≥10 MB) in any folder — no more hunting |
| 🔁 **Duplicates** | Find identical large files wasting space |
| 📊 **Treemap + list + grid** | Switch views, sort, filter, compare sizes |
| ⚡ **Activity monitor** | See and kill heavy processes from the same app |
| 🔒 **Full system scan** | Browse `/System`, `/Library`, `/private/var` with Full Disk Access |
| 🗑️ **Delete & trash** | Move to Trash or delete permanently (protected paths blocked) |

---

## 🚀 Try it in 30 seconds

```bash
git clone https://github.com/Nabilhassan12345/BloomDisk.git
cd BloomDisk
npm install && npm start
```

Opens at **http://127.0.0.1:3847** — or double-click **`Launch BloomDisk.command`** in Finder.

<details>
<summary><strong>Other ways to launch</strong></summary>

```bash
./start.sh
```

Requires **Node.js 18+**. That's it. No build step. No account. No signup.

</details>

---

## 🖼️ See it in action

| Sunburst drill-down | Storage map | Smart cleanup |
|:---:|:---:|:---:|
| *Click segments to explore* | *Where your GBs actually live* | *Dev caches, gone* |

> **Add your demo GIF** → follow [docs/demo/DEMO.md](docs/demo/DEMO.md) (60-second screen recording)

---

## 👩‍💻 Built for developers & power users

If you've ever run out of space mid-deploy, BloomDisk was made for you:

```text
~/Library/Developer/Xcode/DerivedData     →  23.4 GB  😬
~/.npm/_cacache                           →   8.1 GB
~/Library/Developer/CoreSimulator         →  12.7 GB
node_modules (3 projects)                 →   4.2 GB
```

**Smart Cleanup** targets these automatically. One click. Gigabytes back.

---

## 🆚 How we compare

| | BloomDisk | DaisyDisk & others | macOS Storage Settings |
|---|:---:|:---:|:---:|
| **Price** | Free | $10–20+ | Free |
| **Open source** | ✅ | ❌ | ❌ |
| **Sunburst UI** | ✅ | ✅ | ❌ |
| **Dev cache cleanup** | ✅ Built-in | ❌ | ❌ |
| **Duplicate finder** | ✅ | Some | ❌ |
| **Runs 100% offline** | ✅ | ✅ | ✅ |
| **Hackable / API** | ✅ | ❌ | ❌ |
| **No telemetry** | ✅ | Varies | ✅ |

> BloomDisk is **not affiliated** with DaisyDisk or any commercial disk utility. Independent MIT project inspired by classic sunburst visualization patterns.

---

## 🔐 Privacy first

- **Runs on `localhost` only** — your files never leave your machine
- **No analytics, no accounts, no phone-home**
- **You own the code** — fork it, modify it, ship your own version

---

## ⚙️ Full Disk Access (recommended)

To scan Mail, Messages, and other protected macOS folders:

1. **System Settings → Privacy & Security → Full Disk Access**
2. Enable **Terminal** or **Cursor** (whichever runs BloomDisk)
3. Restart the app

---

## ⌨️ Keyboard shortcuts

| Key | Action |
|-----|--------|
| `↑` / `Backspace` | Go up one folder |
| `Enter` | Open selected folder |
| `Delete` | Delete selected item |
| `⌘F` | Focus filter box |
| `Escape` | Close modals |

---

## 🛠️ For builders

BloomDisk is a simple **Express API + vanilla JS frontend**. Easy to extend.

```
BloomDisk/
├── server.js              # API — scan, delete, cleanup, processes
├── public/
│   ├── app.js             # Sunburst, treemap, navigation
│   ├── index.html
│   └── styles.css
├── start.sh
└── Launch BloomDisk.command
```

| Endpoint | Description |
|----------|-------------|
| `GET /api/health` | Health check |
| `GET /api/disk-info` | Disk usage, Mac model, macOS version |
| `GET /api/list?path=` | List folder contents |
| `GET /api/storage-map?quick=1` | Storage zones (instant) |
| `GET /api/largest-files?path=` | Top large files |
| `GET /api/smart-scan` | Scan dev caches |
| `POST /api/smart-clean` | Clean selected caches |
| `DELETE /api/delete` | Permanently delete |
| `POST /api/trash` | Move to Trash |

**Want to contribute?** See [CONTRIBUTING.md](CONTRIBUTING.md) and [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Good first issues: light theme, Linux support, Homebrew formula, CLI mode.

---

## ❓ FAQ

**Is it safe?**  
Protected system paths (`/`, `/System`, `/Applications`, your home root) cannot be deleted. Smart Cleanup only targets known cache locations. Always review before permanent delete.

**Does it work on Apple Silicon?**  
Yes — M1, M2, M3, M4 Macs supported.

**Why is my "System Data" so big?**  
Usually caches, Time Machine local snapshots, iOS backups, or Xcode. BloomDisk helps you find the actual folders.

**Can I use it at work?**  
MIT license — use it anywhere, commercially too.

---

## 📣 Help us grow

If BloomDisk saved you disk space, **star the repo** — it takes one second and helps thousands of Mac users find a free alternative.

<div align="center">

### [⭐ Star BloomDisk on GitHub](https://github.com/Nabilhassan12345/BloomDisk)

**Share it:**

```
🌸 Just found BloomDisk — free open-source disk analyzer for Mac.
Sunburst charts, dev cleanup, duplicate finder. 100% local.
github.com/Nabilhassan12345/BloomDisk
```

</div>

---

## License & security

[MIT](LICENSE) — free to use, modify, and distribute.

Found a security issue? See [SECURITY.md](SECURITY.md) — please report privately, not in public issues.
