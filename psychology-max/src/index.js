import { Image } from "imagescript";
const MOSCOW = "Europe/Moscow";
const TEXT_MODEL = "@cf/meta/llama-3.1-8b-instruct-fast";
const IMAGE_MODEL = "@cf/black-forest-labs/flux-1-schnell";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8" } });
}

function localParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: MOSCOW, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(date);
  return Object.fromEntries(parts.map(p => [p.type, p.value]));
}

function cleanJson(raw) {
  const value = String(raw || "").trim().replace(/^\x60{3}(?:json)?\s*/i, "").replace(/\s*\x60{3}$/i, "");
  const start = value.indexOf("{"), end = value.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("AI did not return a JSON object");
  const source = value.slice(start, end + 1);
  let repaired = "", inString = false, escaped = false;
  for (const ch of source) {
    const code = ch.charCodeAt(0);
    if (inString && code < 0x20) {
      repaired += code === 10 ? "\\n" : code === 13 ? "\\r" : code === 9 ? "\\t" : " ";
      continue;
    }
    repaired += ch;
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\\\") escaped = true;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
  }
  return JSON.parse(repaired);
}

function validateDraft(draft) {
  const title = String(draft?.title || "").trim();
  const body = String(draft?.body || "").trim();
  const imagePrompt = String(draft?.image_prompt || "").trim();
  if (title.length < 8 || title.length > 100) throw new Error("Invalid post title length");
  if (body.length < 450 || body.length > 1800) throw new Error("Post body must be 450–1800 characters");
  if (!imagePrompt || imagePrompt.length > 900) throw new Error("Invalid image prompt");
  if (/https?:\/\/|#\w+|\b(?:диагноз|лечить|лекарств)\b/i.test(body)) throw new Error("Post contains disallowed link, hashtag, or medical claim wording");
  return { title, body, imagePrompt };
}

async function generateDraft(env, recentTopics) {
  const prompt = [
    "Ты редактор русскоязычного канала «Психология Саморазвитие».",
    "Создай одну самостоятельную, полезную публикацию на тему психологии повседневной жизни, саморазвития, привычек, общения, эмоциональной грамотности или мотивации.",
    "Не ставь диагнозы, не обещай лечение, не выдавай спорные психологические утверждения за научный факт.",
    "Избегай банальностей, давления, токсичной позитивности и псевдонаучных советов. Дай конкретную практику или пример.",
    "Пиши естественно по-русски, с ясной структурой и умеренными эмодзи. Не добавляй хэштеги, ссылки и подпись.",
    "Не повторяй темы из недавней истории: " + recentTopics.join("; "),
    "Верни строго один JSON-объект с тремя строковыми полями: title, body, image_prompt.",
    "title — короткий заголовок; body — 600–1200 знаков; image_prompt — подробное описание эстетичной фотореалистичной редакционной иллюстрации 16:9 без текста, букв, логотипов и водяных знаков.",
    "Не пиши вступлений, пояснений, Markdown или текста до/после JSON."
  ].join("\n");
  let lastError;
  let previousOutput = "";
  for (let attempt = 0; attempt < 3; attempt++) {
    const messages = [
      { role: "system", content: "Ты API-генератор. Единственный допустимый ответ — валидный JSON-объект. Никакого Markdown и обычного текста." },
      { role: "user", content: attempt === 0 ? prompt : [
        "Предыдущий ответ не прошёл проверку формата.",
        "Создай заново публикацию и верни только валидный JSON-объект с полями title, body, image_prompt.",
        "Не цитируй и не объясняй предыдущий ответ.",
        "Требования к содержанию: русский язык, конкретная полезная практика, без диагнозов, лечения, ссылок, хэштегов и псевдонаучных утверждений.",
        "body — 600–1200 знаков. image_prompt — фотореалистичная редакционная иллюстрация 16:9 без текста.",
        "Предыдущий невалидный ответ (только для понимания ошибки): " + previousOutput.slice(0, 2500)
      ].join("\n") }
    ];
    try {
      const result = await env.AI.run(TEXT_MODEL, {
        messages,
        max_tokens: 1400,
        temperature: attempt === 0 ? 0.65 : 0.35,
        response_format: { type: "json_object" }
      });
      const raw = typeof result === "string" ? result :
        result?.response ?? result?.result ?? result?.output_text ?? result?.choices?.[0]?.message?.content ?? "";
      previousOutput = String(raw || "");
      return validateDraft(cleanJson(previousOutput));
    } catch (error) {
      lastError = error;
      if (previousOutput.length > 0) continue;
    }
  }
  throw lastError || new Error("AI draft generation failed after format retries");
}

async function generateImage(env, prompt) {
  const result = await env.AI.run(IMAGE_MODEL, {
    prompt: prompt.slice(0, 1700) + ". Wide landscape composition, panoramic 16:9 framing, refined editorial photography, natural light, no text, no typography, no logo, no watermark.",
    steps: 4
  });
  if (!result?.image || typeof result.image !== "string") throw new Error("Image model returned no base64 image");
  const binary = atob(result.image);
  const bytes = Uint8Array.from(binary, ch => ch.charCodeAt(0));
  const source = await Image.decode(bytes);
  const targetRatio = 16 / 9;
  let cropWidth = source.width;
  let cropHeight = Math.round(cropWidth / targetRatio);
  if (cropHeight > source.height) {
    cropHeight = source.height;
    cropWidth = Math.round(cropHeight * targetRatio);
  }
  const left = Math.max(0, Math.floor((source.width - cropWidth) / 2));
  const top = Math.max(0, Math.floor((source.height - cropHeight) / 2));
  const landscape = source.region(left, top, cropWidth, cropHeight).resize(1024, 576);
  return landscape.encodeJPEG({ quality: 90 });
}

async function uploadImage(token, bytes) {
  const endpointResponse = await fetch("https://platform-api2.max.ru/uploads?type=image", {
    headers: { Authorization: token }, signal: AbortSignal.timeout(20000)
  });
  const endpointText = await endpointResponse.text();
  let endpoint;
  try { endpoint = JSON.parse(endpointText); } catch { endpoint = {}; }
  if (!endpointResponse.ok || !endpoint.url) throw new Error("MAX image upload URL failed: " + endpointResponse.status);
  const form = new FormData();
  form.append("data", new Blob([bytes], { type: "image/jpeg" }), "psychology-post.jpg");
  const uploadResponse = await fetch(endpoint.url, { method: "POST", body: form, signal: AbortSignal.timeout(30000) });
  const uploadText = await uploadResponse.text();
  let uploaded;
  try { uploaded = JSON.parse(uploadText); } catch { uploaded = {}; }
  const imageToken = uploaded.token || uploaded.photos?.["0"]?.token || uploaded.photos?.[0]?.token;
  if (!uploadResponse.ok || !imageToken) throw new Error("MAX image upload failed: " + uploadResponse.status);
  return imageToken;
}

async function stableIdempotencyKey(value) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  digest[6] = (digest[6] & 0x0f) | 0x40;
  digest[8] = (digest[8] & 0x3f) | 0x80;
  const hex = [...digest.slice(0, 16)].map(x => x.toString(16).padStart(2, "0")).join("");
  return hex.slice(0, 8) + "-" + hex.slice(8, 12) + "-" + hex.slice(12, 16) + "-" + hex.slice(16, 20) + "-" + hex.slice(20);
}

