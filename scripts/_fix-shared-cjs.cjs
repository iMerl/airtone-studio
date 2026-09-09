#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const DIST = path.resolve(__dirname, "..", "packages", "shared", "dist");

const files = fs.readdirSync(DIST).filter(f => f.endsWith(".js") && !f.endsWith(".cjs"));
for (const f of files) {
  const src = path.join(DIST, f);
  const dst = path.join(DIST, f.slice(0, -3) + ".cjs");
  let code = fs.readFileSync(src, "utf8");

  code = code.replace(/^import\s+\*\s+as\s+(\w+)\s+from\s+"([^"]+\.js)";?\s*$/gm, (_, id, from) => {
    return `const ${id} = require("${from.replace(/\.js$/, ".cjs")}");`;
  });
  code = code.replace(/^import\s+\*\s+as\s+(\w+)\s+from\s+"([^"]+)";?\s*$/gm, (_, id, from) => {
    return `const ${id} = require("${from}");`;
  });

  code = code.replace(/^import\s+\{\s*([^}]+)\s*\}\s+from\s+"([^"]+\.js)";?\s*$/gm, (_, names, from) => {
    return `const { ${names} } = require("${from.replace(/\.js$/, ".cjs")}");`;
  });
  code = code.replace(/^import\s+\{\s*([^}]+)\s*\}\s+from\s+"([^"]+)";?\s*$/gm, (_, names, from) => {
    return `const { ${names} } = require("${from}");`;
  });

  code = code.replace(/^import\s+(\w+)\s+from\s+"([^"]+\.json)";?\s*$/gm, (_, id, from) => {
    return `const ${id} = require("${from}");`;
  });

  code = code.replace(/^import\s+(\w+)\s+from\s+"([^"]+\.js)";?\s*$/gm, (_, id, from) => {
    return `const ${id} = require("${from.replace(/\.js$/, ".cjs")}");`;
  });
  code = code.replace(/^import\s+(\w+)\s+from\s+"([^"]+)";?\s*$/gm, (_, id, from) => {
    return `const ${id} = require("${from}");`;
  });

  code = code.replace(/^export\s+\*\s+from\s+"([^"]+\.js)";?\s*$/gm, (_, from) => {
    const cjsName = from.replace(/\.js$/, ".cjs");
    return `Object.assign(exports, require("${cjsName}"));`;
  });

  code = code.replace(/^export\s+\{\s*([^}]+)\s*\}\s+from\s+"([^"]+\.js)";?\s*$/gm, (_, names, from) => {
    const cjsName = from.replace(/\.js$/, ".cjs");
    const parts = names.split(",").map(s => {
      s = s.trim();
      if (!s) return "";
      const m = s.match(/^(\w+)\s+as\s+(\w+)$/);
      if (m) return `exports.${m[2]} = _mod.${m[1]};`;
      return `exports.${s} = _mod.${s};`;
    }).filter(Boolean).join("\n");
    return `const _mod = require("${cjsName}");\n${parts};`;
  });

  // Step: collect exported local ids BEFORE stripping 'export' prefix
  const localExports = [];
  {
    const reVar = /^export\s+(?:const|let)\s+(\w+)\s*=/gm;
    let m;
    while ((m = reVar.exec(code)) !== null) if (!localExports.includes(m[1])) localExports.push(m[1]);
    const reFn = /^export\s+function\s+(\w+)\s*\(/gm;
    while ((m = reFn.exec(code)) !== null) if (!localExports.includes(m[1])) localExports.push(m[1]);
    const reCls = /^export\s+class\s+(\w+)\s*\{/gm;
    while ((m = reCls.exec(code)) !== null) if (!localExports.includes(m[1])) localExports.push(m[1]);
  }

  // Strip 'export' prefix for local declarations (keep local binding so inner references work)
  code = code.replace(/^export\s+const\s+(\w+)\s*=/gm, (_, id) => {
    return `const ${id} = `;
  });
  code = code.replace(/^export\s+let\s+(\w+)\s*=/gm, (_, id) => {
    return `let ${id} = `;
  });
  code = code.replace(/^export\s+function\s+(\w+)\s*\(/gm, (_, id) => {
    return `function ${id}(`;
  });
  code = code.replace(/^export\s+class\s+(\w+)\s*\{/gm, (_, id) => {
    return `class ${id} {`;
  });

  // Local alias: export { A, B as C };
  const aliasRegex = /^export\s*\{\s*([^}]+)\s*\}\s*;?\s*$/gm;
  const aliasAppends = [];
  {
    let tmp;
    while ((tmp = aliasRegex.exec(code)) !== null) {
      const [full, names] = tmp;
      code = code.replace(full, "");
      for (const raw of names.split(",")) {
        const s = raw.trim();
        if (!s) continue;
        const m = s.match(/^(\w+)(?:\s+as\s+(\w+))?$/);
        if (m) {
          const localName = m[1];
          const exportName = m[2] || m[1];
          aliasAppends.push(`exports.${exportName} = ${localName};`);
        }
      }
    }
  }

  const appendParts = [...localExports.map(n => `exports.${n} = ${n};`), ...aliasAppends];
  if (appendParts.length) {
    code = code.replace(/\s*$/, "") + "\n" + appendParts.join("\n") + "\n";
  }

  code = `"use strict";\n` + code;

  fs.writeFileSync(dst, code, "utf8");
  console.log(`  ✅ ${f} -> ${f.slice(0, -3)}.cjs (${Buffer.byteLength(code)} bytes)`);
}

// Also: if index.cjs is a broken ESM export, print its first line to confirm
const idx = path.join(DIST, "index.cjs");
if (fs.existsSync(idx)) {
  const c = fs.readFileSync(idx, "utf8");
  const first = c.split("\n").slice(0, 3).join(" | ");
  console.log(`  ↳ index.cjs first lines: ${first}`);
  if (!c.startsWith('"use strict"')) console.log("  ⚠ index.cjs NOT starting with 'use strict'");
}
console.log(`SHARED_CJS_TRANSFORM_DONE (${files.length} files)`);
