#!/usr/bin/env node
// Test runner for category images test
import { spawn } from 'child_process';
import path from 'node:path';

const testFile = path.join('tools', 'test_category_images.mjs');
console.log(`Running: node ${testFile}`);

const child = spawn('node', [testFile], {
  cwd: path.resolve(__dirname),
  stdio: 'inherit'
});

child.on('close', (code) => {
  console.log(`\nTest exited with code: ${code}`);
  process.exit(code);
});

child.on('error', (err) => {
  console.error('Failed to start test:', err);
  process.exit(1);
});