export function scheduledAtMs(localDate, slot) {
  const [year, month, day] = localDate.split("-").map(Number);
  const hour = slot === "morning" ? 10 : slot === "evening" ? 19 : null;
  if (!hour || !year || !month || !day) throw new Error("Invalid local date or publication slot");
  // Europe/Moscow is UTC+3; MAX expects Unix time in milliseconds.
  return Date.UTC(year, month - 1, day, hour - 3, 0, 0, 0);
}

async function schedulePost(env, draft, bytes, publicationKey, scheduledAt) {
  const token = env.MAX_BOT_TOKEN;
  const channel = await env.DB.prepare("SELECT setting_value FROM settings WHERE setting_key='max_channel_id'").first();
  const chatId = channel?.setting_value;
  if (!token || !chatId) throw new Error("MAX token or Psychology channel is not configured");
  if (scheduledAt <= Date.now()) throw new Error("Scheduled time must be in the future; refusing immediate publication");
  const imageToken = await uploadImage(token, bytes);
  const response = await fetch("https://platform-api2.max.ru/scheduled-messages?chat_id=" + encodeURIComponent(chatId), {
    method: "POST",
    headers: {
      Authorization: token,
      "content-type": "application/json",
      "Idempotency-key": await stableIdempotencyKey(publicationKey)
    },
    body: JSON.stringify({
      text: "<b>" + escapeHtml(draft.title) + "</b>\n\n" + escapeHtml(draft.body),
      format: "html",
      notify: true,
      scheduled_at: scheduledAt,
      attachments: [{ type: "image", payload: { token: imageToken } }]
    }),
    signal: AbortSignal.timeout(25000)
  });
  const raw = await response.text();
  let result;
  try { result = JSON.parse(raw); } catch { result = {}; }
  if (!response.ok || result.success === false) throw new Error("MAX scheduled post creation failed: HTTP " + response.status + " " + raw.slice(0, 500));
  const messageId = String(result.message?.body?.mid || result.message?.mid || result.message_id || result.mid || "");
  if (!messageId) throw new Error("MAX accepted no identifiable scheduled message; refusing to mark it queued");
  return messageId;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
}

