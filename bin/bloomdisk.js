#!/usr/bin/env node
'use strict';

const pkg = require('../package.json');

const args = process.argv.slice(2);

if (args.includes('-h') || args.includes('--help')) {
  console.log(`BloomDisk ${pkg.version} — local disk space analyzer

Usage: bloomdisk [options]

Options:
  -p, --port <number>   Port to listen on (default 3847, or $PORT)
      --no-open         Do not open the browser automatically
  -v, --version         Print version
  -h, --help            Show this help

The server only listens on 127.0.0.1.`);
  process.exit(0);
}

if (args.includes('-v') || args.includes('--version')) {
  console.log(pkg.version);
  process.exit(0);
}

let port = Number(process.env.PORT) || 3847;
const portIdx = args.findIndex(a => a === '-p' || a === '--port');
if (portIdx !== -1) {
  port = Number(args[portIdx + 1]);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error('Invalid --port value');
    process.exit(1);
  }
}

const { startServer } = require('../server');
startServer(port, { open: !args.includes('--no-open') && process.env.NO_OPEN !== '1' });
