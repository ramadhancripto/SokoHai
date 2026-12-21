import { execSync } from 'node:child_process';
import { resolve } from 'node:path';

const projectDir = resolve();
const testFile = 'tools/test_store_setup_state.mjs';

console.log(`Running: node ${testFile}`);
try {
  execSync(`node "${resolve(projectDir, testFile)}"`, { cwd: projectDir, encoding: 'utf8', stdio: 'inherit' });
  console.log('  PASS');
} catch (e) {
  console.log('  FAIL (exit code ' + (e.status || 'unknown') + ')');
  process.exit(1);
}