async function runPublication(env, slot, referenceDate = new Date()) {
  const parts = localParts(referenceDate);
  const localDate = parts.year + "-" + parts.month + "-" + parts.day;
  const publicationKey = localDate + ":" + slot;
  const scheduledAt = scheduledAtMs(localDate, slot);
  if (scheduledAt <= Date.now()) return { skipped: true, reason: "scheduled_time_not_in_future" };
  const existing = await env.DB.prepare("SELECT status FROM publications WHERE publication_key = ?").bind(publicationKey).first();
  if (["scheduled", "published", "reserved", "unknown"].includes(existing?.status)) {
    return { skipped: true, reason: "already_processed", status: existing.status };
  }
  await env.DB.prepare(
    "INSERT INTO publications (publication_key, local_date, slot, status, created_at) VALUES (?, ?, ?, 'reserved', ?) ON CONFLICT(publication_key) DO UPDATE SET status='reserved', error=NULL"
  ).bind(publicationKey, localDate, slot, new Date().toISOString()).run();

  try {
    const topics = await env.DB.prepare("SELECT topic_key FROM topic_history ORDER BY used_at DESC LIMIT 12").all();
    let draft, lastError;
    for (let attempt = 0; attempt < 2; attempt++) {
      try { draft = await generateDraft(env, (topics.results || []).map(x => x.topic_key)); break; }
      catch (error) { lastError = error; }
    }
    if (!draft) throw lastError || new Error("Draft generation failed");
    const bytes = await generateImage(env, draft.imagePrompt);
    const messageId = await schedulePost(env, draft, bytes, publicationKey, scheduledAt);
    await env.DB.prepare(
      "UPDATE publications SET status='scheduled', title=?, body=?, image_prompt=?, max_message_id=?, scheduled_at=?, published_at=? WHERE publication_key=?"
    ).bind(draft.title, draft.body, draft.imagePrompt, messageId, new Date(scheduledAt).toISOString(), new Date().toISOString(), publicationKey).run();
    const topicKey = draft.title.toLocaleLowerCase("ru-RU").replace(/[^\p{L}\p{N}]+/gu, " ").trim().slice(0, 100);
    await env.DB.prepare("INSERT OR REPLACE INTO topic_history (topic_key, used_at) VALUES (?, ?)").bind(topicKey, new Date().toISOString()).run();
    return { scheduled: true, publicationKey, messageId, scheduledAt: new Date(scheduledAt).toISOString() };
  } catch (error) {
    const message = String(error?.message || error);
    const uncertain = /timeout|timed out|network|fetch failed/i.test(message);
    await env.DB.prepare("UPDATE publications SET status=?, error=? WHERE publication_key=?")
      .bind(uncertain ? "unknown" : "failed", message.slice(0, 1000), publicationKey).run();
    throw error;
  }
}

