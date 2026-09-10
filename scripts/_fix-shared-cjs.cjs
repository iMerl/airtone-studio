#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const path = require("node:path");

const DIST = path.resolve(__dirname, "..", "packages", "shared", "dist");

function convertImportAliasToColon(names) {
  return names.split(",").map(raw => {
    const s = raw.trim();
    if (!s) return "";
    const m = s.match(/^(\w+)(?:\s+as\s+(\w+))?$/);
    if (m && m[2]) return `${m[1]}: ${m[2]}`;
    return s;
  }).filter(Boolean).join(", ");
}

const files = fs.readdirSync(DIST).filter(f => f.endsWith(".js") && !f.endsWith(".cjs"));

/* -------------- Minify-aware Post-Pass: 单行紧凑 ESM import/export 无换行时，用全局 regex 归一化 -------------- */
/**
 * tsup minify 常把多条语句压成单行（无 \n 分隔），导致前面基于 ^...$ gm 的正则漏匹配。
 * 这里统一把：
 *   ;import{ A as X, B }from"pkg";    →  ;const {A: X, B} = require("pkg");
 *   );export{ A as X, B as Y };        →  );module.exports = {X:A, Y:B};
 * 即使开头/结尾不严格在行首也能正确替换，并支持同文件内重复出现（去重）。
 */
function applyMinifyAwareEsToCjs(code) {
  const PRE = `(^|;|\\n|\\r|\\})`;
  const S = (pre) => (pre === "}") ? "};" : pre;

  code = code.replace(new RegExp(`${PRE}\\s*import\\s*\\{\\s*([^}]+)\\s*\\}\\s*from\\s*"zod"\\s*;?`, "g"), (_, pre, names) => {
    const out = [];
    for (const raw of names.split(",")) {
      const s = raw.trim();
      if (!s) continue;
      const m = s.match(/^(\w+)(?:\s+as\s+(\w+))?$/);
      if (!m) continue;
      const [orig, local] = m[2] ? [m[1], m[2]] : [m[1], m[1]];
      out.push(orig === local ? orig : `${orig}: ${local}`);
    }
    if (!out.length) return S(pre);
    return `${S(pre)}const { ${out.join(", ")} } = require("zod");`;
  });

  /* 其余模块的通用 named import 转 require（.json/.js 后缀处理 + alias 转换） */
  code = code.replace(new RegExp(`${PRE}\\s*import\\s*\\{\\s*([^}]+)\\s*\\}\\s*from\\s*"([^"]+)"\\s*;?`, "g"), (_, pre, names, from) => {
    const fromResolved = from.endsWith(".js") && !from.includes("node_modules")
      ? from.replace(/\.js$/, ".cjs")
      : from;
    const cjsNames = convertImportAliasToColon(names);
    return `${S(pre)}const { ${cjsNames} } = require("${fromResolved}");`;
  });
  code = code.replace(new RegExp(`${PRE}\\s*import\\s+\\*\\s+as\\s+(\\w+)\\s+from\\s*"([^"]+)"\\s*;?`, "g"), (_, pre, id, from) => {
    const fromResolved = from.endsWith(".js") && !from.includes("node_modules")
      ? from.replace(/\.js$/, ".cjs") : from;
    return `${S(pre)}const ${id} = require("${fromResolved}");`;
  });
  code = code.replace(new RegExp(`${PRE}\\s*import\\s+(\\w+)\\s+from\\s*"([^"]+)"\\s*;?`, "g"), (_, pre, id, from) => {
    const fromResolved = from.endsWith(".js") ? from.replace(/\.js$/, ".cjs") : from;
    return `${S(pre)}const ${id} = require("${fromResolved}");`;
  });

  /* 末尾 export{ A as X, B } → module.exports = {X:A, B}（前缀 } 支持 function xxx{}export{... 无分隔写法） */
  code = code.replace(new RegExp(`${PRE}\\s*export\\s*\\{\\s*([^}]+)\\s*\\}\\s*;?\\s*$`, "g"), (_, pre, names) => {
    const parts = [];
    for (const raw of names.split(",")) {
      const s = raw.trim();
      if (!s) continue;
      const m = s.match(/^(\w+)(?:\s+as\s+(\w+))?$/);
      if (!m) continue;
      const [orig, exportName] = m[2] ? [m[1], m[2]] : [m[1], m[1]];
      parts.push(exportName === orig ? exportName : `${exportName}: ${orig}`);
    }
    if (!parts.length) return S(pre);
    return `${S(pre)}module.exports = { ${parts.join(", ")} };`;
  });

  return code;
}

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
    const cjsNames = convertImportAliasToColon(names);
    return `const { ${cjsNames} } = require("${from.replace(/\.js$/, ".cjs")}");`;
  });
  code = code.replace(/^import\s+\{\s*([^}]+)\s*\}\s+from\s+"([^"]+)";?\s*$/gm, (_, names, from) => {
    const cjsNames = convertImportAliasToColon(names);
    return `const { ${cjsNames} } = require("${from}");`;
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

  /* -------------- Minify-aware 二次归一化：覆盖 tsup 把多行 import/export 压成无换行单行的情况 -------------- */
  code = applyMinifyAwareEsToCjs(code);

  /* 如果末尾残留 export { ... };（比如单行紧接 function xxx{}export{... 无分隔），再做一次 module.exports 兜底转换 */
  const tailExportMatch = code.match(/(;|\n|\r|})\s*export\s*\{\s*([^}]+)\s*\}\s*;?\s*$/);
  if (tailExportMatch) {
    const [, rawSep, names] = tailExportMatch;
    const sep = rawSep === "}" ? "};" : rawSep;
    const parts = [];
    for (const raw of names.split(",")) {
      const s = raw.trim();
      if (!s) continue;
      const m = s.match(/^(\w+)(?:\s+as\s+(\w+))?$/);
      if (!m) continue;
      const [orig, exportName] = m[2] ? [m[1], m[2]] : [m[1], m[1]];
      parts.push(exportName === orig ? exportName : `${exportName}: ${orig}`);
    }
    if (parts.length) {
      code = code.slice(0, code.length - tailExportMatch[0].length) + sep + `module.exports = { ${parts.join(", ")} };`;
    }
  }

  /* 去重：如果同一行/相邻有多个相同 zod require（比如分号分隔两次 const {z:n}=require），只保留第一次出现，后续用变量别名 n=r 等做赋值 */
  code = code.replace(/(;\s*const\s*\{\s*z\s*:\s*(\w+)\s*\}\s*=\s*require\("zod"\)\s*;)+/g, (all) => {
    const locals = [];
    const re = /const\s*\{\s*z\s*:\s*(\w+)\s*\}\s*=\s*require\("zod"\)/g;
    let mm;
    while ((mm = re.exec(all)) !== null) locals.push(mm[1]);
    if (locals.length <= 1) return all;
    const first = locals[0];
    return `; const { z: ${first} } = require("zod");` + locals.slice(1).map(n => ` const ${n} = ${first};`).join(";") + ";";
  });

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
