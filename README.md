<div align="center">

# 🌸 BloomDisk

**See where your Mac storage went.** Sunburst charts · dev cleanup · 100% local.

[![CI](https://github.com/Nabilhassan12345/BloomDisk/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Nabilhassan12345/BloomDisk/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/Nabilhassan12345/BloomDisk?style=for-the-badge&logo=github)](https://github.com/Nabilhassan12345/BloomDisk/releases/latest)
[![macOS](https://img.shields.io/badge/macOS-12+-000000?style=for-the-badge&logo=apple&logoColor=white)](https://www.apple.com/macos/)
[![Node.js](https://img.shields.io/badge/Node.js-18+-339933?style=for-the-badge&logo=node.js&logoColor=white)](https://nodejs.org/)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=for-the-badge)](LICENSE)
[![GitHub stars](https://img.shields.io/github/stars/Nabilhassan12345/BloomDisk?style=for-the-badge&logo=github&label=Stars)](https://github.com/Nabilhassan12345/BloomDisk/stargazers)

**[⭐ Star](https://github.com/Nabilhassan12345/BloomDisk)** · **[📖 User Guide](docs/USER_GUIDE.md)** · **[🏗️ Architecture](docs/ARCHITECTURE.md)** · **[🤝 Contribute](CONTRIBUTING.md)**

<video src="docs/demo/bloomdisk-demo.mp4" controls muted playsinline width="960"></video>

![BloomDisk demo](docs/demo/bloomdisk-demo.gif)

*Sunburst drill-down · Storage Map · list view*

*Free & open source. No cloud. No account. Runs on your Mac only.*

</div>

---

## Why BloomDisk?

**"System Data" ate 80 GB and you have no idea why.** BloomDisk shows every folder — click to drill down, clean what you don't need.

| Free & open | Paid disk tools |
|:---:|:---:|
| Sunburst + treemap + list views | Often $10–20 |
| Xcode / npm / simulator cleanup | Dev cleanup extra |
| Duplicates + largest files | Varies |
| Runs offline on `localhost` | Closed source |

> Not affiliated with DaisyDisk or any commercial disk utility.

---

## Features

| | |
|---|---|
| 🎯 **Sunburst** | Drill into folders visually |
| 🧹 **Smart Cleanup** | Xcode, npm, pip, Homebrew caches |
| 🗺️ **Storage Map** | System, Apps, Users, Caches |
| 📦 **Largest Files** | Top space hogs in one click |
| 🔁 **Duplicates** | Find identical large files |
| ⚡ **Extras** | Activity monitor, app uninstaller, TM snapshots |

Full walkthrough → **[User Guide](docs/USER_GUIDE.md)**

---

## Quick start

```bash
git clone https://github.com/Nabilhassan12345/BloomDisk.git
cd BloomDisk
npm install && npm start
```

Opens **http://127.0.0.1:3847** · or double-click **`Launch BloomDisk.command`**

Needs **Node.js 18+**. No build step. Run `npm test` to execute the test suite.

<details>
<summary><strong>Full Disk Access</strong> (for Mail, Messages, system folders)</summary>

System Settings → Privacy & Security → Full Disk Access → enable **Terminal** or **Cursor** → restart.

</details>

---

## Docs

| | |
|---|---|
| [User Guide](docs/USER_GUIDE.md) | Install, every feature, tips |
| [Architecture](docs/ARCHITECTURE.md) | API, data flow, extend |
| [Contributing](CONTRIBUTING.md) | PRs & good first issues |
| [Security](SECURITY.md) | Safeguards & reporting |

---

## FAQ

**Safe?** Protected system paths can't be deleted, the server only accepts requests from `127.0.0.1`/`localhost` pages it serves itself, and cross-site requests are rejected. Review before permanent delete.  
**Apple Silicon?** Yes — M1–M4.  
**Privacy?** Localhost only. No telemetry.  
**License?** [MIT](LICENSE) · Security → [SECURITY.md](SECURITY.md)

---

<div align="center">

### [⭐ Star BloomDisk](https://github.com/Nabilhassan12345/BloomDisk) if it saved you space

```
🌸 BloomDisk — free disk analyzer for Mac. Sunburst charts, dev cleanup, 100% local.
github.com/Nabilhassan12345/BloomDisk
```

</div>
