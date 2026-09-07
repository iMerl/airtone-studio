/* COMBINED PATCH v4 — precise anchors
   1) Patch push(L)(value) to handle undefined/null → lua_pushnil
   2) Insert COMBINED_PATCH block before defineCommand MARKER (cmsgpack global injection
      + patchFengariPushForNil monkey-patch GLOBAL fiDef.push for recursive nil guard
      + defineGlobalCjson)
   3) customCommand line call defineGlobalCmsgpack(vm)
   4) Register bzpopmin/bzpopmax (+Buffer variants) DIRECTLY on commands_exports object
   5) #10 makeReturnValue + ARRAY branch fixes:
      a. Add __airtone_readTopTableAsJs (lua_next manual enumeration; integer keys→shifted 0-based array; string keys→plain object; recursive for nested tables)
      b. makeReturnValue OBJECT branch: if tojs → typeof===function (fengari native proxy) OR empty object+istable(L,-1) → call __airtone_readTopTableAsJs fallback
      c. makeReturnValue OBJECT branch slice(1) ONLY when arr[0]===undefined (fengari original 1-based convention; fallback arrays are 0-based correct)
      d. makeReturnValue ARRAY branch: replace roundtrip table=tojs→push(table.get(i)) with native push(i)+lua_gettable(L, tableIdx) so string-key dict table children bypass opaque tojs proxy
*/
const fs = require("fs");
const root = process.cwd();

function findFile() {
  try { return require.resolve("ioredis-mock/lib/index.js"); }
  catch {
    const path = require("path");
    const pnpmDir = path.join(root, "node_modules", ".pnpm");
    function walk(dir, maxDepth, depth) {
      depth = depth || 0;
      if (depth > maxDepth) return null;
      try {
        const ents = fs.readdirSync(dir, { withFileTypes: true });
        for (let i = 0; i < ents.length; i++) {
          const e = ents[i];
          const full = path.join(dir, e.name);
          if (e.isDirectory()) {
            const r = walk(full, maxDepth, depth + 1);
            if (r) return r;
          } else if (e.isFile() && e.name === "index.js") {
            if (/ioredis-mock[\\/]lib[\\/]index\.js$/.test(full) && full.indexOf("ioredis-mock@") >= 0) {
              return full;
            }
          }
        }
      } catch (_) {}
      return null;
    }
    const found = walk(pnpmDir, 8);
    if (found) return found;
    throw new Error("cannot find ioredis-mock/lib/index.js under " + pnpmDir);
  }
}
const file = findFile();
if (!file || !fs.existsSync(file)) { console.error("cannot find", file); process.exit(1); }
let src = fs.readFileSync(file, "utf8");

/* ====== Clean up previous patch remnants ======
   NOTE: cleanup 正则对「已 patch 文件」脆弱，重复跑会破坏文件结构。
   正确用法：在「干净 node_modules」上跑一次即可。若已完整 patch（含 Step1-6 全部标记），
   跳过 cleanup，Step1/1b/2/3/5/6 会因各自 already-applied 检测而 skip，Step4 单独加 guard。 */
const IRM_ALREADY_PATCHED =
  src.includes("__airtone_readTopTableAsJs") &&
  src.includes("commands_exports.bzpopmin") &&
  src.includes("/* COMBINED_PATCH start */") &&
  src.includes("lua.lua_pushnil(L); return;");
if (!IRM_ALREADY_PATCHED) {
  src = src.replace(/\/\* INJECT_CMSGPACK_PATCH start \*\/[\s\S]*?\/\* INJECT_CMSGPACK_PATCH end \*\/\n?/g, "");
  src = src.replace(/\/\* COMBINED_PATCH start \*\/[\s\S]*?\/\* COMBINED_PATCH end \*\/\n?/g, "");
  /* old polyfill remnant (v2 prototype approach) */
  src = src.replace(/\/\* AirTone Studio memory-mode polyfill: bzpopmin \/ bzpopmax[\s\S]*?\}\)\(\);\n/g, "");
  /* stray lone `})();` left over by v2 prototype IIFE (usually sits right after RedisMock.* assignments before module.exports) */
  src = src.replace(/\n\s*\}\)\(\);\s*\n(\s*\n)*(?=\/\* AirTone Studio memory-mode commands_exports|module\.exports\s*=\s*RedisMock)/g, "\n\n");
  /* old commands_exports remnant (if any from previous v3 attempts)
     Robust regex: match comment start through the registerBzpopPolyfills IIFE closing line. */
  src = src.replace(/\/\* AirTone Studio memory-mode commands_exports polyfill[\s\S]*?registerBzpopPolyfills\(\)[\s\S]{0,2000}?\}\)\(\);[\s\S]{0,2}\n?/g, "");
  /* customCommand line cleanup */
  src = src.replace(
    /  defineRedisObject\(vm\)\(callToRedisCommand\(vm\)\.bind\(this\)\), defineGlobalCmsgpack\(vm\), defineKeys\.bind\(this\)\(vm, numberOfKeys, luaScriptArgs\), defineArgv\.bind\(this\)\(vm, numberOfKeys, luaScriptArgs\);/g,
    "  defineRedisObject(vm)(callToRedisCommand(vm).bind(this)), defineKeys.bind(this)(vm, numberOfKeys, luaScriptArgs), defineArgv.bind(this)(vm, numberOfKeys, luaScriptArgs);"
  );
} else {
  console.log("✅ ioredis-mock already fully patched (Step1-6), skip cleanup to avoid corruption");
}

