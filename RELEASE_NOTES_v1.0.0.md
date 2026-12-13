# BloomDisk v1.0.0

First stable release of BloomDisk — a free, local-only disk space analyzer for macOS.

## Features
- Sunburst, treemap, grid and list views with click-to-drill navigation
- Storage map (macOS, Applications, Users, System Data, Caches)
- Smart Cleanup for Xcode, simulators, npm/pnpm/yarn/pip/Gradle/Homebrew caches and more
- Largest files, duplicate finder, search
- Activity monitor, app uninstaller with leftovers, Time Machine local snapshot manager
- Zero build step: `npm install && npm start`, or `node bin/bloomdisk.js` (`bloomdisk` bin included for `npx` once published)

## Security hardening
- Server listens on `127.0.0.1` only
- `Host` header validation blocks DNS-rebinding; foreign `Origin` / cross-site `Sec-Fetch-Site` and non-JSON bodies are rejected on mutating endpoints (CSRF)
- Delete/trash targets must be absolute, free of `..` and null bytes; parent symlinks are resolved with `realpath`; protected roots (`/`, `/System`, `/Library`, `/Applications`, `/Users`, `/usr`, `/bin`, `/sbin`, `/etc`, `/var`, home and its parents) and system trees are refused
- All shell-string commands replaced with `execFile`/`execFileSync` argument arrays; AppleScript receives paths as arguments
- Time Machine snapshot names, runtime UUIDs and PIDs are strictly validated (fixes command injection)
- App uninstall restricted to `.app` bundles and per-app `~/Library` folders (previously deleted any path)
- Smart Cleanup "unavailable simulators" no longer falls back to deleting all simulators
- Security headers (`nosniff`, `X-Frame-Options`, no-referrer); `start.sh` only stops a previous *node* process on the port
- Dependencies updated; `npm audit` reports 0 vulnerabilities; unused `open` dependency removed

## Quality
- Test suite on `node:test` (`npm test`): path safety, traversal/symlink escapes, protected paths, request guards and HTTP smoke tests
- GitHub Actions CI: Node 20/22 on Ubuntu and macOS, plus `npm audit --audit-level=high`
