#!/usr/bin/env node
/**
 * Wrapper that ensures ELECTRON_RUN_AS_NODE is NOT set before launching electron.
 * Some systems have ELECTRON_RUN_AS_NODE=1 set globally,
 * which breaks require('electron') — it returns a path string instead of the API.
 */
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');

// Resolve the actual electron.exe path (not the .cmd wrapper)
const electronDist = path.join(__dirname, '..', 'node_modules', 'electron', 'dist');
const electronExe = path.join(electronDist, 'electron.exe');

if (!fs.existsSync(electronExe)) {
  console.error('electron.exe not found at:', electronExe);
  process.exit(1);
}

// Create clean env — explicitly delete ELECTRON_RUN_AS_NODE
const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;

const args = process.argv.slice(2);
const child = spawn(electronExe, args, {
  env,
  cwd: path.join(__dirname, '..'),
  stdio: 'inherit',
  windowsHide: false,
});

child.on('close', (code) => process.exit(code ?? 0));