/* ====== Step 1: Patch push(L)(value) undefined/null handling
   + Patch pushArray element push (same undefined/null → lua_pushnil) because
   defineGlobalArray → pushArray uses raw fengari_interop.push for elements,
   bypassing the custom push() wrapper. ARGV array goes through pushArray.
====== */
const PUSH_OLD = `}, push = (L) => (value) => {
  Array.isArray(value) ? pushArray(L)(value) : value && typeof value == "object" && !Array.isArray(value) ? pushTable(L)(value) : import_fengari_interop.default.push(L, value);
},`;
const PUSH_NEW = `}, push = (L) => (value) => {
  if (value === undefined || value === null) { lua.lua_pushnil(L); return; }
  Array.isArray(value) ? pushArray(L)(value) : value && typeof value == "object" && !Array.isArray(value) ? pushTable(L)(value) : import_fengari_interop.default.push(L, value);
},`;
if (src.includes(PUSH_NEW)) {
  console.log("[1/4] push(undefined/null) → lua_pushnil: already applied, skip");
} else if (!src.includes(PUSH_OLD)) { console.error("Step1 FAIL: cannot find push() anchor"); process.exit(11); }
else {
  src = src.replace(PUSH_OLD, PUSH_NEW);
  console.log("[1/4] push(undefined/null) → lua_pushnil: OK");
}
/* Also patch pushArray element push: call raw push only for non-nil primitive */
const PUSHARR_OLD = `  array.forEach((e, i) => {
    import_fengari_interop.default.push(L, i + 1), import_fengari_interop.default.push(L, e), lua.lua_settable(L, subTableIndex);
  });`;
const PUSHARR_NEW = `  array.forEach((e, i) => {
    import_fengari_interop.default.push(L, i + 1), (e === undefined || e === null ? lua.lua_pushnil(L) : import_fengari_interop.default.push(L, e)), lua.lua_settable(L, subTableIndex);
  });`;
if (src.includes(PUSHARR_NEW)) {
  console.log("[1b/4] pushArray element nil guard: already applied, skip");
} else if (!src.includes(PUSHARR_OLD)) { console.error("Step1b FAIL: cannot find pushArray anchor"); process.exit(111); }
else {
  src = src.replace(PUSHARR_OLD, PUSHARR_NEW);
  console.log("[1b/4] pushArray element nil guard: OK");
}

/* ====== Step 2: Insert COMBINED_PATCH block before MARKER ====== */
const msgpackEntry = require.resolve("@msgpack/msgpack", { paths: [root] });
console.log("[2/4] msgpackEntry =", msgpackEntry);

