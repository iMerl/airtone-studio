/* ============================================================
 * AirTone Studio · License Web 前端
 *   原生 ES Module，零依赖，零构建
 * ============================================================ */

/* ---------- 常量 ---------- */
const TOKEN_KEY = "AT_LICENSE_TOKEN";
const REASON_CN = {
  KEY_PREFIX_MISMATCH: "激活码前缀不正确（缺少 ATSK 开头）",
  KEY_TOO_SHORT: "激活码太短（解码后不足）",
  KEY_WRAP_BYTE: "激活码包装字节不匹配（格式版本错误或内容损坏）",
  KEY_BAD_LENGTH: "激活码长度不正确（应为 132 字符紧凑版）",
  PAYLOAD_INVALID: "激活码内容解析失败（版本不匹配或内容被篡改）",
  SIGNATURE_INVALID: "激活码签名校验失败，请确认激活码完整、与发放时一致",
  MACHINE_MISMATCH: "机器码不匹配：该激活码绑定的不是这台电脑，请用户重新复制本机机器码申请",
};

/* ---------- 工具 ---------- */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
function pad2(n) { return String(n).padStart(2, "0"); }
function normalizeToken(t) {
  if (typeof t !== "string") return "";
  return t.replace(/[-\s_]/g, "").toUpperCase();
}
function fmtLocal(unix) {
  const d = new Date(unix * 1000);
  return `${d.getFullYear()}/${pad2(d.getMonth() + 1)}/${pad2(d.getDate())} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
}
function saveToken(token) { localStorage.setItem(TOKEN_KEY, token); }
function loadToken() { return localStorage.getItem(TOKEN_KEY) || ""; }
function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
  try {
    document.cookie = "AT_LICENSE_TOKEN=; Max-Age=0; Path=/; SameSite=Strict";
    document.cookie = "AT_LICENSE_SESS=; Max-Age=0; Path=/; SameSite=Strict; HttpOnly";
  } catch {}
}
async function api(method, path, bodyObj, { raw = false, adminRecheck = false } = {}) {
  const token = loadToken();
  const headers = {
    "X-Requested-With": "XMLHttpRequest",
    "Accept": "application/json",
  };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  let body;
  if (method !== "GET") {
    if (bodyObj instanceof FormData) {
      body = bodyObj; // 让浏览器自动设置 Content-Type + boundary
    } else {
      headers["Content-Type"] = "application/json; charset=utf-8";
      body = JSON.stringify(bodyObj ?? {});
    }
  }
  const r = await fetch(path, { method, headers, body });
  const ct = r.headers.get("Content-Type") || "";
  if (raw) return r;
  if (r.status === 401) {
    clearToken();
    // 关键修复：只有当前确实在主界面才强制切回登录页；避免"登录成功→refreshStatus 瞬时401→又被拉回登录页"的抖动
    if (isAppShown()) showLogin();
    throw new Error("UNAUTHORIZED");
  }
  if (!ct.includes("application/json")) {
    const txt = await r.text();
    throw new Error(`HTTP ${r.status}: ${txt.slice(0, 400)}`);
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok || data.ok === false) {
    const msg = data?.detail || data?.error || `HTTP ${r.status}`;
    const e = new Error(msg);
    e.data = data;
    e.status = r.status;
    throw e;
  }
  return data;
}
async function apiDownload(method, path, filenameHint, bodyObj) {
  // 返回 Blob 触发下载
  const token = loadToken();
  const headers = { "X-Requested-With": "XMLHttpRequest" };
  if (token) headers["Authorization"] = `Bearer ${token}`;
  let body, url = path;
  if (method === "GET") {
    if (bodyObj) {
      const params = new URLSearchParams(bodyObj).toString();
      url += (url.includes("?") ? "&" : "?") + params;
    }
  } else {
    headers["Content-Type"] = "application/json; charset=utf-8";
    body = JSON.stringify(bodyObj ?? {});
  }
  const r = await fetch(url, { method, headers, body });
  if (r.status === 401) {
    clearToken();
    if (isAppShown()) showLogin();
    throw new Error("UNAUTHORIZED");
  }
  if (!r.ok) {
    const txt = await r.text();
    throw new Error(`HTTP ${r.status}: ${txt.slice(0, 400)}`);
  }
  const blob = await r.blob();
  const a = document.createElement("a");
  const disp = r.headers.get("Content-Disposition") || "";
  const m = disp.match(/filename="?([^"]+)"?/);
  const fn = m ? decodeURIComponent(m[1]) : filenameHint;
  a.href = URL.createObjectURL(blob);
  a.download = fn;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
  return fn;
}
function toast(msg, kind = "") {
  const el = document.createElement("div");
  el.className = "toast " + kind;
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => { el.style.opacity = "0"; el.style.transition = "opacity .2s"; }, 2000);
  setTimeout(() => el.remove(), 2300);
}
async function copyText(t) {
  try { await navigator.clipboard.writeText(t); return true; }
  catch {
    const ta = document.createElement("textarea");
    ta.value = t; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select();
    try { document.execCommand("copy"); return true; }
    finally { ta.remove(); }
  }
}
function modal({ title, body, confirmText = "确定", cancelText = "取消", confirmDanger = false } = {}) {
  return new Promise((resolve) => {
    const mask = document.createElement("div");
    mask.className = "modal-mask";
    mask.innerHTML = `
      <div class="modal" role="dialog" aria-modal="true">
        <div class="modal-head">
          <div class="modal-title"></div>
          <button class="modal-close" aria-label="关闭">×</button>
        </div>
        <div class="modal-body"></div>
        <div class="modal-foot">
          <button class="btn btn-ghost" data-act="cancel"></button>
          <button class="btn" data-act="ok"></button>
        </div>
      </div>`;
    $(".modal-title", mask).textContent = title || "";
    $(".modal-body", mask).append(typeof body === "string" ? Object.assign(document.createElement("div"), { innerHTML: body }) : body);
    const btnCancel = $('[data-act="cancel"]', mask);
    btnCancel.textContent = cancelText;
    const btnOk = $('[data-act="ok"]', mask);
    btnOk.textContent = confirmText;
    btnOk.classList.add(confirmDanger ? "btn-danger" : "btn-primary");
    const close = (v) => { mask.remove(); resolve(v); };
    $(".modal-close", mask).onclick = () => close(false);
    btnCancel.onclick = () => close(false);
    btnOk.onclick = () => close(true);
    mask.addEventListener("click", (e) => { if (e.target === mask) close(false); });
    document.getElementById("modal-root").appendChild(mask);
    setTimeout(() => btnOk.focus(), 30);
  });
}

/* ---------- 登录 / 登出 ---------- */
// view-login.hidden = true  + view-app.hidden = false  → 主界面显示
function isAppShown()   { return $("#view-login").hidden === true  && $("#view-app").hidden === false; }
// view-login.hidden = false + view-app.hidden = true   → 登录页显示
function isLoginShown() { return $("#view-login").hidden === false && $("#view-app").hidden === true;  }
function showLogin() {
  $("#view-login").hidden = false;
  $("#view-app").hidden = true;
  $("#login-token").value = "";
  $("#login-token").focus();
  $("#login-error").hidden = true;
}
function showApp() {
  $("#view-login").hidden = true;
  $("#view-app").hidden = false;
  refreshStatus();
  refreshHistory();
}
async function doLogin(token) {
  try {
    const norm = normalizeToken(token);
    const data = await api("POST", "/api/auth/login", { token: norm });
    saveToken(norm);
    $("#login-error").hidden = true;
    showApp();
    toast("登录成功", "ok");
    return true;
  } catch (e) {
    const msg = e?.data?.blocked ? "口令错误 3 次，已被临时拉黑 5 分钟" : (e?.message || "登录失败");
    const fc = e?.data?.failCount;
    $("#login-error").hidden = false;
    $("#login-error").textContent = msg + (fc ? `（已错 ${fc} 次）` : "");
    return false;
  }
}

/* ---------- 状态 / 历史 ---------- */
let _status = null;
async function refreshStatus() {
  try {
    const s = await api("GET", "/api/status");
    _status = s;
    // PEM chip
    const chip = $("#chip-pem");
    const dot = $(".chip-dot", chip);
    const text = $("#chip-text");
    if (s.hasPrivateKey) {
      dot.className = "chip-dot chip-dot-ok";
      const info = s.pemInfo || {};
      text.textContent = `私钥就绪 · ${info.mode || ""} · ${info.size ?? 0}B`;
      chip.title = `路径: ${info.path || ""}\n修改时间: ${info.mtimeISO || ""}`;
    } else {
      dot.className = "chip-dot chip-dot-danger";
      text.textContent = "⚠️ 私钥未就绪（需部署机本机进入【密钥工具】生成或上传）";
    }
    // deploy IPs chip
    const ips = (s.deployIps || []).map((ip) => `http://${ip}:${location.port}`).join(" · ");
    const cips = $("#chip-deploy-ips");
    if (s.deployIps && s.deployIps.length) {
      cips.hidden = false;
      cips.textContent = "🌐 " + (s.deployIps[0] + (s.deployIps.length > 1 ? ` +${s.deployIps.length - 1}` : ""));
      cips.title = `内网访问地址：\n${ips}`;
    } else cips.hidden = true;
    // 密钥工具 Tab 可见性
    const ktTab = $("#tab-keytols-tab");
    if (s.canAccessKeyTools) ktTab.hidden = false;
    else ktTab.hidden = true;
    // 校验 Tab 预填公钥
    if (s.publicKeyHex) {
      $("#v-pubhex").value = s.publicKeyHex;
      $("#v-pubhint").textContent = "已自动预填最近备份 txt 中的公钥 Hex";
      $("#fmt-hex").value = s.publicKeyHex;
    } else {
      $("#v-pubhint").textContent = "请粘贴正式公钥 Hex（从开发或密钥对备份 txt 获取）";
    }
    // 密钥工具状态
    renderKeytoolStatus(s);
  } catch (e) {
    if (e?.message === "UNAUTHORIZED") return;
    toast("加载状态失败：" + e.message, "bad");
  }
}
function renderKeytoolStatus(s) {
  const p = s.pemInfo || {};
  const el = $("#kt-status");
  const rows = [
    ["私钥文件是否存在", s.hasPrivateKey ? '<span style="color:var(--ok)">✅ 存在</span>' : '<span style="color:var(--danger)">❌ 不存在</span>'],
    ["私钥文件路径", `<span class="kt-v">${p.path || "-"}</span>`],
    ["文件大小", `${p.size ?? "-"} B`],
    ["文件权限（类 Unix）", p.mode ? `0o${p.mode}（建议 600）` : "-"],
    ["私钥最近修改时间", p.mtimeISO ? fmtLocal(new Date(p.mtimeISO).getTime() / 1000) : "-"],
    ["最近备份 txt", s.latestBackupTxt ? `<span class="kt-v">${s.latestBackupTxt}</span>` : '<span style="color:var(--text-mute)">尚未找到，请先生成新密钥对或迁移旧备份</span>'],
    ["公钥 Hex（64 位）", s.publicKeyHex ? `<span class="kt-v">${s.publicKeyHex}</span>` : '<span style="color:var(--text-mute)">未检测到</span>'],
    ["本机是否允许进入【密钥工具】", s.canAccessKeyTools ? '<span style="color:var(--ok)">✅ 本机 127.0.0.1，允许</span>' : '<span style="color:var(--danger)">❌ 非本机，禁止（此模块仅限部署机本机操作）</span>'],
  ];
  el.innerHTML = rows.map(([k, v]) => `<div><div class="kt-k">${k}</div><div class="kt-v">${v}</div></div>`).join("");
}
async function refreshHistory() {
  try {
    const d = await api("GET", "/api/history/recent");
    const items = d.items || [];
    $("#hist-count").textContent = String(items.length);
    const tb = $("#hist-body");
    if (items.length === 0) {
      tb.innerHTML = `<tr><td colspan="4" class="empty">暂无记录</td></tr>`;
      return;
    }
    tb.innerHTML = items.map((it) => `<tr>
      <td class="mono">${it.ts ? it.ts.replace("T", " ").replace(/\.\d+Z$/, "") : "-"}</td>
      <td class="mono">${it.sourceIp || "-"}</td>
      <td class="mono" style="color:var(--amber-2)">${it.machineIdDisplay || "-"}</td>
      <td class="mono">…${it.licenseKeyTail8 || "-"}</td>
    </tr>`).join("");
  } catch (e) { if (e.message !== "UNAUTHORIZED") toast("加载历史失败：" + e.message, "bad"); }
}

