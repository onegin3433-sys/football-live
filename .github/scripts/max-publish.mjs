const token = process.env.MAX_BOT_TOKEN;
if (!token) throw new Error("MAX_BOT_TOKEN GitHub secret is missing");
const action = process.env.MAX_ACTION;
const payload = JSON.parse(process.env.MAX_PAYLOAD || "{}");
let path;
let body;
if (action === "subscribe") {
  path = "/subscriptions";
  body = payload;
} else if (action === "recover_updates") {
  const webhookUrl = "https://football-live.onegin343.workers.dev/max/webhook";
  const request = async (method, endpoint, data) => {
    const response = await fetch("https://platform-api2.max.ru" + endpoint, {
      method, headers: { "Authorization": token, ...(data ? { "content-type": "application/json" } : {}) },
      ...(data ? { body: JSON.stringify(data) } : {}), signal: AbortSignal.timeout(20000)
    });
    const raw = await response.text(); let result;
    try { result = JSON.parse(raw); } catch { result = { raw }; }
    if (!response.ok || result.success === false) throw new Error("MAX " + method + " " + endpoint + " failed: HTTP " + response.status + " " + raw.slice(0, 400));
    return result;
  };
  let report = { checkedAt: new Date().toISOString(), updates: [], recovered: false };
  try {
    await request("DELETE", "/subscriptions?url=" + encodeURIComponent(webhookUrl));
    const data = await request("GET", "/updates?limit=100");
    report.updates = (data.updates || []).map(u => ({ updateType: u.update_type || null, chatId: u.chat_id == null ? null : String(u.chat_id), isChannel: typeof u.is_channel === "boolean" ? u.is_channel : null, timestamp: u.timestamp || null }));
    const added = report.updates.find(u => u.updateType === "bot_added" && u.isChannel === true && u.chatId);
    if (added) {
      const linked = await fetch("https://football-live.onegin343.workers.dev/max/link-channel", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: added.chatId }), signal: AbortSignal.timeout(15000) });
      if (!linked.ok) throw new Error("Could not link recovered MAX channel: HTTP " + linked.status);
      report.recovered = true; report.recoveredChatId = added.chatId;
    }
  } finally {
    const restored = await request("POST", "/subscriptions", { url: webhookUrl, update_types: ["bot_added", "bot_removed", "bot_admin_permissions_changed"] });
    report.webhookRestored = restored.success !== false;
    const saved = await fetch("https://football-live.onegin343.workers.dev/max/record-subscriptions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(report), signal: AbortSignal.timeout(15000) });
    if (!saved.ok) throw new Error("Could not save MAX recovery report: HTTP " + saved.status);
  }
  console.log("MAX event recovery report", JSON.stringify(report));
  process.exit(0);
} else if (action === "send_message") {
  if (!payload.chat_id || !payload.text) throw new Error("chat_id and text are required");
  path = "/messages?chat_id=" + encodeURIComponent(payload.chat_id);
  body = { text: payload.text, format: "html", notify: true, ...(payload.photo_url ? { attachments: [{ type: "image", payload: { url: payload.photo_url } }] } : {}) };
} else {
  throw new Error("Unsupported MAX action: " + action);
}
const response = await fetch("https://platform-api2.max.ru" + path, {
  method: "POST",
  headers: { "Authorization": token, "content-type": "application/json" },
  body: JSON.stringify(body),
  signal: AbortSignal.timeout(25000)
});
const raw = await response.text();
let result;
try { result = JSON.parse(raw); } catch { result = { raw: raw.slice(0, 1000) }; }
if (!response.ok || result.success === false) {
  console.error("MAX API request failed", response.status, JSON.stringify(result));
  process.exit(1);
}
console.log("MAX API request accepted", JSON.stringify({ action, status: response.status, result }));
if (action === "subscribe") {
  const check = await fetch("https://platform-api2.max.ru/subscriptions", {
    method: "GET", headers: { "Authorization": token }, signal: AbortSignal.timeout(20000)
  });
  const rawCheck = await check.text();
  let data;
  try { data = JSON.parse(rawCheck); } catch { data = {}; }
  if (!check.ok) throw new Error("MAX GET /subscriptions failed: HTTP " + check.status + " " + rawCheck.slice(0, 300));
  const subscriptions = Array.isArray(data.subscriptions) ? data.subscriptions : [];
  const report = {
    checkedAt: new Date().toISOString(),
    count: subscriptions.length,
    targetFound: subscriptions.some(item => item.url === "https://football-live.onegin343.workers.dev/max/webhook"),
    target: subscriptions.filter(item => item.url === "https://football-live.onegin343.workers.dev/max/webhook").map(item => ({ updateTypes: item.update_types || null, createdAt: item.time || null }))
  };
  const saved = await fetch("https://football-live.onegin343.workers.dev/max/record-subscriptions", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(report), signal: AbortSignal.timeout(15000)
  });
  if (!saved.ok) throw new Error("Could not save MAX subscription diagnostics: HTTP " + saved.status);
  console.log("MAX subscription verification", JSON.stringify(report));
}
