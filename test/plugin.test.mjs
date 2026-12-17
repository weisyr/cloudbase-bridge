import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CloudbaseBridge, _internal } from "../index.mjs";

const pkg = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const AUTH = { type: "api", key: "test-key", metadata: { envId: "cloud1-test123", region: "cn", functionName: "aiProxy" } };

function mockFetch(handler) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url: String(url), init, body: init?.body ? JSON.parse(init.body) : null });
    return handler(String(url), init, calls);
  };
  fn.calls = calls;
  return fn;
}
const json = (obj, status = 200) => new Response(JSON.stringify(obj),
  { status, headers: { "content-type": "application/json" } });

async function makePlugin(fetchImpl, auth = structuredClone(AUTH)) {
  const saved = [];
  const hooks = await CloudbaseBridge(
    { client: { auth: { set: async (a) => saved.push(structuredClone(a)) } } },
    { fetchImpl });
  const loader = await hooks.auth.loader(async () => auth);
  return { hooks, loader, saved, auth };
}

test("manifest: display name 腾讯云CloudBase + official icon, provider id stable", async () => {
  assert.equal(pkg.name, "opencode-cloudbase-bridge");
  assert.equal(pkg.version, "0.3.3");
  assert.equal(pkg.magpie.name, "腾讯云CloudBase");
  assert.match(pkg.magpie.icon, /^data:image\/png;base64,/);
  assert.ok(pkg.magpie.icon.length < 1_500_000);
  const { hooks } = await makePlugin(mockFetch(() => json({})));
  assert.equal(hooks.auth.provider, "cloudbase");
  assert.equal(hooks.auth.icon, pkg.magpie.icon);
  const cfg = {};
  await hooks.config(cfg);
  assert.equal(cfg.provider.cloudbase.name, "腾讯云CloudBase");
  const img = cfg.provider.cloudbase.models["hy-image-v3.5-preview"];
  assert.deepEqual(img.modalities.output, ["image"]);
  assert.equal(img.tag, "生图");
});

test("usage hook: home account windows, local estimate labelled, expiry", async () => {
  const auth = structuredClone(AUTH);
  auth.metadata.localUsage = { tokenUsed: 123456, imageUsed: 7, unmetered: 2, startedAt: "2026-12-18T00:00:00.000Z", byModel: {} };
  auth.metadata.baselineTokenUsed = "1000000";
  auth.metadata.baselineImageUsed = "3";
  auth.metadata.planExpiresAt = "2027-06-18";
  const { hooks } = await makePlugin(mockFetch(() => json({})), auth);
  const u = await hooks.auth.usage(async () => auth);
  assert.equal(u.plan, "微信 AI 小程序成长计划");
  assert.equal(u.user, "cloud1"); // display: only part before "-"
  assert.equal(u.signIn, "kept");
  assert.match(u.until, /^2027-06-18/);
  assert.equal(u.windows.length, 2); // no bottom note window
  const [tok, img] = u.windows;
  assert.equal(tok.amount, 1123456);
  assert.equal(tok.limit, 1_000_000_000);
  assert.equal(tok.unit, "词元");
  assert.ok(Math.abs(tok.used - 0.1123456) < 1e-9);
  assert.equal(img.amount, 10);
  assert.equal(img.limit, 100_000);
  assert.equal(tok.name, "成长计划 Token");
  assert.equal(img.name, "生图张数");
});