/* ---------- 签发 ---------- */
function updateMidNorm() {
  const raw = $("#issue-mid").value || "";
  const clean = raw.toUpperCase().replace(/[^A-F0-9]/g, "").slice(0, 24);
  const fmt = clean.length === 24
    ? `${clean.slice(0, 4)}-${clean.slice(4, 8)}-${clean.slice(8, 12)}-${clean.slice(12, 16)}-${clean.slice(16, 20)}-${clean.slice(20, 24)}`
    : (clean || "尚未输入或格式不合法（仅 A-F / 0-9，需 24 位）");
  const el = $("#issue-mid-norm");
  el.textContent = fmt;
  $("#btn-copy-mid").disabled = clean.length !== 24;
}
async function doIssue() {
  const raw = $("#issue-mid").value || "";
  const clean = raw.toUpperCase().replace(/[^A-F0-9]/g, "").slice(0, 24);
  if (clean.length !== 24) {
    $("#issue-error").hidden = false;
    $("#issue-error").textContent = "机器码格式不合法：必须是 24 位 A-F / 0-9";
    return;
  }
  const display = `${clean.slice(0, 4)}-${clean.slice(4, 8)}-${clean.slice(8, 12)}-${clean.slice(12, 16)}-${clean.slice(16, 20)}-${clean.slice(20, 24)}`;
  const ok = await modal({
    title: "确认签发激活码",
    body: `<div class="text-gray" style="margin-bottom:6px;">请再次核对以下机器码是否为用户刚发来的，确认后将立即签发：</div>
           <div class="modal-mid-mono">${display}</div>
           <div class="text-sm text-gray">✅ 签发后会写入审计 CSV（时间、IP、机器码、激活码尾号 8 位）供回溯</div>`,
    confirmText: "确认签发",
    cancelText: "取消",
  });
  if (!ok) return;
  $("#issue-error").hidden = true;
  $("#issue-result").hidden = true;
  try {
    const r = await api("POST", "/api/issue", { machineId: raw, confirm: true });
    $("#issue-r-mid").textContent = r.machineIdDisplay;
    $("#issue-ts").textContent = fmtLocal(r.issueAt);
    $("#issue-r-display").textContent = r.licenseKeyDisplay;
    $("#issue-r-compact").textContent = r.licenseKey;
    $("#issue-result").hidden = false;
    $("#issue-result").scrollIntoView({ behavior: "smooth", block: "center" });
    toast("签发成功，点击「一键复制」发送给用户", "ok");
    refreshHistory();
    refreshStatus();
  } catch (e) {
    $("#issue-error").hidden = false;
    $("#issue-error").textContent = "签发失败：" + (e.message || "未知错误");
  }
}