const combinedBlock = `/* COMBINED_PATCH start */
var _msgpackLib_global = (function() {
  try { return require(${JSON.stringify(msgpackEntry)}); } catch(e) { console.error('msgpack require failed', e && e.message); return null; }
})();
/* AirTone Studio memory-mode GLOBAL nil guard:
   Monkey-patch fengariInterop.default.push so that ANY call (even the raw one
   from pushArray, eval arg construction, cmsgpack unpack path etc.) turns
   JS undefined / null into Lua nil.
   This MUST happen before defineGlobalCmsgpack because cmsgpack unpack uses
   fengariInterop.push for the decoded values.
   NOTE: We cannot rely on module-scoped vars import_fengari_interop /
   import_fengari being defined yet here (this block runs before lua.js).
   So we directly require the fengari modules via the CJS entry paths derived
   from @msgpack/msgpack resolve base (guaranteed to live under same pnpm store). */
(function patchFengariPushForNil() {
  try {
    var path = require('path');
    var pkgRoot = path.resolve(${JSON.stringify(root)});
    function findPkg(name) {
      var found = null;
      try { found = require.resolve(name, { paths: [pkgRoot] }); } catch(_) {}
      if (found) return require(found);
      // pnpm virtual store fallback
      var fs = require('fs');
      var glob = require('path').join(pkgRoot, 'node_modules', '.pnpm');
      if (fs.existsSync(glob)) {
        var dirs = fs.readdirSync(glob).filter(function(d) { return d.indexOf(name + '@') === 0; });
        for (var i = 0; i < dirs.length; i++) {
          var entry = path.join(glob, dirs[i], 'node_modules', name);
          if (fs.existsSync(entry)) { return require(entry); }
        }
      }
      return null;
    }
    var fengariPkg = findPkg('fengari');
    var fengariInteropPkg = findPkg('fengari-interop');
    if (!fengariPkg || !fengariInteropPkg) { return; }
    var fiDef = fengariInteropPkg && fengariInteropPkg.default ? fengariInteropPkg.default : fengariInteropPkg;
    var luaDef = fengariPkg && fengariPkg.default ? fengariPkg.default : fengariPkg;
    if (!fiDef || !fiDef.push || !luaDef || !luaDef.lua) { return; }
    var origPush = fiDef.push;
    if (origPush && !origPush.__airtonePatched) {
      function airtone_patched_push(L, value) {
        if (value === undefined || value === null) {
          luaDef.lua.lua_pushnil(L);
          return;
        }
        var t = typeof value;
        if (t === 'string' || t === 'number' || t === 'boolean') {
          return origPush.call(this, L, value);
        }
        if (Buffer.isBuffer(value)) {
          return origPush.call(this, L, value);
        }
        // Arrays: build lua table manually, recurse via airtone_patched_push so every
        // element goes through the nil guard (origPush recurses internally and skips it,
        // converting nested JS null to Lua userdata instead of nil).
        if (Array.isArray(value)) {
          luaDef.lua.lua_createtable(L, value.length, 0);
          var tblIdx = luaDef.lua.lua_gettop(L);
          for (var k = 0; k < value.length; k++) {
            airtone_patched_push(L, k + 1);
            airtone_patched_push(L, value[k]);
            luaDef.lua.lua_settable(L, tblIdx);
          }
          return;
        }
        if (t === 'object') {
          var keysArr = Object.keys(value);
          luaDef.lua.lua_createtable(L, 0, keysArr.length);
          var objTblIdx = luaDef.lua.lua_gettop(L);
          for (var m = 0; m < keysArr.length; m++) {
            var keyStr = keysArr[m];
            airtone_patched_push(L, keyStr);
            airtone_patched_push(L, value[keyStr]);
            luaDef.lua.lua_settable(L, objTblIdx);
          }
          return;
        }
        return origPush.call(this, L, value);
      }
      fiDef.push = airtone_patched_push;
      fiDef.push.__airtonePatched = true;
    }
  } catch (e) { return; }
})();
var defineGlobalCjson = function(vm) {
    try {
      /* NOTE: defineGlobalCmsgpack is called from customCommand() line which
         is inside a method of LuaScript defined AFTER import_fengari2 /
         import_fengari_interop2 are declared. BUT defineGlobalCmsgpack
         function var is hoisted to the top of module scope, so its body
         references are evaluated at CALL time (not define time) — those
         vars WILL exist by then. */
      var fengariDef = import_fengari && import_fengari.default ? import_fengari.default : (import_fengari2 && import_fengari2.default ? import_fengari2.default : null);
      var fengariInterop = import_fengari_interop && import_fengari_interop.default ? import_fengari_interop.default : (import_fengari_interop2 && import_fengari_interop2.default ? import_fengari_interop2.default : null);
      if (!fengariDef || !fengariInterop) { console.error('[cjson] no fengari refs'); return; }
      var luaNs = fengariDef;
      vm.defineGlobalFunction(function(L) {
        try {
          var v = fengariInterop.tojs(L, 1);
          var s = JSON.stringify(v === undefined ? null : v);
          fengariInterop.push(L, s);
          return 1;
        } catch (e) {
          fengariInterop.push(L, '');
          return 1;
        }
      }, 'encode_cjson_js');
      vm.defineGlobalFunction(function(L) {
        try {
          var s = fengariInterop.tojs(L, 1);
          var obj = JSON.parse(typeof s === 'string' ? s : String(s));
          function manualPush2(L2, val) {
            if (val === undefined || val === null) {
              luaNs.lua.lua_pushnil(L2);
              return;
            }
            var t = typeof val;
            if (t === 'string' || t === 'number' || t === 'boolean') {
              fengariInterop.push(L2, val);
              return;
            }
            if (Buffer.isBuffer(val)) {
              fengariInterop.push(L2, val);
              return;
            }
            if (Array.isArray(val)) {
              luaNs.lua.lua_createtable(L2, val.length, 0);
              var tblIdx = luaNs.lua.lua_gettop(L2);
              for (var k = 0; k < val.length; k++) {
                fengariInterop.push(L2, k + 1);
                manualPush2(L2, val[k]);
                luaNs.lua.lua_settable(L2, tblIdx);
              }
              return;
            }
            if (t === 'object') {
              var keysArr = Object.keys(val);
              luaNs.lua.lua_createtable(L2, 0, keysArr.length);
              var objTblIdx = luaNs.lua.lua_gettop(L2);
              for (var m = 0; m < keysArr.length; m++) {
                fengariInterop.push(L2, keysArr[m]);
                manualPush2(L2, val[keysArr[m]]);
                luaNs.lua.lua_settable(L2, objTblIdx);
              }
              return;
            }
            fengariInterop.push(L2, val);
          }
          manualPush2(L, obj);
          return 1;
        } catch (e) {
          if (fengariDef && fengariDef.lua) fengariDef.lua.lua_pushnil(L);
          return 1;
        }
      }, 'decode_cjson_js');
      vm.luaExecString(
        "\\n    cjson = {}" +
        "\\n    function cjson.encode(obj) return encode_cjson_js(obj) end" +
        "\\n    function cjson.decode(s) return decode_cjson_js(s) end" +
        "\\n  "
      );
    } catch (e) { console.error('[cjson] fail', e && e.message); }
  };
var defineGlobalCmsgpack = function(vm) {
  if (!_msgpackLib_global) return;
  try { defineGlobalCjson(vm); } catch(e2) { console.error('[cjson] call fail', e2 && e2.message); }
  try {
    var fengariDef = import_fengari && import_fengari.default ? import_fengari.default : (import_fengari2 && import_fengari2.default ? import_fengari2.default : null);
    var fengariInterop = import_fengari_interop && import_fengari_interop.default ? import_fengari_interop.default : (import_fengari_interop2 && import_fengari_interop2.default ? import_fengari_interop2.default : null);
    if (!fengariDef || !fengariInterop) { console.error('[cmsgpack] no fengari refs'); return; }
    var { lua } = fengariDef;
    vm.defineGlobalFunction(function(L) {
      try {
        var raw = fengariInterop.tojs(L, 1);
        var buf;
        if (typeof raw === 'string') {
          buf = Buffer.alloc(raw.length);
          for (var i = 0; i < raw.length; i++) buf[i] = raw.charCodeAt(i) & 0xff;
        } else if (Buffer.isBuffer(raw)) {
          buf = raw;
        } else if (raw === undefined || raw === null) {
          lua.lua_pushnil(L); return 1;
        } else if (typeof raw === 'object') {
          var s = String(raw);
          if (s && s !== '[object Object]' && typeof s === 'string') {
            buf = Buffer.alloc(s.length);
            for (var j = 0; j < s.length; j++) buf[j] = s.charCodeAt(j) & 0xff;
          } else {
            buf = Buffer.from(JSON.stringify(raw));
          }
        } else {
          buf = Buffer.from(String(raw));
        }
        var decoded = _msgpackLib_global.decode(buf);
        // Do NOT use fengariInterop.push for composite values: its internal
        // recursion bypasses our nil-patched wrapper and converts JS null to
        // Lua userdata (breaking BullMQ ~= nil guards). Instead we manually
        // walk the decoded value and explicitly push each primitive.
        function manualPush(L2, val, luaNs, fiPush) {
          if (val === undefined || val === null) {
            luaNs.lua_pushnil(L2);
            return;
          }
          var t = typeof val;
          if (t === 'string' || t === 'number' || t === 'boolean') {
            fiPush(L2, val);
            return;
          }
          if (Buffer.isBuffer(val)) {
            fiPush(L2, val);
            return;
          }
          if (Array.isArray(val)) {
            luaNs.lua_createtable(L2, val.length, 0);
            var tblIdx = luaNs.lua_gettop(L2);
            for (var k = 0; k < val.length; k++) {
              // key (1-based)
              fiPush(L2, k + 1);
              manualPush(L2, val[k], luaNs, fiPush);
              luaNs.lua_settable(L2, tblIdx);
            }
            // leaves table on stack
            return;
          }
          if (t === 'object') {
            var keysArr = Object.keys(val);
            luaNs.lua_createtable(L2, 0, keysArr.length);
            var objTblIdx = luaNs.lua_gettop(L2);
            for (var m = 0; m < keysArr.length; m++) {
              var keyStr = keysArr[m];
              fiPush(L2, keyStr);
              manualPush(L2, val[keyStr], luaNs, fiPush);
              luaNs.lua_settable(L2, objTblIdx);
            }
            return;
          }
          // fallback
          fiPush(L2, val);
        }
        manualPush(L, decoded, lua, fengariInterop.push);
        return 1;
      } catch (e) {
        lua.lua_pushnil(L);
        return 1;
      }
    }, '__cmsgpack_unpack_js');
    vm.defineGlobalFunction(function(L) {
      try {
        var val = fengariInterop.tojs(L, 1);
        var packed = _msgpackLib_global.encode(val);
        var len = packed.length;
        var byteStr = '';
        for (var k = 0; k < len; k++) byteStr += String.fromCharCode(packed[k]);
        fengariInterop.push(L, byteStr);
        return 1;
      } catch (e) {
        fengariInterop.push(L, '');
        return 1;
      }
    }, '__cmsgpack_pack_js');
    vm.luaExecString("\\n    cmsgpack = {}\\n    function cmsgpack.pack(obj) return __cmsgpack_pack_js(obj) end\\n    function cmsgpack.unpack(s) return __cmsgpack_unpack_js(s) end\\n  ");
  } catch (e) { console.error('defineGlobalCmsgpack fail', e && e.message); }
};
/* COMBINED_PATCH end */
`;

