#!/usr/bin/env node
// Check git status and diff of modified files
import { execSync } from 'node:child_process';

try {
  const output = execSync('cd "C:\\Users\\user\\Desktop\\real sokohai\\real-sokohai-complete" && git status', {
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024
  });
  console.log('=== GIT STATUS ===');
  console.log(output);
} catch (e) {
  console.error('Git error:', e.message);
}

try {
  const output = execSync('cd "C:\\Users\\user\\Desktop\\real sokohai\\real-sokohai-complete" && git diff --stat', {
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024
  });
  console.log('=== GIT DIFF STAT ===');
  console.log(output);
} catch (e) {
  console.error('Git diff error:', e.message);
}

try {
  // List modified test files
  const output = execSync('cd "C:\\Users\\user\\Desktop\\real sokohai\\real-sokohai-complete" && git diff --name-only', {
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024
  });
  console.log('=== MODIFIED FILES ===');
  console.log(output);
} catch (e) {
  console.error('Git diff name-only error:', e.message);
}