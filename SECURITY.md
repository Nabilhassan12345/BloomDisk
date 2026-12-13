# Security Policy

BloomDisk is a filesystem tool that can **delete files and folders**. We take security seriously.

## Supported versions

| Version | Supported |
|---------|-----------|
| 1.x     | ✅        |

## Reporting a vulnerability

**Please do not open a public GitHub issue for security vulnerabilities.**

Instead, email the maintainer or open a **private security advisory** on GitHub:

1. Go to the repository → **Security** → **Report a vulnerability**
2. Describe the issue, steps to reproduce, and potential impact

We aim to respond within 72 hours.

## Scope

In scope:

- Unauthorized file deletion outside user intent
- Path traversal allowing deletion outside selected paths
- Command injection via API parameters
- Privilege escalation beyond documented admin prompts

Out of scope:

- macOS permission model limitations (Full Disk Access is required by design)
- User error when confirming permanent delete
- Issues in third-party dependencies (report upstream, but tell us too)

## Safe usage

- BloomDisk runs **locally only** — no data is sent to the cloud.
- The server binds to `127.0.0.1` only and rejects requests with a non-loopback `Host` header (DNS rebinding) or a foreign `Origin` / cross-site fetch on mutating endpoints (CSRF).
- Protected system paths (`/`, `/System`, `/Applications`, your home root and its parents) cannot be deleted via the API; paths must be absolute, free of `..` and null bytes, and parent symlinks are resolved before checking.
- No shell strings are built from request data; external commands run via `execFile` with argument arrays.
- App uninstall only accepts `.app` bundles in `/Applications` / `~/Applications` and per-app folders in `~/Library`.
- Always review items before permanent deletion.