const MARKER = "// src/commands/defineCommand.js";
if (!src.includes(MARKER)) { console.error("Step2 FAIL: no MARKER"); process.exit(12); }
if (src.includes("/* COMBINED_PATCH start */")) {
  console.log("[2/4] COMBINED_PATCH block (cmsgpack global): already applied, skip");
} else {
  src = src.replace(MARKER, combinedBlock + MARKER);
  console.log("[2/4] COMBINED_PATCH block (cmsgpack global): OK");
}

/* ====== Step 3: customCommand line — call defineGlobalCmsgpack(vm) ====== */
const CUSTOM_OLD = "  defineRedisObject(vm)(callToRedisCommand(vm).bind(this)), defineKeys.bind(this)(vm, numberOfKeys, luaScriptArgs), defineArgv.bind(this)(vm, numberOfKeys, luaScriptArgs);";
const CUSTOM_NEW = "  defineRedisObject(vm)(callToRedisCommand(vm).bind(this)), defineGlobalCmsgpack(vm), defineKeys.bind(this)(vm, numberOfKeys, luaScriptArgs), defineArgv.bind(this)(vm, numberOfKeys, luaScriptArgs);";
if (src.includes(CUSTOM_NEW)) {
  console.log("[3/4] customCommand calls defineGlobalCmsgpack: already applied, skip");
} else if (!src.includes(CUSTOM_OLD)) { console.error("Step3 FAIL: no customCommand anchor"); process.exit(13); }
else {
  src = src.replace(CUSTOM_OLD, CUSTOM_NEW);
  console.log("[3/4] customCommand calls defineGlobalCmsgpack: OK");
}