/* ---------- 校验 ---------- */
async function doVerify() {
  const mid = $("#v-mid").value;
  const key = $("#v-key").value;
  const pub = $("#v-pubhex").value.trim();
  const res = $("#v-result");
  if (!mid || !key || !pub) { res.className = "v-result v-fail"; res.hidden = false; res.textContent = "请完整填写机器码 / 激活码 / 公钥 Hex"; return; }
  try {
    const r = await api("POST", "/api/verify", { licenseKey: key, machineId: mid, publicKeyHex: pub });
    res.hidden = false;
    res.className = "v-result " + (r.ok ? "v-ok" : "v-fail");
    const pay = r.payload;
    const payHtml = pay ? `<br><span class="text-sm">签发时间: ${fmtLocal(pay.issueAt)} · 版本 v${pay.version}</span>` : "";
    res.innerHTML = r.ok
      ? `✅ 校验通过 · 激活码与该机器码匹配${payHtml}`
      : `❌ 校验失败 · 原因: ${r.reasonCn || r.reason || "未知"}${payHtml}`;
  } catch (e) {
    res.hidden = false; res.className = "v-result v-fail"; res.textContent = "请求失败：" + (e.message || "");
  }
}

/* ---------- 密钥工具（仅本机） ---------- */
async function doGenerateKeypair() {
  const err = $("#gen-error");
  err.hidden = true;
  const out = $("#gen-result"); out.hidden = true;
  const c1 = $("#gen-c1").checked, c2 = $("#gen-c2").checked, c3 = $("#gen-c3").checked;
  const recheck = $("#gen-token2").value;
  if (!c1 || !c2 || !c3) { err.hidden = false; err.textContent = "请先勾选 3 条确认项"; return; }
  if (!recheck) { err.hidden = false; err.textContent = "请再次输入访问口令以确认高风险操作"; return; }
  const ok = await modal({
    title: "🚨 最终确认：覆盖现有私钥",
    body: `<div>此操作将覆盖 <code>~/.airtone/license-keygen-private.pem</code>，且<br>
           所有老激活码在新软件版本中不认，<span style="color:var(--danger)">不可撤销</span>。</div>
           <div style="margin-top:10px;">请再次确认勾选的 3 条。</div>`,
    confirmText: "我已完全理解，覆盖生成",
    cancelText: "取消",
    confirmDanger: true,
  });
  if (!ok) return;
  try {
    const r = await api("POST", "/api/keypair/generate", {
      confirmStep1: c1, confirmStep2: c2, confirmPrint: c3, adminTokenRecheck: recheck,
    });
    $("#gen-token2").value = "";
    out.hidden = false;
    out.innerHTML = `
      <div style="margin-bottom:10px;"><span class="badge badge-ok">✅ 新密钥对已生成 & PEM 已写入</span>
        <a href="${r.backupTxtDownloadUrl}" style="color:var(--amber-2); margin-left:10px;" class="mono">📥 下载密钥对备份 txt（请立刻打印锁保险柜）</a>
      </div>
      <div class="field" style="margin-top:10px;">
        <span class="label">公钥 Hex（发给开发贴代码）</span>
        <input readonly value="${r.publicKeyHex}" />
        <div class="hint">建议复制下发给开发，贴到 apps/api/src/shared/license.ts</div>
      </div>
      <div class="field">
        <span class="label">可直接贴代码的 TypeScript 数组</span>
        <button class="btn btn-ghost" id="gen-copy-ts" style="margin-top:6px;">一键复制</button>
        <pre class="fmt-out mono" id="gen-ts-code" style="margin-top:10px; white-space:pre-wrap;"></pre>
      </div>`;
    $("#gen-ts-code").textContent = r.tsCode;
    $("#gen-copy-ts").onclick = async () => {
      await copyText(r.tsCode); toast("已复制 TypeScript 数组", "ok");
    };
    const a = out.querySelector("a");
    if (a) a.onclick = async (e) => {
      // 一次性下载，直接用 fetch + 原生 download 机制：下载后链接失效
      e.preventDefault();
      try {
        await apiDownload("GET", r.backupTxtDownloadUrl, r.backupTxtFilename || "密钥对-正式生成.txt");
        toast("备份 txt 已开始下载", "ok");
        const step3 = await modal({
          title: "🖨️ 最后一步：立即打印备份并锁保险柜",
          body: `<div class="text-sm">请按以下顺序：
            <ol style="padding-left:20px; line-height:2;">
              <li>刚下载的 txt 里包含私钥 PEM，<span style="color:var(--danger);">绝不可以微信发群、发邮件、上云盘</span></li>
              <li>用打印机打印一份（或至少手写 Private Key BEGIN/END 中间的内容）</li>
              <li>对折密封，锁进公司保险柜</li>
              <li>把公钥 Hex / TypeScript 数组发给开发贴回代码并 rebuild</li>
            </ol>
            请点击 3 次「我已知道」才关闭：</div>`,
          confirmText: "我已知道 (1/3)",
          cancelText: "取消",
        });
        if (!step3) return;
        const s2 = await modal({ title: "", body: `<div>请再点击 (2/3)</div>`, confirmText: "我已知道 (2/3)", cancelText: "取消" });
        if (!s2) return;
        const s3 = await modal({ title: "", body: `<div>最后一次确认 (3/3)</div>`, confirmText: "我已知道 (3/3) 并完成上述操作", cancelText: "取消", confirmDanger: true });
      } catch (e) { toast("下载失败：" + e.message, "bad"); }
    };
    refreshStatus();
  } catch (e) {
    err.hidden = false;
    err.textContent = "生成失败：" + (e.message || "未知错误") + (e?.data?.detail ? ` · ${e.data.detail}` : "");
  }
}
async function doFormatTs() {
  const hex = ($("#fmt-hex").value || "").trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(hex)) { $("#fmt-out").hidden = false; $("#fmt-out").textContent = "公钥 Hex 必须是 64 位 0-9 a-f"; return; }
  try {
    const r = await api("GET", `/api/keypair/format-ts?hex=${encodeURIComponent(hex)}`);
    $("#fmt-out").hidden = false;
    $("#fmt-out").textContent = r.tsCode;
    if (!$("#fmt-copy-ts")) {
      const b = document.createElement("button"); b.className = "btn btn-ghost"; b.id = "fmt-copy-ts"; b.textContent = "复制"; b.style.marginTop = "10px";
      $("#fmt-out").parentNode.insertBefore(b, $("#fmt-out").nextSibling);
      b.onclick = async () => { await copyText(r.tsCode); toast("已复制 TypeScript 数组", "ok"); };
    }
  } catch (e) { $("#fmt-out").hidden = false; $("#fmt-out").textContent = "失败：" + e.message; }
}
async function doSelftest() {
  try {
    $("#selftest-out").hidden = false; $("#selftest-out").textContent = "自测中…";
    const r = await api("POST", "/api/self-test");
    const lines = (r.logLines || []).map((l) => " · " + l).join("\n");
    $("#selftest-out").textContent = (r.allOk ? "🎉 闭环自测通过！✅\n\n" : "❌ 自测未通过\n\n") + lines
      + `\n\n机器码: ${r.machineId || "-"}\n签发: ${r.issueOk ? "OK" : "FAIL"}  校验: ${r.verifyOk ? "OK" : "FAIL"}`;
    toast(r.allOk ? "自测通过" : "自测失败，查看上方日志", r.allOk ? "ok" : "bad");
  } catch (e) { $("#selftest-out").hidden = false; $("#selftest-out").textContent = "请求失败：" + e.message; }
}
async function doPemUpload(ev) {
  ev.preventDefault();
  const file = $("#pem-file").files?.[0];
  const recheck = $("#pem-token2").value;
  const out = $("#pem-result");
  if (!file) { out.hidden = false; out.className = "pem-result bad"; out.textContent = "请选择 PEM 文件"; return; }
  if (!recheck) { out.hidden = false; out.className = "pem-result bad"; out.textContent = "请再次输入访问口令"; return; }
  const fd = new FormData();
  fd.append("file", file);
  fd.append("adminTokenRecheck", recheck);
  try {
    // 直接 fetch，避免 api() 覆盖 Content-Type
    const token = loadToken();
    const headers = { "X-Requested-With": "XMLHttpRequest" };
    if (token) headers["Authorization"] = `Bearer ${token}`;
    const r = await fetch("/api/pem/upload", { method: "POST", headers, body: fd });
    const d = await r.json().catch(() => ({}));
    if (!r.ok || d.ok === false) throw new Error(d.detail || d.error || `HTTP ${r.status}`);
    out.hidden = false; out.className = "pem-result ok";
    const info = d.pemInfo || {};
    out.innerHTML = `✅ PEM 已写入部署机 <code>${info.path || "~/.airtone/license-keygen-private.pem"}</code>（权限 ${info.mode || "-"}，${info.size ?? 0}B，${info.mtimeISO ? "更新时间 " + fmtLocal(new Date(info.mtimeISO).getTime()/1000) : ""}）`;
    $("#pem-token2").value = ""; $("#pem-file").value = "";
    refreshStatus();
  } catch (e) {
    out.hidden = false; out.className = "pem-result bad"; out.textContent = "失败：" + e.message;
  }
}
async function doAuditCsv() {
  const recheck = $("#audit-token2").value;
  if (!recheck) { toast("请先输入访问口令", "bad"); return; }
  try {
    await apiDownload("GET", "/api/audit/today-csv", `license-issue-${new Date().toISOString().slice(0,10).replace(/-/g,"")}.csv`, { recheck });
    $("#audit-token2").value = "";
    toast("今日审计 CSV 开始下载", "ok");
  } catch (e) { toast("下载失败：" + e.message, "bad"); }
}

