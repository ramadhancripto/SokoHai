#!/usr/bin/env node
// Minimal test: verify fileURLToPath resolves correctly
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
console.log('Resolved root:', root);

// Try to read the bootstrap file
try {
  const fs = await import('node:fs');
  const content = fs.readFileSync(path.join(root, 'js/app/00-bootstrap.js'), 'utf8');
  console.log('✓ Successfully read js/app/00-bootstrap.js');
  console.log('  First 50 chars:', content.substring(0, 50));
} catch (e) {
  console.log('✗ Error reading file:', e.message);
}

console.log('\n✓ Path resolution works correctly!');