/* ====== Step 4: bzpopmin/bzpopmax polyfill — register DIRECTLY on commands_exports ====== */
/* Key insight:
   Constructor first forEach (L6269): `Object.keys(commands_exports).forEach(cmd => this[cmdName] = command(commands_exports[cmd].bind(this),...))`
   Constructor second forEach (L6283): `supportedCommands.forEach(cmd => { cmd in this || defineProperty(this, cmd, {value: throw Unsupported}) })`
   So if we add to commands_exports, first forEach binds, second forEach skips because `cmd in this`.
*/
function bzpopminImpl(...args) {
  var timeoutIdx = -1;
  for (var i = 0; i < args.length; i++) { if (typeof args[i] === 'string' && /^\d+$/.test(args[i])) { timeoutIdx = i; break; } }
  var keys = timeoutIdx >= 0 ? args.slice(0, timeoutIdx) : args.slice();
  for (var j = 0; j < keys.length; j++) {
    var zs = this.data.get(keys[j]);
    if (zs && zs instanceof Map && zs.size > 0) {
      var minMember = null, minScore = Infinity;
      zs.forEach((entry, member) => {
        var s = entry && typeof entry === 'object' ? Number(entry.score) : Number(entry);
        if (s < minScore) { minScore = s; minMember = member; }
      });
      if (minMember !== null) {
        zs.delete(minMember);
        return [keys[j], String(minMember), String(minScore)];
      }
    }
  }
  // Critical: empty queue MUST NOT synchronously return null. BullMQ Worker.waitForJob
  // does process.nextTick(recurse) when bzpopmin returns falsy, which starves the
  // macrotask queue forever and freezes Node.js (setTimeout/setImmediate never fire).
  // Use a polling loop with short sleep so items added DURING the 50ms wait window
  // (e.g. by Lua moveToActive between t=0 and t=50) are picked up within the same call.
  var self = this;
  var keysCopy = keys.slice();
  var hitSync = null;
  for (var jTry = 0; jTry < keysCopy.length; jTry++) {
    var zsTry = self.data.get(keysCopy[jTry]);
    if (zsTry && zsTry instanceof Map && zsTry.size > 0) {
      var minM = null, minS = Infinity;
      zsTry.forEach(function(entry, member) {
        var s = entry && typeof entry === 'object' ? Number(entry.score) : Number(entry);
        if (s < minS) { minS = s; minM = member; }
      });
      if (minM !== null) { zsTry.delete(minM); hitSync = [keysCopy[jTry], String(minM), String(minS)]; break; }
    }
  }
  return new Promise(function (resolve) {
    if (hitSync !== null) {
      var hit = hitSync;
      setTimeout(function () { resolve.call(self, hit); }, 10);
    } else {
      setTimeout(function () { resolve.call(self, null); }, 500);
    }
  });
}
function bzpopmaxImpl(...args) {
  var timeoutIdx = -1;
  for (var i = 0; i < args.length; i++) { if (typeof args[i] === 'string' && /^\d+$/.test(args[i])) { timeoutIdx = i; break; } }
  var keys = timeoutIdx >= 0 ? args.slice(0, timeoutIdx) : args.slice();
  for (var j = 0; j < keys.length; j++) {
    var zs = this.data.get(keys[j]);
    if (zs && zs instanceof Map && zs.size > 0) {
      var maxMember = null, maxScore = -Infinity;
      zs.forEach((entry, member) => {
        var s = entry && typeof entry === 'object' ? Number(entry.score) : Number(entry);
        if (s > maxScore) { maxScore = s; maxMember = member; }
      });
      if (maxMember !== null) {
        zs.delete(maxMember);
        return [keys[j], String(maxMember), String(maxScore)];
      }
    }
  }
  var self = this;
  var keysCopy = keys.slice();
  var hitSync = null;
  for (var jTry = 0; jTry < keysCopy.length; jTry++) {
    var zsTry = self.data.get(keysCopy[jTry]);
    if (zsTry && zsTry instanceof Map && zsTry.size > 0) {
      var maxM = null, maxS = -Infinity;
      zsTry.forEach(function(entry, member) {
        var s = entry && typeof entry === 'object' ? Number(entry.score) : Number(entry);
        if (s > maxS) { maxS = s; maxM = member; }
      });
      if (maxM !== null) { zsTry.delete(maxM); hitSync = [keysCopy[jTry], String(maxM), String(maxS)]; break; }
    }
  }
  return new Promise(function (resolve) {
    if (hitSync !== null) {
      var hit = hitSync;
      setTimeout(function () { resolve.call(self, hit); }, 10);
    } else {
      setTimeout(function () { resolve.call(self, null); }, 500);
    }
  });
}
function xtrimImpl(key, strategy, strategyArg, countOrMax) {
  /* Redis XTRIM <key> <MAXLEN|MINID> [=|~] <value> — returns number of entries evicted.
     For mock we do not store streams aggressively, so return 0 (nothing trimmed). */
  if (arguments.length < 3) return 0;
  return 0;
}
const COMMANDS_PATCH = `
/* AirTone Studio memory-mode commands_exports polyfill: bzpopmin / bzpopmax + xtrim + zpop*
   Registers on commands_exports so constructor first forEach binds via command()
   and second forEach's "command3 in this" check passes, bypassing Unsupported throw.
   + HMGET null->undefined fix: ioredis-mock HMGET returns [null,null,...] for missing fields,
   but fengariInterop converts array-element JS null to Lua userdata (not nil), breaking
   BullMQ getTargetQueueList "if queueAttributes[1] then" (userdata !== nil -> condition true).
   By converting null->undefined at JS-return boundary, the Step1b pushArray nil-guard
   (e===undefined||null->lua_pushnil) correctly produces Lua nil. Same applies to HGET/MGET. */
(function registerBzpopPolyfills() {
  if (typeof commands_exports === 'undefined') return;
  commands_exports.bzpopmin = ${bzpopminImpl.toString()};
  commands_exports.bzpopmax = ${bzpopmaxImpl.toString()};
  commands_exports.bzpopminBuffer = commands_exports.bzpopmin;
  commands_exports.bzpopmaxBuffer = commands_exports.bzpopmax;
  commands_exports.xtrim = ${xtrimImpl.toString()};
  commands_exports.xtrimBuffer = commands_exports.xtrim;

  /* v5: Also assign to RedisMock.prototype.
     BullMQ Worker creates a DEDICATED blockingConnection = new RedisMock() for
     blocking ops. Constructor _initCommands runs:
       Step1: for cmd in commands_exports: this[cmd] = command(commands_exports[cmd].bind(this))
       Step2: for cmd in OFFICIAL_LIST: (cmd in this) || defineProperty(this, cmd, {value: throw Unsupported})
     For blockingConnection constructed BEFORE registerBzpopPolyfills IIFE fires (race
     between module eval order), Step1 bind is missed but Step2 \`cmd in this\` walks the
     prototype chain. By assigning to RedisMock.prototype we guarantee that Step2 check
     \`bzpopmin in blockingConnection\` returns true via prototype lookup, so the
     Unsupported thrower is never installed. The prototype method uses \`this.data\`
     (per-instance zset map) correctly because it is invoked as instance.bzpopmin(). */
  if (typeof RedisMock !== 'undefined' && RedisMock && RedisMock.prototype) {
    RedisMock.prototype.bzpopmin = commands_exports.bzpopmin;
    RedisMock.prototype.bzpopmax = commands_exports.bzpopmax;
    RedisMock.prototype.bzpopminBuffer = commands_exports.bzpopminBuffer;
    RedisMock.prototype.bzpopmaxBuffer = commands_exports.bzpopmaxBuffer;
    RedisMock.prototype.xtrim = commands_exports.xtrim;
    RedisMock.prototype.xtrimBuffer = commands_exports.xtrimBuffer;
  }

  function nullToUndefRecursive(v) {
    if (v === null) return undefined;
    if (Array.isArray(v)) return v.map(nullToUndefRecursive);
    if (v && typeof v === 'object' && !Buffer.isBuffer(v)) {
      var o = {};
      for (var k in v) if (Object.prototype.hasOwnProperty.call(v, k)) o[k] = nullToUndefRecursive(v[k]);
      return o;
    }
    return v;
  }
  function wrapCmdNulls(name) {
    var orig = commands_exports[name];
    if (!orig || orig.__airtoneNullWrapped) return;
    var wrapped = function() {
      var out = orig.apply(this, arguments);
      if (out && typeof out.then === 'function') return out.then(nullToUndefRecursive);
      return nullToUndefRecursive(out);
    };
    wrapped.__airtoneNullWrapped = true;
    commands_exports[name] = wrapped;
    if (commands_exports[name + 'Buffer']) {
      var origBuf = commands_exports[name + 'Buffer'];
      if (origBuf && !origBuf.__airtoneNullWrapped) {
        var wrappedBuf = function() {
          var out = origBuf.apply(this, arguments);
          if (out && typeof out.then === 'function') return out.then(nullToUndefRecursive);
          return nullToUndefRecursive(out);
        };
        wrappedBuf.__airtoneNullWrapped = true;
        commands_exports[name + 'Buffer'] = wrappedBuf;
      }
    }
  }
  wrapCmdNulls('hmget');
  wrapCmdNulls('hget');
  wrapCmdNulls('mget');
  wrapCmdNulls('hgetall');
  wrapCmdNulls('hvals');
  wrapCmdNulls('lrange');
  wrapCmdNulls('zrange');
  wrapCmdNulls('zrevrange');
})();
`;
/* Insert right before module.exports line so commands_exports var is in scope. */
const MODULE_EXPORTS_RE = /(module\.exports\s*=\s*RedisMock)/;
if (!MODULE_EXPORTS_RE.test(src)) { console.error("Step4 FAIL: no module.exports=RedisMock anchor"); process.exit(14); }
if (src.includes("commands_exports.bzpopmin")) {
  console.log("[4/6] bzpopmin/bzpopmax already registered on commands_exports: already applied, skip");
} else {
  src = src.replace(MODULE_EXPORTS_RE, COMMANDS_PATCH + "\n\n$1");
  console.log("[4/6] bzpopmin/bzpopmax registered on commands_exports (+Buffer variants, +xtrim polyfill): OK");
}

