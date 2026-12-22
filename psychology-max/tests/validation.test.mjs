import test from "node:test";
import assert from "node:assert/strict";
import worker, { cleanJson, validateDraft, localParts, scheduledAtMs } from "../src/index.js";

test("parses JSON wrapped in markdown fences", () => {
  assert.deepEqual(cleanJson('```json\n{"title":"Тест"}\n```'), { title: "Тест" });
});

test("rejects short drafts", () => {
  assert.throws(() => validateDraft({ title: "Заголовок", body: "Коротко", image_prompt: "Фото" }));
});

test("rejects links and hashtags", () => {
  assert.throws(() => validateDraft({ title: "Полезный заголовок", body: "А".repeat(500) + " https://example.com", image_prompt: "Фото" }));
  assert.throws(() => validateDraft({ title: "Полезный заголовок", body: "А".repeat(500) + " #tag", image_prompt: "Фото" }));
});

test("accepts a complete Russian-language draft", () => {
  const draft = validateDraft({ title: "Как перестать откладывать важное", body: "Практический совет. ".repeat(30), image_prompt: "A quiet desk by a window" });
  assert.equal(draft.title, "Как перестать откладывать важное");
});

test("worker health route is read-only", async () => {
  const DB = { prepare() { return { first: async () => null }; } };
  const response = await worker.fetch(new Request("https://test/health"), { DB, AI: {} });
  const data = await response.json();
  assert.equal(data.pinnedPosts, false);
  assert.equal(data.service, "psychology-max-channel-test");
});

test("channel event endpoint rejects requests without the forwarding secret", async () => {
  const response = await worker.fetch(new Request("https://test/internal/max-event", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ update_type: "bot_added", is_channel: true, chat_id: "123" })
  }), { DB: {}, PSYCHOLOGY_FORWARD_SECRET: "expected" });
  assert.equal(response.status, 401);
});

test("maps Moscow scheduled slots to exact UTC milliseconds", () => {
  assert.equal(new Date(scheduledAtMs("2026-12-22", "morning")).toISOString(), "2026-12-22T07:00:00.000Z");
  assert.equal(new Date(scheduledAtMs("2026-12-22", "evening")).toISOString(), "2026-12-22T16:00:00.000Z");
  assert.throws(() => scheduledAtMs("2026-12-22", "invalid"));
});
