const token = process.env.MAX_BOT_TOKEN;
if (!token) throw new Error("MAX_BOT_TOKEN GitHub secret is missing");
const action = process.env.MAX_ACTION;
const payload = JSON.parse(process.env.MAX_PAYLOAD || "{}");
let path;
let body;
if (action === "subscribe") {
  path = "/subscriptions";
  body = payload;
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