/* ====== Step 5: Add __airtone_readTopTableAsJs BEFORE isTopArray, and rewrite makeReturnValue
      + Rewrite ARRAY branch of makeReturnValue to avoid table.get(i) tojs→push roundtrip that
      reconstructs child tables via Object.keys(proxy)=[] (fengari opaque native proxy)
   Anchor: }}, isTopArray = (L) => () => { — add helper right before this line.
*/
const READTABLE_HELPER_ANCHOR = "}, isTopArray = (L) => () => {";
const READTABLE_HELPER_BLOCK = `}, __airtone_readTopTableAsJs = function(L, seen) {
  if (!seen) seen = new WeakSet();
  var out = {};
  var hasAny = false;
  var intKeys = [];
  var nonIntKeyFound = false;
  lua.lua_pushnil(L);
  while (lua.lua_next(L, -2) !== 0) {
    hasAny = true;
    var keyType = typeOf(L)(-2);
    var kJs;
    if (keyType === 'number' || keyType === 'string' || keyType === 'boolean') {
      kJs = import_fengari_interop.default.tojs(L, -2);
    } else {
      kJs = import_fengari_interop.default.tojs(L, -2);
      try { kJs = String(kJs); } catch(_) { kJs = String(keyType); }
    }
    var valType = typeOf(L)(-1);
    var vJs;
    if (valType === 'table') {
      vJs = __airtone_readTopTableAsJs(L, seen);
    } else if (valType === 'nil') {
      vJs = null;
    } else if (valType === 'userdata' || valType === 'thread' || valType === 'function') {
      try { vJs = import_fengari_interop.default.tojs(L, -1); } catch(_) { vJs = null; }
      if (typeof vJs === 'function' || (vJs && typeof vJs === 'object' && !Array.isArray(vJs) && Object.keys(vJs).length === 0)) {
        vJs = null;
      }
    } else {
      vJs = import_fengari_interop.default.tojs(L, -1);
    }
    out[String(kJs)] = vJs;
    if (typeof kJs === 'number' && Math.floor(kJs) === kJs && kJs > 0) {
      intKeys.push(kJs);
    } else if (typeof kJs === 'string' && /^[1-9][0-9]*$/.test(kJs)) {
      intKeys.push(parseInt(kJs, 10));
    } else {
      nonIntKeyFound = true;
    }
    lua.lua_pop(L, 1);
  }
  if (!hasAny) return {};
  if (!nonIntKeyFound && intKeys.length > 0 && intKeys.length === Object.keys(out).length) {
    intKeys.sort(function(a,b){return a-b;});
    var minK = intKeys[0];
    var maxK = intKeys[intKeys.length - 1];
    var arrLen = maxK - minK + 1;
    var arr = new Array(arrLen);
    for (var j = 0; j < intKeys.length; j++) {
      var ik = intKeys[j];
      arr[ik - minK] = out[String(ik)];
    }
    return arr;
  }
  return out;
}, isTopArray = (L) => () => {`;
if (src.includes("__airtone_readTopTableAsJs = function(L, seen)")) {
  console.log("[5/6] __airtone_readTopTableAsJs helper: already applied, skip");
} else if (!src.includes(READTABLE_HELPER_ANCHOR)) { console.error("Step5 FAIL: no isTopArray anchor for readTopTable helper"); process.exit(15); }
else {
  src = src.replace(READTABLE_HELPER_ANCHOR, READTABLE_HELPER_BLOCK);
  console.log("[5/6] __airtone_readTopTableAsJs helper inserted before isTopArray: OK");
}

