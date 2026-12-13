import http from "node:http";

const PORT = Number(process.env.PORT || 8080);
const MAX_TOKEN = process.env.MAX_BOT_TOKEN;
const GATEWAY_SECRET = process.env.GATEWAY_SECRET;
const MAX_API = "https://platform-api2.max.ru";

function send(res, status, body) {
  res.writeHead(status, { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}
function safePath(path) {
  return path === "/subscriptions" || path === "/messages" || path.startsWith("/messages?");
}
const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (req.method === "GET" && url.pathname === "/health") {
    return send(res, 200, { ok: true, service: "PRO Football MAX Gateway", tokenConfigured: !!MAX_TOKEN, tlsVerification: "enabled" });
  }
  if (req.method !== "POST" || !url.pathname.startsWith("/proxy/")) return send(res, 404, { ok: false, error: "Not found" });
  if (!GATEWAY_SECRET || req.headers.authorization !== "Bearer " + GATEWAY_SECRET) return send(res, 401, { ok: false, error: "Unauthorized" });
  if (!MAX_TOKEN) return send(res, 503, { ok: false, error: "MAX_BOT_TOKEN is not configured" });

  const apiPath = "/" + url.pathname.slice("/proxy/".length) + url.search;
  if (!safePath(apiPath)) return send(res, 400, { ok: false, error: "API path is not allowed" });
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 1024 * 1024) return send(res, 413, { ok: false, error: "Request body too large" });
  }
  try {
    const response = await fetch(MAX_API + apiPath, {
      method: "POST",
      headers: { "Authorization": MAX_TOKEN, ...(raw ? { "content-type": "application/json" } : {}) },
      ...(raw ? { body: raw } : {}),
      signal: AbortSignal.timeout(20000)
    });
    const text = await response.text();
    let data;
    try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 1000) }; }
    return send(res, response.status, { ok: response.ok && data.success !== false, upstreamStatus: response.status, data });
  } catch (error) {
    console.error("MAX upstream request failed", error?.message || String(error));
    return send(res, 502, { ok: false, error: "MAX upstream connection failed", detail: error?.cause?.code || error?.message || "unknown" });
  }
});
server.listen(PORT, "0.0.0.0", () => console.log("MAX gateway listening on", PORT));
