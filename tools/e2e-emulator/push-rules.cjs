// Loads firestore.rules into the running EMULATOR (demo-sokohai only).
const fs = require('node:fs');
async function main() {
  const content = fs.readFileSync(process.argv[2], 'utf8');
  const response = await fetch('http://127.0.0.1:8085/emulator/v1/projects/demo-sokohai:securityRules', {
    method: 'PUT', redirect: 'error', signal: AbortSignal.timeout(30000),
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ rules: { files: [{ name: 'firestore.rules', content }] } })
  });
  const detail = (await response.text()).slice(0, 300);
  if (!response.ok) throw new Error(`Firestore rules install failed (${response.status}): ${detail}`);
  console.log(`Firestore rules installed (${response.status})`);
}
main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
