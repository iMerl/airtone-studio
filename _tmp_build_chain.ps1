$ErrorActionPreference = 'Stop'
Set-Location 'D:\workplace\airtone-studio'
# Step1 shared tsup
Set-Location packages/shared
$tsup = node -e "process.stdout.write(require.resolve('tsup/dist/cli-default.js'))"
Write-Host "tsup=$tsup"
node $tsup src/index.ts --format cjs,esm --dts --clean --minify
Set-Location ../..
# Step2 CJS wrapper
node scripts/_fix-shared-cjs.cjs
# Step3 verify no ESM in index.cjs
node -e "
const fs = require('fs');
const c = fs.readFileSync('packages/shared/dist/index.cjs','utf8');
const imps = c.match(/\bimport\s*\{[^}]*\}\s*from\s*\"[^\"]*\"/g) || [];
const exps = c.match(/\bexport\s*\{[^}]*\}\s*;?\s*$/g) || c.match(/^export\s*\{/gm) || [];
console.log('ESM import count =', imps.length, (imps.slice(0,3)||[]).join(' | '));
console.log('ESM export count =', exps.length, (typeof exps.slice==='function'? exps.slice(0,3): []).join(' | '));
console.log('First 400 chars:', c.slice(0,400).replace(/\r/g,'').split('\n').slice(0,3).join('\\n'));
const tail = c.slice(-300);
console.log('Last  300 chars:', tail);
// Try require
try {
  Object.keys(require.cache).forEach(k => delete require.cache[k]);
  const m = require('./packages/shared/dist/index.cjs');
  const keys = Object.keys(m).sort();
  console.log('REQUIRE OK, keys count =', keys.length, 'sample=', keys.slice(0,8).join(','));
  if (!('CREATE_LYRICS_BODY_SCHEMA' in m)) { console.log('  ❌ missing CREATE_LYRICS_BODY_SCHEMA'); process.exit(2); }
  const payload = m.LYRICS_PAYLOAD_SCHEMA.parse({ model:'base', language:'auto' });
  console.log('  ✅ LYRICS_PAYLOAD_SCHEMA language=auto parsed:', JSON.stringify({model:payload.model, lang:payload.language}));
} catch (e) { console.log('REQUIRE FAIL:', e.message); process.exit(3); }
"
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
# Step4 apps/api tsc
Set-Location apps/api
$tsc = node -e "process.stdout.write(require.resolve('typescript/bin/tsc'))"
Write-Host "tsc=$tsc"
node $tsc -p tsconfig.build.json
Set-Location ../..
Write-Host "==== BUILD CHAIN DONE ===="
