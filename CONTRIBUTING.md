# Contributing to BloomDisk

Thank you for helping make BloomDisk better! This project is open source and community-driven.

## Getting started

```bash
git clone https://github.com/Nabilhassan12345/BloomDisk.git
cd BloomDisk
npm install
npm start
```

The app opens at **http://127.0.0.1:3847**.

**Read first:**
- [User Guide](docs/USER_GUIDE.md) — understand every feature from a user's perspective
- [Architecture](docs/ARCHITECTURE.md) — API surface, data flow, macOS size accuracy, extension ideas

## What to work on

Check [GitHub Issues](https://github.com/Nabilhassan12345/BloomDisk/issues) for `good first issue` labels. Ideas we welcome:

- Performance improvements for large directory scans
- Linux / Windows support
- Light theme
- Internationalization (i18n)
- CLI mode (`bloomdisk scan ~/Downloads`)
- Homebrew formula
- Better accessibility (keyboard nav, screen readers)

## Pull request guidelines

1. **One feature per PR** — keep changes focused.
2. **Test on macOS** before submitting (this is a Mac-first tool).
3. **Verify disk numbers** match **About This Mac → Storage** after size-related changes.
4. **No telemetry** — BloomDisk must stay privacy-first.
5. **Document user-facing changes** in the PR description (update [User Guide](docs/USER_GUIDE.md) if needed).
6. **Match existing code style** — simple, readable, minimal abstractions.

## Project structure

```
BloomDisk/
├── server.js          # Express API — filesystem, cleanup, processes
├── public/
│   ├── index.html     # App shell
│   ├── app.js         # UI engine (sunburst, treemap, navigation)
│   └── styles.css     # Theme
├── docs/
│   ├── USER_GUIDE.md  # End-user documentation
│   └── ARCHITECTURE.md  # Technical reference
└── start.sh           # Launcher script
```

## Security

If you find a security issue (especially around file deletion), please read [SECURITY.md](SECURITY.md) and report privately.

## Code of conduct

Be respectful and constructive. We're here to build useful tools together.