test("chat: aiProxy event, usage metering persisted to auth metadata", async () => {
  const fetchImpl = mockFetch(() => json({
    id: "chatcmpl-1", created: 1, model: "hy4",
    choices: [{ message: { role: "assistant", content: "你好" }, finish_reason: "stop" }],
    usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 },
  }));
  const { loader, saved, auth } = await makePlugin(fetchImpl);
  const res = await loader.fetch("https://cloud1-test123.api.tcloudbasegateway.com/v1/chat/completions", {
    method: "POST",
    body: JSON.stringify({ model: "cloudbase/hy4", messages: [{ role: "user", content: "hi" }] }),
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.choices[0].message.content, "你好");
  assert.equal(body.model, "cloudbase/hy4");
  assert.equal(fetchImpl.calls[0].url, "https://cloud1-test123.api.tcloudbasegateway.com/v1/functions/aiProxy");
  assert.equal(fetchImpl.calls[0].body.action, "chat");
  assert.equal(fetchImpl.calls[0].body.model, "hy4");
  assert.equal(auth.metadata.localUsage.tokenUsed, 15);
  await new Promise((r) => setTimeout(r, 10));
  assert.ok(saved.length >= 1);
  assert.equal(saved.at(-1).body.metadata.localUsage.tokenUsed, 15);
  assert.equal(saved.at(-1).body.key, "test-key");
});

test("images/generations: via unified function, n=2, size ratio, b64 + metering", async () => {
  const fetchImpl = mockFetch((url, init) => {
    if (url === "https://img.example/x.png") return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
    const body = JSON.parse(init.body);
    if (body.action === "ping") return json({ ok: true, models: ["hy4"], capabilities: { generateImage: true, imageRef: true } });
    if (body.action === "generateImage") return json({ ok: true, url: "https://img.example/x.png" });
    if (url === "https://img.example/x.png") return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
    throw new Error("unexpected " + url);
  });
  const { loader, auth } = await makePlugin(fetchImpl);
  const res = await loader.fetch("https://x/v1/images/generations", {
    method: "POST",
    body: JSON.stringify({ model: "hy-image-v3.5-preview", prompt: "雪山", n: 2, size: "16:9" }),
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.data.length, 2);
  assert.ok(body.data[0].b64_json);
  const gen = fetchImpl.calls.filter((c) => c.body?.action === "generateImage");
  assert.equal(gen.length, 2);
  assert.equal(gen[0].body.size, "1024x576");
  assert.match(gen[0].body.prompt, /宽高比 16:9/);
  assert.equal(auth.metadata.localUsage.imageUsed, 2);
});

test("images/edits with reference image: function imageRef path", async () => {
  const fetchImpl = mockFetch((url, init) => {
    const body = JSON.parse(init.body);
    if (body.action === "ping") return json({ ok: true, models: [], capabilities: { generateImage: true, imageRef: true } });
    if (body.action === "generateImage") return json({ ok: true, url: "https://img.example/y.png" });
    throw new Error("unexpected " + url);
  });
  const { loader } = await makePlugin(fetchImpl);
  const res = await loader.fetch("https://x/v1/images/edits", {
    method: "POST",
    body: JSON.stringify({ model: "hy-image-v3.5-preview", prompt: "换背景",
      images: [{ image_url: "https://ref.example/a.jpg" }], response_format: "url" }),
  });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).data[0].url, "https://img.example/y.png");
  const gen = fetchImpl.calls.find((c) => c.body?.action === "generateImage");
  assert.deepEqual(gen.body.images, ["https://ref.example/a.jpg"]);
});

test("reference image + old function (no imageRef): wand endpoint translation", async () => {
  const fetchImpl = mockFetch((url, init) => {
    const body = init?.body ? JSON.parse(init.body) : {};
    if (body.action === "ping") return json({ ok: true, models: [], capabilities: { generateImage: true } });
    if (url.includes("/wand/hunyuan-image/v35-generation"))
      return json({ choices: [{ delta: { image: { url: "https://img.example/z.png" } } }] });
    throw new Error("unexpected " + url);
  });
  const { loader } = await makePlugin(fetchImpl);
  const res = await loader.fetch("https://x/v1/images/edits", {
    method: "POST",
    body: JSON.stringify({ prompt: "改图", images: ["data:image/png;base64,AAAA"], response_format: "url" }),
  });
  assert.equal(res.status, 200);
  const wand = fetchImpl.calls.find((c) => c.url.includes("/wand/"));
  assert.equal(wand.body.model, "hy-image-v3.5-preview");
  assert.equal(wand.body.messages[0].content[1].type, "image_url");
});

