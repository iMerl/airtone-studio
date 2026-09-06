#!/usr/bin/env node
/* eslint-disable no-console */
/* ============================================================
 * AirTone Studio · License Key Generator (CLI)
 * ------------------------------------------------------------
 * 独立脚本，不依赖 monorepo 构建，直接用 Node 运行即可。
 *
 * 核心加密/编码/Payload 逻辑已提取到 ./license-core.mjs
 * （与 Web 端 & apps/api/shared/license.ts 字节级一致）
 *
 * 用法:
 *   node tools/license-keygen/cli.mjs --generate-keypair
 *       一次性：生成 Ed25519 公私钥，输出公钥（贴回代码常量）
 *       + 私钥 PEM（建议保存在 ~/.airtone/license-keygen-private.pem）
 *
 *   node tools/license-keygen/cli.mjs --issue <MACHINE_ID> --private-key <pemPath>
 *       为某个机器码签发永久免费激活码（ATSK-xxxx-...）
 *
 * 私钥一旦打印、保存，请勿进任何仓库！
 * ============================================================ */

import * as fs from "node:fs";
import * as path from "node:path";

import * as core from "./license-core.mjs";
export * from "./license-core.mjs";

const {
  normalizeMachineId,
  formatMachineDisplay,
  generateKeypair,
  extractRawEd25519FromSpki,
  issueLicenseKey,
  verifyLicenseKey,
  computeMachineId,
} = core;

/* ============ CLI 入口 ============ */

function printUsage() {
  console.log(`
AirTone Studio · License Key Generator v1.0

  USAGE:
    node tools/license-keygen/cli.mjs --generate-keypair
    node tools/license-keygen/cli.mjs --issue <MACHINE_ID> --private-key <PEM_PATH>
    node tools/license-keygen/cli.mjs --verify <ATSK-XXXX...> --machine-id <MACHINE_ID> --public-key-hex <HEX>
    node tools/license-keygen/cli.mjs --print-local-machine-id

  EXAMPLE:
    # 1) 一次性生成公私钥：
      node tools/license-keygen/cli.mjs --generate-keypair
      # ⚠️ 私钥保存到  ~/.airtone/license-keygen-private.pem 并打印备份！
      #    把输出的 Public Key Hex 贴回：
      #      apps/api/src/shared/license.ts  → LICENSE_ED25519_PUBLIC_KEY_HEX_PARTS
      #      apps/web/src/constants/license.ts → LICENSE_ED25519_PUBLIC_KEY_HEX_PARTS

    # 2) 用户在微信群里发机器码后，签发永久激活码：
      node tools/license-keygen/cli.mjs \\
        --issue A1B2-C3D4-E5F6-G7H8-I9J0-K1L2 \\
        --private-key ~/.airtone/license-keygen-private.pem
`);
}

function main() {
  const args = process.argv.slice(2);
  const has = (k) => args.includes(k);
  const get = (k) => args.includes(k) ? args[args.indexOf(k) + 1] : undefined;

  if (has("--help") || has("-h") || args.length === 0) {
    printUsage();
    return;
  }

  if (has("--generate-keypair")) {
    const { publicKey, privateKey, publicKeyHex } = generateKeypair();
    const parts = [];
    for (let i = 0; i < publicKeyHex.length; i += 1) parts.push(publicKeyHex[i]);
    const partsLiteral = parts.map((c) => `"${c}"`).join(", ");
    console.log("\n========== Ed25519 Key Pair Generated ==========\n");
    console.log("Public Key (PEM, 保存备用）:");
    console.log(publicKey);
    console.log("Private Key (PEM, 绝密！仅保存在运营同事本地 & 打印备份，永不进代码):");
    console.log(privateKey);
    console.log("Public Key Hex (32 Byte / 64 Hex):");
    console.log("  ", publicKeyHex);
    console.log("\n把上面 publicKeyHex 以字符数组形式写入以下两处常量：");
    console.log("  apps/api/src/shared/license.ts  → PUBLIC_KEY_HEX_PARTS = [" + partsLiteral + "]");
    console.log("  apps/web/src/constants/license.ts → PUBLIC_KEY_HEX_PARTS = [" + partsLiteral + "]");
    console.log("\n⚠️  不要把上面 Private Key PEM 内容贴回任何代码，请另存为 PEM 文件并设置 chmod 600。");
    console.log("💾 建议默认保存路径：~/.airtone/license-keygen-private.pem （配合 --private-key 参数使用）\n");
    return;
  }

  if (has("--print-local-machine-id")) {
    const id = computeMachineId();
    console.log("本地机器码（本机运行 keygen 脚本时所得）：");
    console.log("  normalized: ", id);
    console.log("  display:    ", formatMachineDisplay(id));
    return;
  }

  if (has("--issue")) {
    const machineIdArg = get("--issue");
    const privateKeyPath = get("--private-key");
    if (!machineIdArg || !privateKeyPath) {
      console.error("ERR: --issue 需要同时提供 --private-key <pemPath>。参见 --help。");
      process.exit(1);
    }
    const pem = fs.readFileSync(path.resolve(privateKeyPath), "utf8");
    const result = issueLicenseKey(machineIdArg, pem);
    console.log("\n========== AirTone Studio · 激活码签发成功 ==========\n");
    console.log("  机器码 (Machine ID)   :", result.machineIdDisplay);
    console.log("  签发时间 (issued At)  :", new Date(result.issueAt * 1000).toLocaleString());
    console.log("  授权版本 (Version)    : v" + result.version + " · 永久免费版");
    console.log("\n  ✅ 激活码 (可直接复制粘贴)：");
    console.log("    ", result.licenseKeyDisplay);
    console.log("\n  ✅ 紧凑格式（无分段）：");
    console.log("    ", result.licenseKey);
    console.log("\n请复制激活码，发送给用户填入 AirTone Studio【激活】页面。\n");
    return;
  }

  if (has("--verify")) {
    const key = get("--verify");
    const machineId = get("--machine-id");
    const publicKeyHex = get("--public-key-hex");
    if (!key || !machineId || !publicKeyHex) {
      console.error("ERR: --verify 需要同时提供 --machine-id <ID> 与 --public-key-hex <HEX>。");
      process.exit(1);
    }
    const r = verifyLicenseKey(key, machineId, publicKeyHex);
    console.log("verify:", r);
    process.exit(r.ok ? 0 : 2);
  }

  console.error("未识别的参数，参见 --help。");
  process.exit(1);
}

main();