async function handleScheduled(env, controller) {
  const p = localParts(controller?.scheduledTime ? new Date(controller.scheduledTime) : new Date());
  const minute = Number(p.minute);
  const hour = Number(p.hour);
  const slot = hour === 9 && minute < 10 ? "morning" : hour === 12 && minute < 10 ? "evening" : null;
  if (!slot) return { skipped: true, reason: "outside_moscow_schedule" };
  return runPublication(env, slot, controller?.scheduledTime ? new Date(controller.scheduledTime) : new Date());
}

export default {
  async scheduled(controller, env, ctx) {
    ctx.waitUntil(handleScheduled(env, controller).catch(error => console.error("Psychology publication failed", error)));
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/health") {
      const channel = env.DB ? await env.DB.prepare("SELECT setting_value FROM settings WHERE setting_key='max_channel_id'").first() : null;
      return json({ service: "psychology-max-channel-test", ok: true, maxTokenConfigured: !!env.MAX_BOT_TOKEN, channelConfigured: !!channel?.setting_value, databaseConfigured: !!env.DB, scheduleMoscow: ["10:00", "19:00"], preparationMoscow: ["09:00", "12:00"], deliveryMode: "max_scheduled_messages", pinnedPosts: false });
    }
    if (url.pathname === "/internal/max-event" && request.method === "POST") {
      if (!env.PSYCHOLOGY_FORWARD_SECRET || request.headers.get("authorization") !== "Bearer " + env.PSYCHOLOGY_FORWARD_SECRET) return json({ error: "Unauthorized" }, 401);
      const event = await request.json();
      if (event?.is_channel !== true || !event.chat_id || !["bot_added", "bot_removed"].includes(event.update_type)) return json({ error: "Invalid channel event" }, 400);
      const chatId = String(event.chat_id);
      const current = await env.DB.prepare("SELECT setting_value FROM settings WHERE setting_key='max_channel_id'").first();
      if (event.update_type === "bot_added") {
        if (current?.setting_value && current.setting_value !== chatId) return json({ error: "A Psychology channel is already linked; refusing to overwrite it" }, 409);
        await env.DB.prepare("INSERT OR REPLACE INTO settings (setting_key, setting_value, updated_at) VALUES ('max_channel_id', ?, ?)").bind(chatId, new Date().toISOString()).run();
        return json({ ok: true, linked: true });
      }
      if (current?.setting_value === chatId) {
        await env.DB.prepare("DELETE FROM settings WHERE setting_key='max_channel_id' AND setting_value=?").bind(chatId).run();
        return json({ ok: true, linked: false });
      }
      return json({ ok: true, ignored: true, reason: "channel_id_does_not_match" });
    }
    if (url.pathname === "/admin/queue" && request.method === "POST") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      let input;
      try { input = await request.json(); } catch { return json({ error: "Invalid JSON body" }, 400); }
      const date = String(input?.date || "");
      const slot = input?.slot;
      if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date) || !["morning", "evening"].includes(slot)) {
        return json({ error: "date must be YYYY-MM-DD and slot must be morning or evening" }, 400);
      }
      const referenceDate = new Date(date + "T12:00:00+03:00");
      if (localParts(referenceDate).year + "-" + localParts(referenceDate).month + "-" + localParts(referenceDate).day !== date) {
        return json({ error: "Invalid Moscow calendar date" }, 400);
      }
      const scheduledAt = scheduledAtMs(date, slot);
      if (scheduledAt <= Date.now() || scheduledAt > Date.now() + 365 * 24 * 60 * 60 * 1000) {
        return json({ error: "Scheduled time must be in the future and within 365 days" }, 400);
      }
      try {
        return json(await runPublication(env, slot, referenceDate));
      } catch (error) {
        return json({ ok: false, error: String(error?.message || error) }, 502);
      }
    }
    if (url.pathname === "/admin/run" && request.method === "POST") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      const slot = url.searchParams.get("slot");
      if (!["morning", "evening"].includes(slot)) return json({ error: "slot must be morning or evening" }, 400);
      try { return json({ error: "Manual publication is disabled; posts are queued automatically before their scheduled time" }, 403); }
      catch (error) { return json({ ok: false, error: String(error?.message || error) }, 500); }
    }
    return json({ error: "Not found" }, 404);
  }
};

export { cleanJson, validateDraft, localParts };