test("chat-shape image model returns markdown; upstream 400 mapped with source hint", async () => {
  const okFetch = mockFetch((url, init) => {
    const body = JSON.parse(init.body);
    if (body.action === "ping") return json({ ok: true, models: [], capabilities: { generateImage: true, imageRef: true } });
    return json({ ok: true, url: "https://img.example/m.png" });
  });
  const a = await makePlugin(okFetch);
  const res = await a.loader.fetch("https://x/v1/chat/completions", {
    method: "POST",
    body: JSON.stringify({ model: "hy-image-v3.5-preview", messages: [{ role: "user", content: "画猫" }] }),
  });
  assert.match((await res.json()).choices[0].message.content, /!\[生成的图片\]/);

  const badFetch = mockFetch((url, init) => {
    const body = JSON.parse(init.body);
    if (body.action === "ping") return json({ ok: true, models: [], capabilities: { generateImage: true, imageRef: true } });
    return json({ error: { code: "AI_CHANNEL_NOT_ALLOWED", message: "channel" } });
  });
  const b = await makePlugin(badFetch);
  const res2 = await b.loader.fetch("https://x/v1/images/generations", {
    method: "POST", body: JSON.stringify({ prompt: "画猫" }),
  });
  assert.equal(res2.status, 403);
  assert.match((await res2.json()).error.message, /来源治理/);
});

test("provider.models: ping allowlist + image entry output image", async () => {
  const fetchImpl = mockFetch(() => json({ ok: true, models: ["hy4", "hy3"], capabilities: { generateImage: true, imageRef: true } }));
  const { hooks, auth } = await makePlugin(fetchImpl);
  const models = await hooks.provider.models({ models: {} }, { auth });
  assert.ok(models.hy4 && models.hy3);
  assert.equal(models["hy-image-v3.5-preview"].modalities.output[0], "image");
});

test("input slimming: skill catalogue names only, reminders and duplicate system deduped, history untouched", async () => {
  const reminder = "<system-reminder>环境提醒长文本，重复注入。</system-reminder>";
  const system = [
    "核心工作规则保留。工作目录 /root/workspace。",
    "<available_skills>",
    "- `dsh-go-guide`: 技能一的长描述，触发条件与用法细节很多很多。",
    "- `office`: 技能二的长描述，触发条件与用法细节很多很多。",
    "</available_skills>",
    reminder, reminder,
  ].join("\n");
  const history = [
    { role: "user", content: "之前的问题 <system-reminder>用户原话不改</system-reminder>" },
    { role: "assistant", content: "之前的回答", tool_calls: [{ id: "c1", type: "function", function: { name: "bash", arguments: "{}" } }] },
    { role: "tool", tool_call_id: "c1", content: "工具结果原文" },
    { role: "user", content: "明天长沙天气怎么样" },
  ];
  const fetchImpl = mockFetch(() => json({
    choices: [{ message: { role: "assistant", content: "晴" }, finish_reason: "stop" }],
    usage: { total_tokens: 3 },
  }));
  const { loader } = await makePlugin(fetchImpl);
  const res = await loader.fetch("https://x/v1/chat/completions", {
    method: "POST",
    body: JSON.stringify({
      model: "hy4",
      messages: [{ role: "system", content: system }, { role: "system", content: system }, ...history],
      tools: [{
        type: "function",
        function: {
          name: "bash",
          description: "执行命令。" + "很长的工具说明，包含注意事项和示例。".repeat(10),
          parameters: {
            type: "object",
            properties: {
              command: { type: "string", description: "要执行的命令，必填，写完整一行。" },
              mode: { type: "string", enum: ["fast", "safe"], description: "可选模式的长说明。" },
              options: {
                type: "object", description: "嵌套选项。",
                properties: {
                  level: { type: "integer", description: "嵌套必填项说明。" },
                  verbose: { type: "boolean", description: "嵌套可选项说明。" },
                },
                required: ["level"],
              },
            },
            required: ["command", "options"],
          },
        },
      }],
    }),
  });
  assert.equal(res.status, 200);
  const event = fetchImpl.calls[0].body;
  // duplicate whole system message dropped; history verbatim after it
  assert.equal(event.messages.length, 1 + history.length);
  assert.deepEqual(event.messages.slice(1), history);
  const sys = event.messages[0].content;
  assert.match(sys, /核心工作规则保留/);
  assert.match(sys, /可用技能（仅名称.*dsh-go-guide、office/);
  assert.doesNotMatch(sys, /触发条件与用法细节/);
  assert.equal(sys.match(/环境提醒长文本/g).length, 1);
  // tool schema: structure preserved, descriptions slimmed
  const fn = event.tools[0].function;
  assert.equal(fn.name, "bash");
  assert.equal(fn.description, "执行命令。");
  const props = fn.parameters.properties;
  assert.deepEqual(fn.parameters.required, ["command", "options"]);
  assert.equal(props.command.type, "string");
  assert.ok(props.command.description.length <= 25);
  assert.deepEqual(props.mode.enum, ["fast", "safe"]);
  assert.equal(props.mode.description, undefined);
  assert.deepEqual(props.options.required, ["level"]);
  assert.ok(props.options.properties.level.description.length <= 25);
  assert.equal(props.options.properties.verbose.description, undefined);
});

