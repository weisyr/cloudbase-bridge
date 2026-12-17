"use strict";
/**
 * aiProxy — CloudBase event function for CloudBase Bridge plugin 0.3.0.
 * Actions: ping | chat | generateImage.
 * Chat: {action:"chat", model, messages, temperature?, topP?, maxTokens?,
 *        tools?, toolChoice?, reasoning_effort?, thinking?}
 * Image:{action:"generateImage", prompt, size?, images?:[url|dataUrl]}
 * Reply chat = OpenAI Chat Completions object; image = {ok,url,width,height};
 * failure = {error:{code,message}} (chat) or {ok:false,code,message} (image).
 * Env id from TCB_ENV (runtime-injected). Never put an API Key here.
 */
const ALLOWED = (process.env.AI_PROXY_ALLOWED_MODELS ||
  "hy4-flash,hy4,hy4-preview,hy3,deepseek-v4.1-flash,deepseek-v4.1-flash-1017")
  .split(",").map((s) => s.trim()).filter(Boolean);
const TEXT_ONLY = new Set(["hy3"]);
const isObj = (v) => typeof v === "object" && v !== null && !Array.isArray(v);
const err = (code, message) => ({ error: { code, message } });

function sdk() {
  const tcb = require("@cloudbase/node-sdk");
  const env = process.env.TCB_ENV || process.env.ENV_ID;
  if (!env) { const e = new Error("TCB_ENV 未设置"); e.code = "TCB_ENV_MISSING"; throw e; }
  return tcb.init({ env, timeout: 170_000 }).ai();
}

function safeCode(e) {
  const c = e?.code ?? e?.err?.code;
  return /^[A-Za-z0-9_.-]{1,80}$/.test(String(c ?? "")) ? String(c) : "UPSTREAM_ERROR";
}

async function chat(event) {
  const model = typeof event.model === "string" ? event.model.trim() : "";
  if (!model || !Array.isArray(event.messages) || !event.messages.length)
    return err("INVALID_REQUEST", "需要 model 与非空 messages");
  if (!ALLOWED.includes(model))
    return err("MODEL_NOT_ALLOWED", `模型 ${model} 不在 aiProxy 白名单：${ALLOWED.join(", ")}`);
  const hasImage = event.messages.some((m) => Array.isArray(m?.content) &&
    m.content.some((p) => p?.type === "image_url"));
  if (hasImage && TEXT_ONLY.has(model))
    return err("IMAGE_INPUT_NOT_SUPPORTED", `模型 ${model} 只接受文本，请换看图模型或去掉图片`);
  const input = { model, messages: event.messages };
  if (event.thinking != null) input.thinking = event.thinking;
  else if (event.reasoning_effort != null)
    input.thinking = { type: event.reasoning_effort === "none" ? "disabled" : "enabled" };
  if (event.reasoning_effort != null && event.reasoning_effort !== "none")
    input.reasoning_effort = event.reasoning_effort;
  if (typeof event.temperature === "number") input.temperature = event.temperature;
  if (typeof event.topP === "number") input.topP = event.topP;
  if (Number.isInteger(event.maxTokens)) input.max_tokens = event.maxTokens;
  if (Array.isArray(event.tools) && event.tools.length) {
    input.tools = event.tools;
    if (event.toolChoice != null) input.toolChoice = event.toolChoice;
    input.maxSteps = 1;
  }
  const result = await sdk().createModel("cloudbase").generateText(input);
  if (result?.error) return err(safeCode(result.error), "CloudBase 模型调用失败，详情见云函数日志");
  const raw = Array.isArray(result.rawResponses) ? result.rawResponses.at(-1) : null;
  const choice = isObj(raw) && Array.isArray(raw.choices) ? raw.choices[0] : null;
  const message = isObj(choice?.message) ? choice.message
    : { role: "assistant", content: typeof result.text === "string" ? result.text : "" };
  const usage = isObj(result.usage) ? result.usage : {};
  const pt = Number(usage.prompt_tokens) || 0, ct = Number(usage.completion_tokens) || 0;
  return {
    id: "chatcmpl-" + Math.random().toString(36).slice(2, 12),
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model,
    choices: [{ index: 0, message, finish_reason: choice?.finish_reason ?? (message.tool_calls?.length ? "tool_calls" : "stop") }],
    usage: { prompt_tokens: pt, completion_tokens: ct, total_tokens: Number(usage.total_tokens) || pt + ct },
  };
}

async function generateImage(event) {
  const prompt = typeof event.prompt === "string" ? event.prompt.trim() : "";
  if (!prompt) return { ok: false, code: "EMPTY_PROMPT", message: "请传入非空 prompt" };
  const refs = (Array.isArray(event.images) ? event.images : [])
    .filter((u) => typeof u === "string" && /^(https?:\/\/|data:image\/)/.test(u)).slice(0, 4);
  const content = [{ type: "text", text: prompt },
    ...refs.map((url) => ({ type: "image_url", image_url: { url } }))];
  const model = sdk().createImageModel("cloudbase");
  if (typeof model?.generateImage !== "function")
    return { ok: false, code: "IMAGE_SDK_UNAVAILABLE", message: "当前 SDK 没有 generateImage，请更新 @cloudbase/node-sdk" };
  const res = await model.generateImage({
    model: "hy-image-v3.5-preview",
    ...(typeof event.size === "string" && /^\d{3,5}x\d{3,5}$/.test(event.size) ? { size: event.size } : {}),
    footnote: "",
    messages: [{ role: "user", content }],
  });
  if (res?.error) return { ok: false, code: safeCode(res.error), message: "CloudBase 生图失败，详情见云函数日志" };
  const image = res?.choices?.[0]?.delta?.image;
  if (!image?.url) return { ok: false, code: "NO_IMAGE_URL", message: "上游没有返回图片地址" };
  return { ok: true, url: image.url, width: image.width, height: image.height };
}

exports.main = async (event) => {
  try {
    if (!isObj(event)) return err("INVALID_REQUEST", "事件必须是 JSON 对象");
    if (event.action === "ping") return {
      ok: true, service: "aiProxy", version: "2.0.0", env: process.env.TCB_ENV || null,
      models: ALLOWED,
      capabilities: { generateImage: true, imageRef: true },
      timestamp: new Date().toISOString(),
    };
    if (event.action === "generateImage") return await generateImage(event);
    return await chat(event);
  } catch (e) {
    if (event?.action === "generateImage")
      return { ok: false, code: safeCode(e), message: "生图函数异常，详情见云函数日志" };
    return err(safeCode(e), "aiProxy 异常，详情见云函数日志");
  }
};
