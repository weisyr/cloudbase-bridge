/**
 * CloudBase Bridge 0.3.3 — Magpie provider plugin (upgraded build).
 *
 * One provider ("cloudbase") for Tencent CloudBase growth-plan models:
 *  - Text chat via the user-deployed aiProxy cloud function
 *    (POST https://{envId}.api.tcloudbasegateway.com/v1/functions/{name},
 *    Bearer <server API Key>), same login/metadata as 0.2.16 so an
 *    in-place update keeps the existing sign-in.
 *  - Hy Image 3.5 as a real image model (output:["image"], tag 生图):
 *    Magpie's /images/generations + /images/edits are answered here and
 *    translated to the cloud function's generateImage action (or the
 *    legacy generateImage function); reference images go through the
 *    function when it advertises imageRef, otherwise through the
 *    CloudBase wand HTTP endpoint. Selecting it as a chat model still
 *    returns a Markdown image (old DSH behaviour).
 *  - auth.usage hook so the account shows on Magpie's home 账号 page
 *    like the Muse plugin. CloudBase has NO API-key-accessible usage
 *    API for the growth-plan pack, so usage is honest local metering:
 *    tokens from chat responses + generated image count, persisted in
 *    the account metadata, shown against the plan totals
 *    (10亿 Token / 10万张).
 *    Optional login fields calibrate the baseline from the console
 *    and set the pack expiry date.
 *
 * No source spoofing: requests identify as this plugin; after the
 * 2026-12-24 source governance, direct API-key calls no longer spend
 * the growth-plan free pack (see README/NOTES).
 */

export const PLUGIN_VERSION = "0.3.3";
const PROVIDER_ID = "cloudbase"; // internal id unchanged: existing login/models keep working
const DISPLAY_NAME = "腾讯云CloudBase";
const ICON = "data:image/png;base64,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"; // official icon: https://cloudbase.net/img/favicon.png
const IMAGE_MODEL = "hy-image-v3.5-preview";
const IMAGE_FUNCTION = "generateImage";
const DEFAULT_FUNCTION = "aiProxy";
const TOKEN_TOTAL = 1_000_000_000;
const IMAGE_TOTAL = 100_000;
const TIMEOUT_MS = 170_000;
const MAX_EVENT_BYTES = 6 * 1024 * 1024;

const CATALOG = {
  "hy4-flash": { name: "Hunyuan 4 Flash", context: 1_000_000, output: 16_384, image: true },
  "hy4": { name: "Hunyuan 4", context: 1_000_000, output: 16_384, image: true },
  "hy4-preview": { name: "Hunyuan 4 Preview", context: 1_000_000, output: 16_384, image: true },
  "hy3": { name: "Hunyuan 3", context: 262_144, output: 16_384, image: false },
  "deepseek-v4.1-flash": { name: "DeepSeek V4.1 Flash", context: 1_000_000, output: 16_384, image: true },
  "deepseek-v4.1-flash-1017": { name: "DeepSeek V4.1 Flash 1017", context: 1_000_000, output: 16_384, image: true },
};

const IMAGE_ENTRY = {
  name: "Hy Image 3.5",
  tag: "生图",
  tool_call: false,
  modalities: { input: ["text", "image"], output: ["image"] },
  limit: { context: 0, output: 0 },
  cost: { input: 0, output: 0, cache_read: 0, cache_write: 0 },
};

const isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : 0);
const trunc = (s, n) => (s.length <= n ? s : s.slice(0, n) + "…");

/* ---- input slimming (v0.3.3) ----
 * DSH assembles a huge injected preamble every turn (full skill
 * catalogue, repeated system-reminder blocks, ~52 tools with long
 * descriptions) and the text path used to forward it verbatim, so one
 * short user sentence counted as tens of thousands of input chars
 * against the growth-plan Token pack. Slim only the recognised
 * injected parts, same approach as the Muse plugin v0.2.14:
 * - system/developer messages: skill catalogue keeps names only (the
 *   skill tool loads full text on demand when the user names one),
 *   duplicate system-reminder blocks and whole duplicate system
 *   messages are dropped after the first copy. Core rules, AGENTS
 *   text and workspace/session info stay untouched.
 * - tools: description keeps the first sentence (<=70 chars);
 *   parameter descriptions are dropped except a short gloss on
 *   required params. Schema structure (type/properties/required/
 *   enum/nesting) is preserved exactly, so native tool calling and
 *   argument construction are unaffected.
 * History, the user's own words and tool results are never touched;
 * the image path does not go through here at all. */
const TOOL_DESC_CHARS = 70;
const PARAM_DESC_CHARS = 24;

function shortDesc(text, limit) {
  const value = String(text ?? "").replace(/\s+/g, " ").trim();
  if (value.length <= limit) return value;
  const sentence = /^[^。！？.!?]{4,}?[。！？.!?]/.exec(value)?.[0];
  if (sentence && sentence.length <= limit) return sentence;
  return value.slice(0, limit) + "…";
}

