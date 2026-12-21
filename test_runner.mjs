import { execSync } from 'node:child_process';
import { resolve } from 'node:path';

const projectDir = resolve();
console.log(`Project: ${projectDir}`);

const testFiles = [
  'tools/test_store_setup_state.mjs',
  'tools/test_nego_form.mjs',
  'tools/test_negotiation_engine.mjs',
  'tools/test_negotiation_dom.mjs',
];

for (const testFile of testFiles) {
  const fullPath = resolve(projectDir, testFile);
  console.log(`\nRunning: node ${testFile}`);
  try {
    execSync(`node "${fullPath}"`, { cwd: projectDir, encoding: 'utf8', stdio: 'inherit' });
    console.log('  PASS');
  } catch (e) {
    console.log('  FAIL (exit code ' + (e.status || 'unknown') + ')');
    console.log(e.message);
    process.exit(1);
  }
}
console.log('\nAll tests passed!');