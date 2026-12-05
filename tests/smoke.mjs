import assert from "node:assert/strict";
import worker from "../src/index.js";

const env = {
  GEMINI_API_KEY: "test-key",
  OPENROUTER_API_KEY: "test-openrouter-key",
  AI: { run: async (model, input) => {
    assert.equal(model, "@cf/black-forest-labs/flux-2-klein-4b");
    assert.ok(input.multipart?.body, "image model should receive multipart form data");
    assert.match(input.multipart.contentType, /^multipart\/form-data;\s*boundary=/i);
    return { image: "dGVzdC1pbWFnZQ==" };
  } },
  ASSETS: { fetch: async () => new Response("asset-ok", { status: 200 }) }
};

const unauthenticatedDelete = await worker.fetch(new Request("https://nex.test/api/account", {
  method: "DELETE"
}), { ...env, DB: {} });
assert.equal(unauthenticatedDelete.status, 401, "account deletion must require a verified Firebase identity");

const health = await worker.fetch(new Request("https://nex.test/api/health"), env);
assert.equal(health.status, 200, "health endpoint should return 200");
const healthBody = await health.json();
assert.equal(healthBody.ok, true);
assert.equal(healthBody.apiKeyConfigured, true);
assert.equal(healthBody.imageGenerationConfigured, true);

const generated = await worker.fetch(new Request("https://nex.test/api/image", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ prompt: "A small blue robot on a desk" })
}), env);
assert.equal(generated.status, 200, "image generation should return 200");
const generatedBody = await generated.json();
assert.equal(generatedBody.image, "dGVzdC1pbWFnZQ==");
assert.equal(generatedBody.model, "@cf/black-forest-labs/flux-2-klein-4b");

const emptyImagePrompt = await worker.fetch(new Request("https://nex.test/api/image", {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ prompt: " " })
}), env);
assert.equal(emptyImagePrompt.status, 400, "empty image prompts should be rejected");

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
  let googleSearchCalls = 0;
  globalThis.fetch = async (url, options) => {
    assert.ok(String(url).includes("generativelanguage.googleapis.com/v1beta/interactions"));
    googleSearchCalls++;
    const requestBody = JSON.parse(options.body);
    assert.deepEqual(requestBody.tools, [{ type: "google_search" }]);
    return new Response(JSON.stringify({
      id: "test-grounded-search",
      model: "test-model",
      output_text: "وجدت معلومات حديثة من الويب.",
      steps: [{ type: "model_output", content: [{
        text: "وجدت معلومات حديثة من الويب.",
        annotations: [{ url_citation: { title: "مصدر تجريبي", url: "https://example.com/latest" } }]
      }] }]
    }), { status: 200, headers: { "content-type": "application/json" } });
  };
  const searched = await worker.fetch(new Request("https://nex.test/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message: "آخر الأخبار", webSearch: true })
  }), env);
  assert.equal(searched.status, 200, "Google grounded search should return 200");
  const searchedBody = await searched.json();
  assert.equal(searchedBody.provider, "google-search");
  assert.match(searchedBody.answer, /معلومات حديثة/);
  assert.equal(searchedBody.citations?.[0]?.url, "https://example.com/latest");
  assert.equal(googleSearchCalls, 1);
} finally {
  globalThis.fetch = searchOriginalFetch;
}

const fallbackSearchOriginalFetch = globalThis.fetch;
try {
  let calls = 0;
  globalThis.fetch = async (url) => {
    calls++;
    if (String(url).includes("generativelanguage.googleapis.com")) {
      return new Response(JSON.stringify({ error: { message: "Google Search unavailable" } }), {
        status: 503, headers: { "content-type": "application/json" }
      });
    }
    if (String(url).includes("bing.com")) {
      return new Response("Bing unavailable", { status: 503 });
    }
    assert.ok(String(url).includes("duckduckgo.com"));
    return new Response(
      '<a class="result__a" href="https://example.org/fallback">نتيجة البحث الاحتياطي</a><div class="result__snippet">وصف النتيجة</div>',
      { status: 200, headers: { "content-type": "text/html" } }
    );
  };
  const searchedFallback = await worker.fetch(new Request("https://nex.test/api/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message: "ابحث عن معلومة", webSearch: true })
  }), env);
  assert.equal(searchedFallback.status, 200, "DuckDuckGo should be used when Google search fails");
  const fallbackBody = await searchedFallback.json();
  assert.equal(fallbackBody.provider, "duckduckgo");
  assert.match(fallbackBody.answer, /نتيجة البحث الاحتياطي/);
  assert.equal(calls, 5, "parallel fallback should try all providers and then summarize");
} finally {
  globalThis.fetch = fallbackSearchOriginalFetch;
}

const visionOriginalFetch = globalThis.fetch;
try {
  globalThis.fetch = async (url, options) => {
    assert.match(String(url), /models\/gemini-3\.5-flash:generateContent/);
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

console.log("NEX smoke tests passed: health, image generation, validation, assets, chat, web search fallback.");