function slimInjectedText(text, seenReminders) {
  let value = String(text ?? "");
  value = value.replace(/<available_skills>([\s\S]*?)<\/available_skills>/g, (_m, inner) => {
    const names = [];
    for (const line of inner.split("\n")) {
      const hit = /^\s*-\s*`?([A-Za-z0-9][\w-]*)`?\s*:/.exec(line);
      if (hit && !names.includes(hit[1])) names.push(hit[1]);
    }
    return names.length
      ? `可用技能（仅名称，详情已省略；需要时用 skill 工具按名加载）：${names.join("、")}`
      : "（技能目录已省略）";
  });
  value = value.replace(/<system-reminder>([\s\S]*?)<\/system-reminder>/g, (whole) => {
    const key = whole.replace(/\s+/g, " ").trim();
    if (seenReminders.has(key)) return "（重复的环境提醒已省略）";
    seenReminders.add(key);
    return whole;
  });
  return value;
}

function slimMessages(messages) {
  if (!Array.isArray(messages)) return messages;
  const seenReminders = new Set();
  const seenSystem = new Set();
  const out = [];
  for (const message of messages) {
    const role = isObj(message) ? String(message.role ?? "").trim().toLowerCase() : "";
    if (role !== "system" && role !== "developer") { out.push(message); continue; }
    // Judge duplicates on the pre-slim text: after slimming, a second
    // copy differs from the first (its reminders became placeholders).
    const key = `${role}\n${JSON.stringify(message.content)}`;
    if (seenSystem.has(key)) continue; // whole duplicate system message
    seenSystem.add(key);
    let content = message.content;
    if (typeof content === "string") {
      content = slimInjectedText(content, seenReminders);
    } else if (Array.isArray(content)) {
      content = content.map((part) => {
        if (isObj(part) && (part.type === "text" || part.type === "input_text") && typeof part.text === "string")
          return { ...part, text: slimInjectedText(part.text, seenReminders) };
        return part;
      });
    }
    out.push(content === message.content ? message : { ...message, content });
  }
  return out;
}

// Deep-copy a JSON Schema, dropping parameter descriptions except a
// short gloss where keepDesc (a required property). Every structural
// field is preserved; recursion follows properties/items/combinators
// and any other nested schema position generically.
function slimSchema(node, keepDesc = false, depth = 0) {
  if (Array.isArray(node)) return node.map((v) => slimSchema(v, false, depth + 1));
  if (!isObj(node) || depth > 16) return node;
  const required = new Set(Array.isArray(node.required) ? node.required : []);
  const out = {};
  for (const [key, value] of Object.entries(node)) {
    if (key === "description" && typeof value === "string") {
      if (keepDesc && value.trim()) out.description = shortDesc(value, PARAM_DESC_CHARS);
      continue;
    }
    // Literal values, not schemas: keep verbatim (a "description" key
    // inside a default/enum value is data, not documentation).
    if (key === "enum" || key === "const" || key === "default" || key === "examples" || key === "example") {
      out[key] = value;
      continue;
    }
    if (key === "properties" && isObj(value)) {
      out.properties = Object.fromEntries(Object.entries(value)
        .map(([name, spec]) => [name, slimSchema(spec, required.has(name), depth + 1)]));
      continue;
    }
    out[key] = slimSchema(value, false, depth + 1);
  }
  return out;
}

function slimTools(tools) {
  if (!Array.isArray(tools)) return tools;
  return tools.map((tool) => {
    if (!isObj(tool) || (tool.type !== undefined && tool.type !== "function")) return tool;
    const fn = isObj(tool.function) ? tool.function : tool;
    if (typeof fn.name !== "string" || !fn.name) return tool;
    const slimFn = { ...fn };
    if (typeof fn.description === "string") slimFn.description = shortDesc(fn.description, TOOL_DESC_CHARS);
    if (fn.parameters !== undefined) slimFn.parameters = slimSchema(fn.parameters);
    return fn === tool ? slimFn : { ...tool, function: slimFn };
  });
}

function modelEntry(spec) {
  return {
    name: spec.name,
    limit: { context: spec.context, output: spec.output },
    tool_call: true,
    modalities: { input: spec.image ? ["text", "image"] : ["text"], output: ["text"] },
    cost: { input: 0, output: 0, cache_read: 0, cache_write: 0 },
  };
}

function normalizeModel(raw) {
  if (typeof raw !== "string") return null;
  let m = raw.trim();
  for (let i = 0; i < 8; i++) {
    if (m.startsWith("cloudbase/")) m = m.slice(10);
    else if (m.startsWith("cloudbase-plugin/")) m = m.slice(17);
    else break;
  }
  return m || null;
}

/** Accept a bare env id or a pasted gateway URL. */
function extractEnvId(value) {
  if (typeof value !== "string") return null;
  const v = value.trim();
  const host = /^https?:\/\/([A-Za-z0-9][A-Za-z0-9_-]*)\.api(?:\.intl)?\.tcloudbasegateway\.com/i.exec(v);
  if (host) return host[1];
  return /^[A-Za-z0-9][A-Za-z0-9_-]{2,63}$/.test(v) ? v : null;
}