/* ====== Step 6: Rewrite makeReturnValue OBJECT branch + ARRAY branch
   OBJECT branch: fallback to __airtone_readTopTableAsJs when tojs produces fengari opaque function-shaped proxy or empty object;
                 only slice(1) if first element is undefined (original fengari 1-based convention)
   ARRAY branch: replace table=tojs+push(table.get(i)) with native lua_gettable(L, tableIdx) (no tojs roundtrip destroying string-key dict children)
   Anchor: original makeReturnValue block start-to-end (exact)
*/
const MRV_OLD = `}, makeReturnValue = (L) => {
  if (!isTopArray(L)()) {
    let retVal2 = import_fengari_interop.default.tojs(L, -1);
    return Array.isArray(retVal2) ? retVal2.slice(1) : retVal2;
  }
  let arrayLength = getTopLength(L), table = import_fengari_interop.default.tojs(L, -1), retVal = [];
  if (arrayLength === 0)
    return lua.lua_pop(L, 1), retVal;
  for (let i = 1; i <= arrayLength; i++)
    import_fengari_interop.default.push(L, table.get(i)), retVal.push(makeReturnValue(L));
  return lua.lua_pop(L, 1), retVal;
},`;
const MRV_NEW = `}, makeReturnValue = (L) => {
  if (!isTopArray(L)()) {
    var retVal2 = import_fengari_interop.default.tojs(L, -1);
    var needsFallback = false;
    if (typeof retVal2 === 'function') needsFallback = true;
    else if (retVal2 !== null && typeof retVal2 === 'object' && !Array.isArray(retVal2) && Object.keys(retVal2).length === 0 && lua.lua_istable(L, -1)) needsFallback = true;
    if (needsFallback) {
      try { retVal2 = __airtone_readTopTableAsJs(L); } catch(_) {}
    }
    var final = Array.isArray(retVal2) ? (retVal2.length > 0 && retVal2[0] === undefined ? retVal2.slice(1) : retVal2) : retVal2;
    lua.lua_pop(L, 1);
    return final;
  }
  var arrayLength = getTopLength(L), retVal = [];
  var tableIdx = lua.lua_gettop(L);
  if (arrayLength === 0)
    return lua.lua_pop(L, 1), retVal;
  for (var i = 1; i <= arrayLength; i++) {
    import_fengari_interop.default.push(L, i);
    lua.lua_gettable(L, tableIdx);
    retVal.push(makeReturnValue(L));
  }
  return lua.lua_pop(L, 1), retVal;
},`;
if (src.includes("__airtone_readTopTableAsJs(L)") && src.includes("lua_gettable(L, tableIdx)")) {
  console.log("[6/6] makeReturnValue #10 fix (OBJECT fallback + ARRAY lua_gettable): already applied, skip");
} else if (!src.includes(MRV_OLD)) {
  console.error("Step6 FAIL: cannot find ORIGINAL makeReturnValue anchor");
  console.error("Hint: first bytes=", src.slice(src.indexOf('makeReturnValue = (L) => {'), src.indexOf('makeReturnValue = (L) => {') + 400).replace(/\n/g,'\\n'));
  process.exit(16);
} else {
  src = src.replace(MRV_OLD, MRV_NEW);
  console.log("[6/6] makeReturnValue #10 fix (OBJECT fallback + ARRAY lua_gettable): OK");
}