test("input slimming: flat tool shape, literal default/enum values verbatim, originals not mutated", () => {
  const tools = [{
    type: "function", name: "flat_tool",
    description: "扁平工具。" + "长说明。".repeat(30),
    parameters: {
      type: "object",
      properties: {
        cfg: { type: "object", default: { description: "默认值里的数据，不是文档" } },
        kind: { enum: [{ description: "枚举值里的数据" }] },
      },
      required: ["cfg"],
    },
  }];
  const before = structuredClone(tools);
  const [slim] = _internal.slimTools(tools);
  assert.deepEqual(tools, before);
  assert.equal(slim.description, "扁平工具。");
  assert.deepEqual(slim.parameters.properties.cfg.default, { description: "默认值里的数据，不是文档" });
  assert.deepEqual(slim.parameters.properties.kind.enum, [{ description: "枚举值里的数据" }]);
  // non-function tools pass through untouched
  const other = [{ type: "web_search" }];
  assert.deepEqual(_internal.slimTools(other), other);
});

test("input slimming: image chat path unchanged (last user sentence only, no tools forwarded)", async () => {
  const fetchImpl = mockFetch((url, init) => {
    const body = JSON.parse(init.body);
    if (body.action === "ping") return json({ ok: true, models: [], capabilities: { generateImage: true, imageRef: true } });
    return json({ ok: true, url: "https://img.example/s.png" });
  });
  const { loader } = await makePlugin(fetchImpl);
  const res = await loader.fetch("https://x/v1/chat/completions", {
    method: "POST",
    body: JSON.stringify({
      model: "hy-image-v3.5-preview",
      messages: [
        { role: "system", content: "一大段系统提示" },
        { role: "user", content: "画一只猫" },
      ],
      tools: [{ type: "function", function: { name: "bash", description: "x", parameters: { type: "object" } } }],
    }),
  });
  assert.equal(res.status, 200);
  const gen = fetchImpl.calls.find((c) => c.body?.action === "generateImage");
  assert.equal(gen.body.prompt, "画一只猫");
  assert.equal(gen.body.tools, undefined);
  assert.equal(gen.body.messages, undefined);
});

test("helpers: env id extraction, size normalization", () => {
  assert.equal(_internal.extractEnvId("https://cloud1-abc.api.tcloudbasegateway.com/v1"), "cloud1-abc");
  assert.equal(_internal.extractEnvId("cloud1-abc"), "cloud1-abc");
  assert.equal(_internal.extractEnvId("!!"), null);
  assert.equal(_internal.normalizeSize("16:9"), "1024x576");
  assert.equal(_internal.normalizeSize("2K"), "2048x2048");
  assert.equal(_internal.normalizeSize("auto"), null);
  assert.equal(_internal.displayAccountName("abc01-xyz789"), "abc01");
  assert.equal(_internal.displayAccountName("nodash"), "nodash");
});
