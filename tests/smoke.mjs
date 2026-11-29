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


const searchOriginalFetch = globalThis.fetch;
try {
  let providerCalls = 0;
  globalThis.fetch = async (url) => {
    if (String(url).includes("generativelanguage.googleapis.com")) {
      providerCalls++;
      return new Response(JSON.stringify({ error: { status: "RESOURCE_EXHAUSTED" } }), {
        status: 429, headers: { "content-type": "application/json" }
      });
    }
    assert.match(String(url), /duckduckgo\.com/);
    return new Response(
      '<a class="result__a" href="https://example.com/latest">خبر تجريبي</a><div class="result__snippet">وصف نتيجة البحث</div>',
      { status: 200, headers: { "content-type": "text/html" } }
    );
  };
  const searched = await worker.fetch(new Request("https://nex.test/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message: "آخر الأخبار", webSearch: true })
  }), env);
  assert.equal(searched.status, 200, "web search should fall back to DuckDuckGo when Gemini quota is exhausted");
  const searchedBody = await searched.json();
  assert.equal(searchedBody.provider, "duckduckgo");
  assert.match(searchedBody.answer, /خبر تجريبي/);
  assert.ok(searchedBody.answer.includes("\n\n"), "search results should use real line breaks");
  assert.ok(!searchedBody.answer.includes("\\n"), "search results should not show escaped newline text");
  assert.equal(searchedBody.citations?.[0]?.url, "https://example.com/latest");
  assert.equal(providerCalls, 2, "search fallback should run after both Gemini attempts");
} finally {
  globalThis.fetch = searchOriginalFetch;
}

const networkSearchOriginalFetch = globalThis.fetch;
try {
  globalThis.fetch = async (url) => {
    if (String(url).includes("generativelanguage.googleapis.com")) {
      throw new TypeError("simulated provider network failure");
    }
    assert.match(String(url), /duckduckgo\.com/);
    return new Response(
      '<a class="result__a" href="https://example.org/network-result">نتيجة عند تعطل الاتصال</a>',
      { status: 200, headers: { "content-type": "text/html" } }
    );
  };
  const searchedAfterNetworkFailure = await worker.fetch(new Request("https://nex.test/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message: "ابحث عن معلومة", webSearch: true })
  }), env);
  assert.equal(searchedAfterNetworkFailure.status, 200, "web search should fall back when Gemini network request fails");
  const networkSearchBody = await searchedAfterNetworkFailure.json();
  assert.equal(networkSearchBody.provider, "duckduckgo");
  assert.match(networkSearchBody.answer, /نتيجة عند تعطل الاتصال/);
} finally {
  globalThis.fetch = networkSearchOriginalFetch;
}


const visionOriginalFetch = globalThis.fetch;
try {
  globalThis.fetch = async (url, options) => {
    assert.match(String(url), /models\\/gemini-3\\.5-flash:generateContent/);
    const requestBody = JSON.parse(options.body);
    const imagePart = requestBody.contents[0].parts.find(part => part.inlineData);
    assert.equal(imagePart.inlineData.mimeType, "image/png");
    assert.equal(imagePart.inlineData.data, "aGVsbG8=");
    return new Response(JSON.stringify({
      candidates: [{ content: { parts: [{ text: "هذه صورة تجريبية." }] } }]
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  const vision = await worker.fetch(new Request("https://nex.test/api/chat", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ message: "ماذا ترى؟", image: "data:image/png;base64,aGVsbG8=" })
  }), env);
  assert.equal(vision.status, 200, "vision request should return 200");
  const visionBody = await vision.json();
  assert.equal(visionBody.answer, "هذه صورة تجريبية.");
  assert.equal(visionBody.provider, "gemini-vision");
} finally {
  globalThis.fetch = visionOriginalFetch;
}
const rejectedImage = await worker.fetch(new Request("https://nex.test/api/chat", {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ message: "حلل", image: "data:image/gif;base64,aGVsbG8=" })
}), env);
assert.equal(rejectedImage.status, 400, "unsupported image MIME types should be rejected");

console.log("NEX smoke tests passed: health, validation, assets, chat, web search fallback.");