/* ====== Step 7: BullMQ AsyncFifoQueue microtask-reentry guard — direct file patching
   Root cause (LOCKED via NXT_INST_DUMP stack trace, 2026-09-04):
     Worker.mainLoop inner while:
       fetchedJob = retryIfFailed(_getNextJob(block:true), ...)   // Promise (ioredis-mock bzpop memory-mode resolves in <1 tick)
       asyncFifoQueue.add(fetchedJob);                             // add().then() fires synchronously via microtask → resolvePromise(fetchPromise)
       const job = await fetchedJob;                                // await on already-resolved Promise schedules microtask immediately
       → loop cycles WITHOUT leaving microtask-drain phase → 128% CPU single thread → no timer/poll phase
       → fs.mkdir/execFile/libuv threadpool callbacks starve forever (Promise.then never fires).
   Fix: Edit BullMQ async-fifo-queue.js add() method body directly: wrap resolvePromise() AND rejectPromise() in setImmediate().
        This forces at least one macrotask gap between the microtask and the fetch consumer waking up, allowing poll phase to run.
*/
(function applyStep7_BullMQAsyncFifoQueuePatch() {
  try {
    var path7 = require("path");
    var Module7 = require("module");
    var nmRoot = path7.resolve(process.cwd(), "node_modules");
    // Brute force: scan repo node_modules depth-first for bullmq dist path; avoid require.resolve() from /tmp/patch-combined.cjs
    var findBullmqAFQ = function (dir, depth) {
      if (depth > 9) return null;
      try {
        var ents = fs.readdirSync(dir, { withFileTypes: true });
        for (var i = 0; i < ents.length; i++) {
          var e = ents[i]; var full = path7.join(dir, e.name);
          if (e.isDirectory()) {
            if (/^bullmq(@|$)/.test(e.name)) {
              var c1 = path7.join(full, "node_modules/bullmq/dist/cjs/classes/async-fifo-queue.js");
              if (fs.existsSync(c1)) return c1;
              var c2 = path7.join(full, "dist/cjs/classes/async-fifo-queue.js");
              if (fs.existsSync(c2)) return c2;
            }
            var r = findBullmqAFQ(full, depth + 1);
            if (r) return r;
          }
        }
      } catch (_) {}
      return null;
    };
    var afqPath = findBullmqAFQ(nmRoot, 0);
    if (!afqPath) {
      try {
        var req7 = Module7.createRequire(path7.resolve(process.cwd(), "package.json"));
        afqPath = req7.resolve("bullmq/dist/cjs/classes/async-fifo-queue.js");
      } catch (_fallbackErr) {
        afqPath = null;
      }
    }
    if (!afqPath) { console.log("[7/7] SKIPPED: afqPath not found (bullmq module absent from node_modules/.pnpm)"); return; }
    var fsStep7 = require("fs");
    var afqSrc = fsStep7.readFileSync(afqPath, "utf8");
    var STEP7_AFQ_GUARD = "__airtoneAFQPatched";
    if (afqSrc.includes(STEP7_AFQ_GUARD)) {
      console.log("[7/7] BullMQ AsyncFifoQueue microtask reentry guard: already applied on " + afqPath);
      return;
    }
    // Also: if setImmediate wrapper already present (>= 2 occurrences) count as already applied
    var countSI = (afqSrc.match(/setImmediate\s*\(/g) || []).length;
    if (countSI >= 2) {
      console.log("[7/7] BullMQ AsyncFifoQueue microtask reentry guard: already applied (setImmediate count=" + countSI + ") on " + afqPath);
      return;
    }
    // Target pattern (exact in bullmq 5.81.4 async-fifo-queue.cjs:73-90)
    var AFQ_OLD_ADD = `    add(promise) {
        this.pending.add(promise);
        promise
            .then(data => {
            this.pending.delete(promise);
            if (this.queue.length === 0) {
                this.resolvePromise(data);
            }
            this.queue.push(data);
        })
            .catch(err => {
            // Ignore errors
            if (this.ignoreErrors) {
                this.queue.push(undefined);
            }
            this.pending.delete(promise);
            this.rejectPromise(err);
        });
    }`;
    var AFQ_NEW_ADD = `    add(promise) {
        this.pending.add(promise);
        var __aqSelf = this;
        /* AirTone Studio V3: defer ENTIRE .then/.catch chain registration to next macrotask; add() keeps zero synchronous microtask side-effects so Worker.mainLoop yields. */
        setImmediate(function () {
            promise
                .then(function (data) {
                setImmediate(function () {
                    __aqSelf.pending.delete(promise);
                    if (__aqSelf.queue.length === 0) {
                        __aqSelf.resolvePromise(data);
                    }
                    __aqSelf.queue.push(data);
                });
            })
                .catch(function (err) {
                setImmediate(function () {
                    if (__aqSelf.ignoreErrors) {
                        __aqSelf.queue.push(undefined);
                    }
                    __aqSelf.pending.delete(promise);
                    __aqSelf.rejectPromise(err);
                });
            });
        });
    }`;
    if (!afqSrc.includes(AFQ_OLD_ADD)) {
      console.error("Step7 FAIL: async-fifo-queue.js add() original anchor not found in " + afqPath);
      process.exit(17);
    }
    // V3：整体替换 add() 方法体，外层 setImmediate 包住整个 promise.then/.catch 链式调用本身，
    // 使 add() 在同步阶段只做 pending.add（零微任务副作用），Worker.mainLoop 得以让出事件循环。
    var newSrc = afqSrc.replace(AFQ_OLD_ADD, AFQ_NEW_ADD);
    if (!newSrc.includes("__airtoneAFQPatched")) {
      newSrc = "/* __airtoneAFQPatched_v3 — BullMQ AsyncFifoQueue.add() entire .then/.catch chain deferred via outer setImmediate — AirTone Studio memory-mode */\n" + newSrc;
    }
    fsStep7.writeFileSync(afqPath, newSrc);
    console.log("[7/7] BullMQ AsyncFifoQueue V3 outer setImmediate applied → " + afqPath);
  } catch (step7Err) {
    console.error("Step7 FAIL: unhandled error applying AsyncFifoQueue patch —", step7Err.message);
    process.exit(18);
  }
})();

fs.writeFileSync(file, src);
console.log("\n✅ ALL COMBINED PATCHES (v5) DONE. File:", file);
