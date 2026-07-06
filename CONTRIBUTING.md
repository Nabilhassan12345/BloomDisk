# Contributing to BloomDisk

Thank you for helping make BloomDisk better! This project is open source and community-driven.

## Getting started

```bash
git clone https://github.com/Nabilhassan12345/BloomDisk.git
cd bloomdisk
npm install
npm start
```

The app opens at **http://127.0.0.1:3847**.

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
3. **No telemetry** — BloomDisk must stay privacy-first.
4. **Document user-facing changes** in the PR description.
5. **Match existing code style** — simple, readable, minimal abstractions.

## Project structure

```
bloomdisk/
├── server.js       # Express API — filesystem, cleanup, processes
├── public/
│   ├── index.html  # App shell
│   ├── app.js      # UI engine (sunburst, treemap, navigation)
│   └── styles.css  # Theme
└── start.sh        # Launcher script
```

## Security

If you find a security issue (especially around file deletion), please read [SECURITY.md](SECURITY.md) and report privately.

## Code of conduct

Be respectful and constructive. We're here to build useful tools together.