function resolveCfg(auth, options) {
  const key = typeof auth?.key === "string" && auth.key ? auth.key : null;
  if (!key) return null;
  const md = isObj(auth?.metadata) ? auth.metadata : {};
  const envId = extractEnvId(md.envId) ?? extractEnvId(options?.envId);
  if (!envId) return null;
  const fnRaw = typeof md.functionName === "string" && md.functionName.trim() ? md.functionName.trim()
    : typeof options?.functionName === "string" && options.functionName.trim() ? options.functionName.trim() : DEFAULT_FUNCTION;
  if (!/^[a-zA-Z][a-zA-Z0-9_-]{0,58}[a-zA-Z0-9]$/.test(fnRaw)) return null;
  const region = md.region === "intl" || options?.region === "intl" ? "intl" : "cn";
  const base = typeof options?.gatewayBaseUrl === "string" && options.gatewayBaseUrl
    ? options.gatewayBaseUrl.replace(/\/+$/, "")
    : `https://${envId}.api${region === "intl" ? ".intl" : ""}.tcloudbasegateway.com`;
  return { key, envId, functionName: fnRaw, region, base, metadata: md };
}

function errRes(status, message, code) {
  const type = status === 400 ? "invalid_request_error" : status === 401 ? "authentication_error"
    : status === 403 ? "permission_error" : status === 404 ? "not_found_error"
    : status === 429 ? "rate_limit_error" : "api_error";
  return new Response(JSON.stringify({ error: { message, type, code: code ?? String(status) } }),
    { status, headers: { "content-type": "application/json" } });
}

function mapUpstreamError(status, code, message, fnName) {
  const c = code ?? `HTTP_${status}`;
  const up = trunc(message ?? "(no message)", 300);
  if (["PERMISSION_DENIED", "ACTION_FORBIDDEN", "INVALID_TOKEN", "TOKEN_EXPIRED"].includes(c))
    return errRes(401, `CloudBase 拒绝了 API Key（${c}），请重新登录填写服务端 API Key。上游：${up}`, c);
  if (c === "EXCEED_AUTHORITY")
    return errRes(403, `云函数拒绝调用（EXCEED_AUTHORITY），请检查 ${fnName} 的安全规则。上游：${up}`, c);
  if (["FUNCTIONS_NOT_FOUND", "FUNCTIONS_QUALIFIER_NOT_FOUND"].includes(c))
    return errRes(404, `云函数不存在（${c}），请先把 ${fnName} 部署到该环境。上游：${up}`, c);
  if (c === "AI_CHANNEL_NOT_ALLOWED")
    return errRes(403, `CloudBase 拒绝该 AI 调用来源（AI_CHANNEL_NOT_ALLOWED）。12 月 24 日来源治理后直连调用不再消耗成长计划免费包，请确认调用来源与套餐。上游：${up}`, c);
  if (["AI_MODEL_NOT_SUPPORTED", "AI_MODEL_DISABLED", "AI_MODEL_NOT_FOUND", "MODEL_NOT_ALLOWED"].includes(c))
    return errRes(404, `模型被 CloudBase 拒绝（${c}），请确认该环境已启用此模型。上游：${up}`, c);
  if (["EXCEED_TOKEN_QUOTA_LIMIT", "EXCEED_QUOTA"].includes(c))
    return errRes(429, `CloudBase AI 额度已用完（${c}）。上游：${up}`, c);
  if (status === 429 || /RATE_LIMIT|CONCURRENT|TOO_MANY/.test(c))
    return errRes(429, `CloudBase 限流（${c}），稍后重试。上游：${up}`, c);
  if (c === "FUNCTIONS_TIME_LIMIT_EXCEEDED")
    return errRes(504, `云函数 ${fnName} 超时，请检查函数超时设置。上游：${up}`, c);
  return errRes(status >= 500 ? 502 : status, `CloudBase 请求失败（${c}）。上游：${up}`, c);
}

/* ---------------- local metering ---------------- */

function localUsageOf(metadata) {
  const u = isObj(metadata?.localUsage) ? metadata.localUsage : {};
  return {
    tokenUsed: num(u.tokenUsed),
    imageUsed: num(u.imageUsed),
    unmetered: num(u.unmetered),
    startedAt: typeof u.startedAt === "string" ? u.startedAt : null,
    byModel: isObj(u.byModel) ? u.byModel : {},
  };
}

function baselineOf(metadata, key) {
  const v = metadata?.[key];
  const n = typeof v === "string" ? Number(v.replace(/[,_，\s]/g, "")) : v;
  return typeof n === "number" && Number.isFinite(n) && n >= 0 ? n : 0;
}

function expiryOf(metadata) {
  const raw = typeof metadata?.planExpiresAt === "string" ? metadata.planExpiresAt.trim() : "";
  if (!raw) return null;
  const t = Date.parse(/^\d{4}-\d{2}-\d{2}$/.test(raw) ? `${raw}T23:59:59+08:00` : raw);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}

// Account display name: only the part before the first '-' of the env id
// (internal env id for API calls is unchanged; no '-' -> as-is).
function displayAccountName(envId) {
  const s = typeof envId === "string" ? envId : "";
  const i = s.indexOf("-");
  return i > 0 ? s.slice(0, i) : s;
}

