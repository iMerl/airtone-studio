import http from "node:http";
function req(path, token, i) {
  return new Promise((res) => {
    const h = {
      Host: "127.0.0.1:4006",
      Referer: "http://127.0.0.1:4006/",
      Origin: "http://127.0.0.1:4006",
      "X-Requested-With": "XMLHttpRequest",
    };
    if (token) h["Authorization"] = "Bearer " + token;
    const r = http.request({ hostname: "127.0.0.1", port: 4006, method: "GET", path, headers: h }, (resp) => {
      const c = []; resp.on("data", (x) => c.push(x));
      resp.on("end", () => {
        const body = Buffer.concat(c).toString();
        let data; try { data = JSON.parse(body); } catch { data = body; }
        console.log(`#${i} token=${JSON.stringify(token)} → status=${resp.statusCode}  body.code=${data.code}  body.failCount=${data.failCount}`);
        res();
      });
    });
    r.on("error", (e) => { console.log("ERR", e.message); res(); });
    r.end();
  });
}
(async () => {
  await req("/api/status", null, 1);
  await req("/api/status", "w1", 2);
  await req("/api/status", "w2", 3);
  await req("/api/status", "w3", 4);
  await req("/api/status", "TestLicense2026@OK", 5);
})();
