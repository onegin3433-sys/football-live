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
  const photoUrls = Array.isArray(payload.photo_urls) ? payload.photo_urls : (payload.photo_url ? [payload.photo_url] : []);
  if (photoUrls.length > 10) throw new Error("MAX supports at most 10 images in one post");
  const attachments = [];
  for (const photoUrl of photoUrls) {
    const source = await fetch(photoUrl, { headers: { "User-Agent": "PRO-Futbol-MAX-Publisher/1.0", "Accept": "image/jpeg,image/png,image/webp,image/*;q=0.8" }, signal: AbortSignal.timeout(20000) });
    if (!source.ok) throw new Error("Could not fetch branded MAX image: HTTP " + source.status);
    const contentType = (source.headers.get("content-type") || "").split(";")[0].toLowerCase();
    if (!["image/jpeg", "image/png", "image/webp"].includes(contentType)) throw new Error("Unsupported branded MAX image content type: " + contentType);
    const bytes = await source.arrayBuffer();
    if (!bytes.byteLength || bytes.byteLength > 10 * 1024 * 1024) throw new Error("Branded MAX image size is invalid: " + bytes.byteLength);
    const uploadEndpoint = await fetch("https://platform-api2.max.ru/uploads?type=image", { method: "POST", headers: { "Authorization": token }, signal: AbortSignal.timeout(20000) });
    const endpointRaw = await uploadEndpoint.text();
    let endpointData;
    try { endpointData = JSON.parse(endpointRaw); } catch { endpointData = {}; }
    if (!uploadEndpoint.ok || !endpointData.url) throw new Error("MAX image upload URL request failed: HTTP " + uploadEndpoint.status + " " + endpointRaw.slice(0, 400));
    const form = new FormData();
    form.append("data", new Blob([bytes], { type: contentType }), "pro-futbol-max.jpg");
    const uploaded = await fetch(endpointData.url, { method: "POST", body: form, signal: AbortSignal.timeout(30000) });
    const uploadedRaw = await uploaded.text();
    let uploadedData;
    try { uploadedData = JSON.parse(uploadedRaw); } catch { uploadedData = {}; }
    const imageToken = uploadedData.token || uploadedData.photos?.["0"]?.token || uploadedData.photos?.[0]?.token;
    if (!uploaded.ok || !imageToken) throw new Error("MAX image binary upload failed: HTTP " + uploaded.status + " " + uploadedRaw.slice(0, 400));
    attachments.push({ type: "image", payload: { token: imageToken } });
  }
  body = { text: payload.text, format: "html", notify: true, ...(attachments.length ? { attachments } : {}) };
} else {
  throw new Error("Unsupported MAX action: " + action);
}
// Retry explicit transient MAX server/rate-limit responses. Do not retry
// network timeouts after POST: the platform may have accepted the message,
 // and a blind retry could create a duplicate in the channel.
let response;
let raw = "";
let result = {};
for (let attempt = 1; attempt <= 4; attempt++) {
  response = await fetch("https://platform-api2.max.ru" + path, {
    method: "POST",
    headers: { "Authorization": token, "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(25000)
  });
  raw = await response.text();
  try { result = JSON.parse(raw); } catch { result = { raw: raw.slice(0, 1000) }; }
  if (response.ok && result.success !== false) break;
  const retryable = response.status === 429 || response.status >= 500;
  if (!retryable || attempt === 4) {
    console.error("MAX API request failed", response.status, JSON.stringify(result));
    process.exit(1);
  }
  const retryAfter = Number(response.headers.get("retry-after") || 0);
  const waitMs = retryAfter > 0 ? Math.min(30000, retryAfter * 1000) : attempt * 5000;
  console.warn("MAX temporary API failure; retrying", JSON.stringify({ status: response.status, attempt, waitMs }));
  await new Promise(resolve => setTimeout(resolve, waitMs));
}
console.log("MAX API request accepted", JSON.stringify({ action, status: response.status, result }));
if (action === "send_message" && payload.pin_post === true) {
  const messageId = result.message?.body?.mid || result.message?.mid || result.message_id || result.mid;
  if (!messageId) throw new Error("MAX accepted the post but returned no message ID; cannot pin it safely");
  const chatId = encodeURIComponent(payload.chat_id);
  // MAX exposes one current pinned post per channel. Read it and explicitly
  // unpin it before pinning the new automated schedule/results card.
  const currentPinResponse = await fetch("https://platform-api2.max.ru/chats/" + chatId + "/pin", {
    method: "GET", headers: { "Authorization": token }, signal: AbortSignal.timeout(20000)
  });
  const currentPinRaw = await currentPinResponse.text();
  let currentPinData; try { currentPinData = JSON.parse(currentPinRaw); } catch { currentPinData = {}; }
  if (!currentPinResponse.ok) throw new Error("MAX could not read current pinned post: HTTP " + currentPinResponse.status + " " + currentPinRaw.slice(0, 400));
  const currentPinMessageId = currentPinData.message?.body?.mid || currentPinData.message?.mid || currentPinData.message_id || currentPinData.mid;
  if (currentPinMessageId) {
    const unpinned = await fetch("https://platform-api2.max.ru/chats/" + chatId, {
      method: "PATCH",
      headers: { "Authorization": token, "content-type": "application/json" },
      body: JSON.stringify({ pin: null, notify: false }),
      signal: AbortSignal.timeout(20000)
    });
    const unpinnedRaw = await unpinned.text();
    let unpinnedData; try { unpinnedData = JSON.parse(unpinnedRaw); } catch { unpinnedData = {}; }
    if (!unpinned.ok || unpinnedData.success === false) throw new Error("MAX new card sent but previous pin could not be removed: HTTP " + unpinned.status + " " + unpinnedRaw.slice(0, 400));
    console.log("MAX previous pinned post unpinned", JSON.stringify({ chatId: payload.chat_id, previousMessageId: currentPinMessageId }));
  }
  const pinned = await fetch("https://platform-api2.max.ru/chats/" + chatId + "/pin", {
    method: "PUT", headers: { "Authorization": token, "content-type": "application/json" },
    body: JSON.stringify({ message_id: String(messageId), notify: false }), signal: AbortSignal.timeout(20000)
  });
  const pinnedRaw = await pinned.text();
  let pinnedData; try { pinnedData = JSON.parse(pinnedRaw); } catch { pinnedData = {}; }
  if (!pinned.ok || pinnedData.success === false) throw new Error("MAX post sent but pinning failed: HTTP " + pinned.status + " " + pinnedRaw.slice(0, 400));
  console.log("MAX card post pinned", JSON.stringify({ chatId: payload.chat_id, messageId }));
}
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