function usageWindows(metadata) {
  const local = localUsageOf(metadata);
  const tokenUsed = baselineOf(metadata, "baselineTokenUsed") + local.tokenUsed;
  const imageUsed = baselineOf(metadata, "baselineImageUsed") + local.imageUsed;
  const expiry = expiryOf(metadata);
  const windows = [
    {
      name: "成长计划 Token",
      used: Math.min(100, (tokenUsed / TOKEN_TOTAL) * 100),
      amount: tokenUsed, limit: TOKEN_TOTAL, unit: "词元",
      ...(expiry ? { resetsAt: expiry } : {}),
      aside: true,
    },
    {
      name: "生图张数",
      used: Math.min(100, (imageUsed / IMAGE_TOTAL) * 100),
      amount: imageUsed, limit: IMAGE_TOTAL, unit: "张",
      ...(expiry ? { resetsAt: expiry } : {}),
      aside: true,
    },
  ];
  return windows;
}

/* ---------------- size handling ---------------- */

function normalizeSize(raw) {
  if (typeof raw !== "string" || !raw.trim() || raw.trim() === "auto") return null;
  const v = raw.trim().toLowerCase();
  const wh = /^(\d{3,5})x(\d{3,5})$/.exec(v);
  if (wh) return `${wh[1]}x${wh[2]}`;
  const ratio = /^(\d{1,3}):(\d{1,3})$/.exec(v);
  if (ratio) {
    const w = Number(ratio[1]), h = Number(ratio[2]);
    const scale = 1024 / Math.max(w, h);
    const snap = (n) => Math.max(256, Math.round((n * scale) / 8) * 8);
    return `${snap(w)}x${snap(h)}`;
  }
  const tier = /^([124])k$/.exec(v);
  if (tier) { const s = Number(tier[1]) * 1024; return `${s}x${s}`; }
  return null;
}

function ratioSuffix(size) {
  if (!size) return "";
  const [w, h] = size.split("x").map(Number);
  let a = w, b = h;
  while (b) [a, b] = [b, a % b];
  return `\n宽高比 ${w / a}:${h / a}`;
}

/* ---------------- plugin ---------------- */