/* ---------- Tabs ---------- */
function switchTab(name) {
  $$(".tab").forEach((t) => t.classList.toggle("active", t.dataset.tab === name));
  $$(".tab-panel").forEach((p) => p.classList.remove("active"));
  $("#tab-" + name)?.classList.add("active");
}

/* ---------- 入口 ---------- */
function init() {
  // Login form
  $("#login-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const t = ($("#login-token").value || "").trim();
    if (!t) { $("#login-error").hidden = false; $("#login-error").textContent = "请输入访问口令"; return; }
    await doLogin(t);
  });

  // 自动携带已保存 TOKEN 尝试
  const saved = loadToken();
  if (saved) {
    $("#login-token").value = saved;
    // 不自动登录，先显示登录页并 focus；用户回车即进入
  }

  // Logout
  $("#btn-logout").onclick = () => { clearToken(); toast("已登出"); showLogin(); };

  // Tabs
  $$(".tab").forEach((t) => t.addEventListener("click", () => switchTab(t.dataset.tab)));

  // Issue 页面
  $("#issue-mid").addEventListener("input", updateMidNorm);
  $("#btn-copy-mid").onclick = async () => {
    const v = $("#issue-mid-norm").textContent || "";
    if (v && !v.includes("不合法")) { await copyText(v); toast("机器码已复制", "ok"); }
  };
  $("#btn-issue").onclick = doIssue;
  $("#btn-clear-issue").onclick = () => {
    $("#issue-mid").value = ""; updateMidNorm(); $("#issue-result").hidden = true; $("#issue-error").hidden = true;
  };
  // 绑定一键复制
  document.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-copy]");
    if (!btn) return;
    const id = btn.getAttribute("data-copy");
    const text = ($("#" + id)?.textContent || "").trim();
    if (!text) return;
    await copyText(text); toast("已复制到剪贴板", "ok");
  });

  // Verify
  $("#btn-verify").onclick = doVerify;

  // Keytools
  $("#btn-gen").onclick = doGenerateKeypair;
  $("#btn-fmt").onclick = doFormatTs;
  $("#btn-selftest").onclick = doSelftest;
  $("#pem-form").addEventListener("submit", doPemUpload);
  $("#btn-audit-csv").onclick = doAuditCsv;

  updateMidNorm();

  // 如果已有 token，直接进入 app
  if (saved) {
    // 不直接调用 doLogin（那是走 /api/auth/login），直接进 app，失败再回登录页
    showApp();
  } else {
    showLogin();
  }
}

document.addEventListener("DOMContentLoaded", init);
