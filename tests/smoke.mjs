import assert from "node:assert/strict";
import worker from "../src/index.js";

const env = {
  GEMINI_API_KEY: "test-key",
  OPENROUTER_API_KEY: "test-openrouter-key",
  ASSETS: { fetch: async () => new Response("asset-ok", { status: 200 }) }
};

const health = await worker.fetch(new Request("https://nex.test/api/health"), env);
assert.equal(health.status, 200, "health endpoint should return 200");
const healthBody = await health.json();
assert.equal(healthBody.ok, true);
assert.equal(healthBody.apiKeyConfigured, true);

const missingMessage = await worker.fetch(new Request("https://nex.test/api/chat", {
  method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message: " " })
}), env);
assert.equal(missingMessage.status, 400, "empty messages should be rejected");

const badJson = await worker.fetch(new Request("https://nex.test/api/chat", {
  method: "POST", headers: { "content-type": "application/json" }, body: "{"
}), env);
assert.equal(badJson.status, 400, "invalid JSON should be rejected");

const asset = await worker.fetch(new Request("https://nex.test/"), env);
assert.equal(await asset.text(), "asset-ok", "non-API requests should reach static assets");

const originalFetch = globalThis.fetch;
try {
  globalThis.fetch = async (url, options) => {
    assert.match(String(url), /generativelanguage\.googleapis\.com/);
    const payload = {
      id: "test-interaction",
      model: "test-model",
      output_text: "مرحباً، هذا اختبار ناجح."
    };
    return new Response(JSON.stringify(payload), { status: 200, headers: { "content-type": "application/json" } });
  };
  const chat = await worker.fetch(new Request("https://nex.test/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message: "اختبار" })
  }), env);
  assert.equal(chat.status, 200, "chat should return 200 when provider responds");
  const chatBody = await chat.json();
  assert.equal(chatBody.answer, "مرحباً، هذا اختبار ناجح.");
} finally {
  globalThis.fetch = originalFetch;
}

console.log("NEX smoke tests passed: health, validation, assets, chat response.");