export const CloudbaseBridge = async (input = {}, options = {}) => {
  const client = input?.client;
  const fetchImpl = typeof options?.fetchImpl === "function" ? options.fetchImpl : fetch;
  const magpieOpts = isObj(input?.magpie?.options) ? input.magpie.options : {};
  const optionOn = (key, dflt) => {
    const v = input?.magpie?.option?.(PROVIDER_ID, key);
    if (typeof v === "boolean") return v;
    if (typeof options?.[key] === "boolean") return options[key];
    if (typeof magpieOpts?.[key] === "boolean") return magpieOpts[key];
    return dflt;
  };
  const imageEnabled = () => optionOn("image_generation", true);
  const inlineEnabled = () => optionOn("image_inline_preview", false);

  // Latest auth object per env, for metering write-back (auth.set replaces
  // the whole object, so the write must carry every field).
  const knownAuth = new Map();
  const lastPersist = new Map();
  const pingCache = new Map();
  const queues = new Map();

  function remember(auth) {
    const cfg = resolveCfg(auth, options);
    if (cfg && auth) knownAuth.set(cfg.envId, auth);
    return cfg;
  }

  async function persistMetering(cfg, force) {
    const auth = knownAuth.get(cfg.envId);
    if (!auth || typeof client?.auth?.set !== "function") return;
    const now = Date.now();
    if (!force && now - (lastPersist.get(cfg.envId) ?? 0) < 30_000) return;
    lastPersist.set(cfg.envId, now);
    try {
      await client.auth.set({ path: { id: PROVIDER_ID }, body: auth });
    } catch { /* bookkeeping must never break a request */ }
  }

  function meter(cfg, delta) {
    const auth = knownAuth.get(cfg.envId);
    if (!auth) return;
    const md = isObj(auth.metadata) ? auth.metadata : (auth.metadata = {});
    const u = localUsageOf(md);
    u.tokenUsed += num(delta.tokens);
    u.imageUsed += num(delta.images);
    u.unmetered += num(delta.unmetered);
    if (!u.startedAt) u.startedAt = new Date().toISOString();
    if (delta.model && delta.tokens) u.byModel[delta.model] = num(u.byModel[delta.model]) + delta.tokens;
    md.localUsage = u;
    void persistMetering(cfg, delta.images > 0);
  }

  function queued(envId, task) {
    const prev = queues.get(envId) ?? Promise.resolve();
    const run = prev.then(task, task);
    queues.set(envId, run.catch(() => {}));
    return run;
  }

  async function invokeFunction(cfg, fnName, event, signal) {
    const res = await fetchImpl(`${cfg.base}/v1/functions/${encodeURIComponent(fnName)}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        "user-agent": `opencode-cloudbase-bridge/${PLUGIN_VERSION}`,
        authorization: `Bearer ${cfg.key}`,
      },
      body: JSON.stringify(event),
      signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]) : AbortSignal.timeout(TIMEOUT_MS),
    });
    const text = await res.text().catch(() => "");
    let parsed = null;
    try { parsed = JSON.parse(text); } catch { /* handled below */ }
    if (!res.ok) {
      const code = isObj(parsed) && typeof parsed.code === "string" ? parsed.code : undefined;
      const message = isObj(parsed) && typeof parsed.message === "string" ? parsed.message : text;
      return { error: mapUpstreamError(res.status, code, message, fnName) };
    }
    if (!isObj(parsed)) return { error: errRes(502, `云函数 ${fnName} 返回了非 JSON 内容，请确认部署的是本插件的函数版本。`, "INVALID_FUNCTION_JSON") };
    if (isObj(parsed.error)) {
      const code = typeof parsed.error.code === "string" ? parsed.error.code : "UPSTREAM_ERROR";
      const message = typeof parsed.error.message === "string" ? parsed.error.message : "云函数返回错误";
      const status = code === "INVALID_REQUEST" || code === "IMAGE_INPUT_NOT_SUPPORTED" ? 400
        : code === "AI_CHANNEL_NOT_ALLOWED" ? 403
        : /MODEL/.test(code) ? 404 : /QUOTA/.test(code) || code === "429" ? 429 : 502;
      return { error: mapUpstreamError(status, code, message, fnName) };
    }
    if (parsed.ok === false) {
      const code = typeof parsed.code === "string" ? parsed.code : "IMAGE_FAILED";
      const message = typeof parsed.message === "string" ? parsed.message : "生图函数返回失败";
      return { error: mapUpstreamError(502, code, message, fnName) };
    }
    return { result: parsed };
  }

  async function ping(cfg, signal) {
    const hit = pingCache.get(cfg.envId);
    if (hit && hit.until > Date.now()) return hit.value;
    const { result, error } = await invokeFunction(cfg, cfg.functionName, { action: "ping" }, signal)
      .catch((e) => ({ error: e }));
    const value = result && result.ok === true ? result : null;
    pingCache.set(cfg.envId, { value, until: Date.now() + (value ? 300_000 : 60_000) });
    return value;
  }

  /* ---- image generation core: returns {url} or {error:Response} ---- */
  async function generateOne(cfg, { prompt, size, refs }, signal) {
    const p = await ping(cfg, signal).catch(() => null);
    const caps = isObj(p?.capabilities) ? p.capabilities : {};
    if (refs.length > 0 && caps.imageRef !== true) {
      // Deployed function cannot take reference images: wand HTTP endpoint.
      const content = [{ type: "text", text: prompt },
        ...refs.slice(0, 4).map((url) => ({ type: "image_url", image_url: { url } }))];
      const res = await fetchImpl(`${cfg.base}/v1/ai/cloudbase/wand/hunyuan-image/v35-generation`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${cfg.key}` },
        body: JSON.stringify({ model: IMAGE_MODEL, messages: [{ role: "user", content }], ...(size ? { size } : {}) }),
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]) : AbortSignal.timeout(TIMEOUT_MS),
      }).catch((e) => ({ ok: false, status: 502, text: async () => String(e?.message ?? e) }));
      const text = await res.text().catch(() => "");
      let parsed = null;
      try { parsed = JSON.parse(text); } catch { /* below */ }
      if (!res.ok) return { error: mapUpstreamError(res.status, parsed?.code, parsed?.message ?? text, "wand") };
      const url = parsed?.choices?.[0]?.delta?.image?.url ?? parsed?.data?.[0]?.url;
      if (typeof url !== "string" || !/^https:\/\//.test(url))
        return { error: errRes(502, `CloudBase 生图返回 200 但没有图片地址：${trunc(text, 200)}`, "NO_IMAGE_URL") };
      return { url };
    }
    const event = { prompt: prompt + ratioSuffix(size), ...(size ? { size } : {}), ...(refs.length ? { images: refs.slice(0, 4) } : {}) };
    const viaUnified = caps.generateImage === true;
    const { result, error } = await invokeFunction(
      cfg, viaUnified ? cfg.functionName : IMAGE_FUNCTION,
      viaUnified ? { action: "generateImage", ...event } : event, signal);
    if (error) return { error };
    const url = result.url ?? result?.choices?.[0]?.delta?.image?.url ?? result?.data?.[0]?.url;
    if (typeof url !== "string" || !/^https:\/\//.test(url))
      return { error: errRes(502, "生图函数没有返回 HTTPS 图片地址，请确认云函数已更新到本插件版本。", "NO_IMAGE_URL") };
    return { url };
  }

  async function imagesResponse(cfg, body, signal) {
    const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
    if (!prompt) return errRes(400, "生图请求缺少 prompt。", "INVALID_REQUEST");
    const refs = [];
    const rawRefs = Array.isArray(body.images) ? body.images : Array.isArray(body.image) ? body.image : body.image ? [body.image] : [];
    for (const r of rawRefs) {
      const url = typeof r === "string" ? r : typeof r?.image_url === "string" ? r.image_url
        : typeof r?.image_url?.url === "string" ? r.image_url.url : typeof r?.url === "string" ? r.url : null;
      if (url) refs.push(url);
    }
    const size = normalizeSize(body.size);
    const n = Math.min(4, Math.max(1, Number.isInteger(body.n) ? body.n : 1));
    const wantUrl = body.response_format === "url";
    const settled = await Promise.allSettled(
      Array.from({ length: n }, () => generateOne(cfg, { prompt, size, refs }, signal)));
    const urls = [];
    let firstError = null;
    for (const s of settled) {
      if (s.status === "fulfilled" && s.value.url) urls.push(s.value.url);
      else if (!firstError) firstError = s.status === "fulfilled" ? s.value.error : errRes(502, String(s.reason?.message ?? s.reason), "IMAGE_FAILED");
    }
    if (urls.length === 0) return firstError ?? errRes(502, "生图失败。", "IMAGE_FAILED");
    meter(cfg, { images: urls.length, model: IMAGE_MODEL });
    const data = [];
    for (const url of urls) {
      if (wantUrl) { data.push({ url }); continue; }
      try {
        const img = await fetchImpl(url, { signal: AbortSignal.timeout(60_000) });
        if (!img.ok) throw new Error(String(img.status));
        const buf = Buffer.from(await img.arrayBuffer());
        data.push({ b64_json: buf.toString("base64") });
      } catch { data.push({ url }); }
    }
    return new Response(JSON.stringify({ created: Math.floor(Date.now() / 1000), data }),
      { status: 200, headers: { "content-type": "application/json" } });
  }

  function chatResponse(completion, echoModel, stream) {
    const message = completion.choices[0].message;
    const finish = completion.choices[0].finish_reason ?? "stop";
    if (!stream) {
      return new Response(JSON.stringify({ ...completion, model: echoModel }),
        { status: 200, headers: { "content-type": "application/json" } });
    }
    const enc = new TextEncoder();
    const base = { id: completion.id ?? `chatcmpl-${Date.now().toString(36)}`, object: "chat.completion.chunk",
      created: completion.created ?? Math.floor(Date.now() / 1000), model: echoModel };
    const frames = [];
    const frame = (delta, fr, usage) => frames.push(`data: ${JSON.stringify({ ...base,
      choices: [{ index: 0, delta, finish_reason: fr }], ...(usage ? { usage } : {}) })}\n\n`);
    frame({ role: "assistant", content: "" }, null);
    if (message.reasoning_content) frame({ reasoning_content: message.reasoning_content }, null);
    if (typeof message.content === "string" && message.content) frame({ content: message.content }, null);
    (message.tool_calls ?? []).forEach((call, index) => frame({ tool_calls: [{ index, ...call }] }, null));
    frame({}, finish, completion.usage);
    frames.push("data: [DONE]\n\n");
    return new Response(new ReadableStream({ start(c) { for (const f of frames) c.enqueue(enc.encode(f)); c.close(); } }),
      { status: 200, headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache" } });
  }

  async function handleFetch(cfg, url, init) {
    const path = (() => { try { return new URL(url).pathname; } catch { return String(url); } })();
    const signal = init?.signal;
    if ((init?.method ?? "GET").toUpperCase() !== "POST")
      return errRes(405, "腾讯云CloudBase只处理 POST 请求。", "METHOD_NOT_ALLOWED");

    // ---- images API ----
    if (/\/images\/(generations|edits)\/?$/.test(path)) {
      if (!imageEnabled()) return errRes(403, "生图已在插件设置中关闭（image_generation）。", "IMAGE_DISABLED");
      let body = null;
      if (typeof FormData !== "undefined" && init.body instanceof FormData) {
        body = { images: [] };
        for (const [k, v] of init.body.entries()) {
          if (v && typeof v === "object" && typeof v.arrayBuffer === "function") {
            const buf = Buffer.from(await v.arrayBuffer());
            body.images.push(`data:${v.type || "image/png"};base64,${buf.toString("base64")}`);
          } else body[k] = v;
        }
        if (typeof body.n === "string") body.n = Number(body.n);
      } else {
        const raw = typeof init.body === "string" ? init.body
          : init.body instanceof Uint8Array ? new TextDecoder().decode(init.body) : "";
        try { body = JSON.parse(raw); } catch { return errRes(400, "生图请求体不是合法 JSON。", "INVALID_REQUEST"); }
      }
      if (!isObj(body)) return errRes(400, "生图请求体必须是 JSON 对象。", "INVALID_REQUEST");
      return queued(cfg.envId, () => imagesResponse(cfg, body, signal));
    }

    // ---- chat completions ----
    const raw = typeof init?.body === "string" ? init.body
      : init?.body instanceof Uint8Array ? new TextDecoder().decode(init.body) : "";
    let body = null;
    try { body = JSON.parse(raw); } catch { return errRes(400, "请求体不是合法 JSON（应为 Chat Completions 对象）。", "INVALID_REQUEST"); }
    if (!isObj(body) || !Array.isArray(body.messages))
      return errRes(400, "请求体必须是带 model 和 messages 的 Chat Completions 对象。", "INVALID_REQUEST");
    const rawModel = typeof body.model === "string" ? body.model : String(body.model ?? "");
    const model = normalizeModel(rawModel);
    if (!model) return errRes(400, "缺少模型 id。", "INVALID_REQUEST");
    const stream = body.stream === true;

    // Image model picked as chat model: prompt -> Markdown image (old DSH path).
    if (model === IMAGE_MODEL) {
      if (!imageEnabled()) return errRes(403, "生图已在插件设置中关闭（image_generation）。", "IMAGE_DISABLED");
      const lastUser = [...body.messages].reverse().find((m) => isObj(m) && m.role === "user");
      const parts = Array.isArray(lastUser?.content) ? lastUser.content : null;
      const prompt = typeof lastUser?.content === "string" ? lastUser.content.trim()
        : parts ? parts.filter((p) => p?.type === "text").map((p) => p.text).join("\n").trim() : "";
      const refs = parts ? parts.filter((p) => p?.type === "image_url")
        .map((p) => (typeof p.image_url === "string" ? p.image_url : p.image_url?.url)).filter(Boolean) : [];
      if (!prompt) return errRes(400, "生图需要一条非空的用户提示词。", "INVALID_IMAGE_PROMPT");
      return queued(cfg.envId, async () => {
        const { url, error } = await generateOne(cfg, { prompt, size: normalizeSize(body.size), refs }, signal);
        if (error) return error;
        meter(cfg, { images: 1, model: IMAGE_MODEL });
        const content = inlineEnabled() || true ? `![生成的图片](<${url}>)\n\n[打开原图](<${url}>)` : url;
        return chatResponse({ id: `chatcmpl-${Date.now().toString(36)}`, created: Math.floor(Date.now() / 1000),
          choices: [{ message: { role: "assistant", content }, finish_reason: "stop" }] }, rawModel, stream);
      });
    }

    if (!Object.hasOwn(CATALOG, model))
      return errRes(404, `模型 "${trunc(model, 64)}" 不在腾讯云CloudBase目录中。已知模型：${Object.keys(CATALOG).join(", ")}。`, "MODEL_NOT_ALLOWED");

    const event = { action: "chat", model, messages: slimMessages(body.messages) };
    if (body.reasoning_effort != null) event.reasoning_effort = body.reasoning_effort;
    if (body.thinking != null) event.thinking = body.thinking;
    if (typeof body.temperature === "number") event.temperature = body.temperature;
    if (typeof body.top_p === "number") event.topP = body.top_p;
    const maxTokens = typeof body.max_completion_tokens === "number" ? body.max_completion_tokens : body.max_tokens;
    if (Number.isInteger(maxTokens) && maxTokens > 0) event.maxTokens = maxTokens;
    if (Array.isArray(body.tools) && body.tools.length) {
      event.tools = slimTools(body.tools);
      if (body.tool_choice != null) event.toolChoice = body.tool_choice;
    }
    if (new TextEncoder().encode(JSON.stringify(event)).byteLength > MAX_EVENT_BYTES)
      return errRes(413, "对话内容超过云函数 6MB 事件上限，请精简历史后重试。", "PAYLOAD_TOO_LARGE");

    return queued(cfg.envId, async () => {
      for (let attempt = 0; ; attempt++) {
        const { result, error } = await invokeFunction(cfg, cfg.functionName, event, signal)
          .catch((e) => ({ error: signal?.aborted ? null : errRes(502, `连不上 CloudBase 网关：${trunc(String(e?.message ?? e), 200)}`, "NETWORK_ERROR"), thrown: e }));
        if (error) {
          if (error.status === 429 && attempt < 2 && !signal?.aborted) {
            await new Promise((r) => setTimeout(r, 2500 * (attempt + 1)));
            continue;
          }
          return error;
        }
        if (!Array.isArray(result.choices) || !isObj(result.choices[0]?.message))
          return errRes(502, "aiProxy 回复缺少 choices[0].message，请确认部署的函数与本插件版本匹配。", "INVALID_FUNCTION_RESPONSE");
        const usage = isObj(result.usage) ? result.usage : null;
        const tokens = usage ? num(usage.total_tokens) || num(usage.prompt_tokens) + num(usage.completion_tokens) : 0;
        meter(cfg, tokens ? { tokens, model } : { unmetered: 1, model });
        return chatResponse(result, rawModel, stream);
      }
    });
  }

  return {
    config: async (cfg) => {
      cfg.provider ??= {};
      const was = isObj(cfg.provider[PROVIDER_ID]) ? cfg.provider[PROVIDER_ID] : {};
      cfg.provider[PROVIDER_ID] = {
        name: DISPLAY_NAME,
        npm: "@ai-sdk/openai-compatible",
        api: "https://placeholder.api.tcloudbasegateway.com/v1",
        ...was,
        models: {
          ...Object.fromEntries(Object.entries(CATALOG).map(([id, s]) => [id, modelEntry(s)])),
          ...(imageEnabled() ? { [IMAGE_MODEL]: IMAGE_ENTRY } : {}),
          ...(isObj(was.models) ? was.models : {}),
          ...(imageEnabled() ? { [IMAGE_MODEL]: IMAGE_ENTRY } : {}),
        },
      };
    },

    auth: {
      provider: PROVIDER_ID,
      icon: ICON,
      maxConcurrency: 1,
      options: [
        { key: "image_generation", label: "启用生图 / Image generation",
          description: "Hy Image 3.5 作为生图模型接入 Magpie 生图设置；每次生成消耗生图额度。默认开启。",
          default: true, filtersModels: true },
        { key: "image_inline_preview", label: "始终显示图片预览 / Always show image previews",
          description: "聊天里选生图模型时用 Markdown 显示图片。", default: false },
      ],
      methods: [{
        type: "api",
        label: "CloudBase API Key（服务端）",
        placeholder: "粘贴 CloudBase 服务端 API Key",
        prompts: [
          { type: "text", key: "envId",
            message: "CloudBase 环境 ID / Environment ID（粘完整网关地址也可）",
            validate: (v) => (extractEnvId(typeof v === "string" ? v : "") ? undefined : "环境 ID 应为 3-64 位字母、数字、- 或 _") },
          { type: "select", key: "region", message: "环境区域 / Environment region",
            options: [{ label: "中国大陆 (default)", value: "cn" }, { label: "国际站 (Singapore etc.)", value: "intl" }] },
          { type: "text", key: "functionName",
            message: `云函数名 / Cloud function name（回车默认 "${DEFAULT_FUNCTION}"）`,
            validate: (v) => {
              const s = typeof v === "string" ? v.trim() : "";
              return !s || /^[a-zA-Z][a-zA-Z0-9_-]{0,58}[a-zA-Z0-9]$/.test(s) ? undefined : "函数名格式不正确";
            } },
          { type: "text", key: "planExpiresAt",
            message: "成长计划资源包到期日（可选，YYYY-MM-DD；报名日 + 6 个月）",
            validate: (v) => {
              const s = typeof v === "string" ? v.trim() : "";
              return !s || /^\d{4}-\d{2}-\d{2}$/.test(s) ? undefined : "日期格式应为 YYYY-MM-DD";
            } },
          { type: "text", key: "baselineTokenUsed",
            message: "校准：控制台显示的 Token 已用量（可选，纯数字；不填按 0）",
            validate: (v) => {
              const s = typeof v === "string" ? v.trim().replace(/[,_，\s]/g, "") : "";
              return !s || /^\d+$/.test(s) ? undefined : "请填纯数字";
            } },
          { type: "text", key: "baselineImageUsed",
            message: "校准：控制台显示的生图已用张数（可选，纯数字；不填按 0）",
            validate: (v) => {
              const s = typeof v === "string" ? v.trim().replace(/[,_，\s]/g, "") : "";
              return !s || /^\d+$/.test(s) ? undefined : "请填纯数字";
            } },
        ],
      }],

      async usage(getAuth) {
        let auth;
        try { auth = await getAuth(); } catch { return { error: "CloudBase 登录凭据读不到" }; }
        const cfg = remember(auth);
        if (!cfg) return { plan: "微信 AI 小程序成长计划", windows: [], signIn: "kept",
          error: "未登录或环境 ID 缺失：请在供应商页登录腾讯云CloudBase（API Key + 环境 ID）" };
        const expiry = expiryOf(cfg.metadata);
        return {
          plan: "微信 AI 小程序成长计划",
          user: displayAccountName(cfg.envId),
          ...(expiry ? { until: expiry } : {}),
          windows: usageWindows(cfg.metadata),
          signIn: "kept",
        };
      },

      async loader(getAuth) {
        const auth = await getAuth().catch(() => undefined);
        const cfg = remember(auth);
        if (!cfg) return {};
        return {
          baseURL: cfg.base,
          apiKey: cfg.key,
          fetch: (url, init) => handleFetch(cfg, typeof url === "string" ? url : url?.url ?? String(url), init),
        };
      },
    },

    provider: {
      id: PROVIDER_ID,
      async models(provider, ctx) {
        const base = isObj(provider?.models) ? provider.models : {};
        const cfg = remember(ctx?.auth);
        const withImage = (models) => {
          if (!imageEnabled()) { const { [IMAGE_MODEL]: _, ...rest } = models; return rest; }
          const entry = isObj(base[IMAGE_MODEL]) && isObj(base[IMAGE_MODEL].capabilities)
            ? { ...base[IMAGE_MODEL], name: IMAGE_ENTRY.name, tag: "生图",
                capabilities: { ...base[IMAGE_MODEL].capabilities, toolcall: false,
                  input: { text: true, image: true }, output: { text: false, image: true } } }
            : IMAGE_ENTRY;
          return { ...models, [IMAGE_MODEL]: entry };
        };
        if (!cfg) return withImage({ ...base });
        const p = await ping(cfg).catch(() => null);
        const ids = Array.isArray(p?.models) ? p.models.filter((m) => typeof m === "string" && m !== IMAGE_MODEL) : [];
        if (!ids.length) return withImage({ ...base });
        const out = {};
        for (const id of ids) {
          const spec = CATALOG[id];
          out[id] = isObj(base[id]) ? { ...base[id] } : spec ? modelEntry(spec)
            : { name: id, limit: { context: 131_072, output: 16_384 }, tool_call: true,
                modalities: { input: ["text", "image"], output: ["text"] } };
          delete out[id].disabled;
        }
        return withImage(out);
      },
    },
  };
};

export const _internal = {
  PLUGIN_VERSION, PROVIDER_ID, IMAGE_MODEL, CATALOG, IMAGE_ENTRY,
  extractEnvId, normalizeModel, normalizeSize, usageWindows, localUsageOf, resolveCfg, displayAccountName,
  slimMessages, slimTools, slimSchema,
};
export default CloudbaseBridge;
