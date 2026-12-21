#!/usr/bin/env node
// Run the canonical local suite on Windows and Unix without shell redirection.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
if (args.length > 1 || (args.length === 1 && args[0] !== '--keep-going')) {
  console.error('Usage: npm test [-- --keep-going]');
  process.exit(2);
}
const keepGoing = args.includes('--keep-going');
const cwd = fileURLToPath(new URL('.', import.meta.url));
const pkg = JSON.parse(readFileSync(new URL('package.json', import.meta.url), 'utf8'));
// The inventory is deliberately limited to repo scripts, plain flags and one
// optional stdout suppression marker. Reject unsupported syntax up front.
const inventory = pkg.scripts['test:inventory'].split(' && ').map((step) => {
  const match = /^(node|python3) (tools\/[\w/.-]+)((?: [\w-]+)*)( > \/dev\/null)?$/.exec(step);
  if (!match) throw new Error(`Unsupported test inventory entry: ${step}`);
  const [, runtime, script, flags, quiet] = match;
  return { runtime, script, flags: flags.trim().split(/ +/).filter(Boolean), quiet: Boolean(quiet) };
});

let passed = 0;
const failures = [];
for (const { runtime, script, flags, quiet } of inventory) {
  const executable = runtime === 'node' ? process.execPath :
    (process.env.SKH_TEST_PYTHON || (process.platform === 'win32' ? 'python' : 'python3'));
  console.log(`\nRunning: ${runtime} ${[script, ...flags].join(' ')}`);
  const result = spawnSync(executable, [script, ...flags], {
    cwd, stdio: quiet ? ['ignore', 'pipe', 'inherit'] : 'inherit', windowsHide: true,
  });
  if (result.status === 0 && !result.error) {
    passed++;
  } else {
    if (quiet && result.stdout?.length) process.stdout.write(result.stdout);
    const failure = `${script}: ${result.error?.message ?? result.signal ?? `exit ${result.status}`}`;
    console.error(`FAIL ${failure}`);
    failures.push(failure);
    if (!keepGoing) break;
  }
}
const skipped = inventory.length - passed - failures.length;
console.log(`\nLocal suite: ${passed} passed, ${failures.length} failed, ${skipped} not run (${inventory.length} total).`);
if (failures.length) console.error(failures.join('\n'));
process.exitCode = failures.length ? 1 : 0;
