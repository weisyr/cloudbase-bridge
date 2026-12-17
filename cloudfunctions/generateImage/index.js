"use strict";
/** Legacy standalone image function (same contract as aiProxy generateImage). */
exports.main = async (event) => {
  try {
    const prompt = typeof event?.prompt === "string" ? event.prompt.trim() : "";
    if (!prompt) return { ok: false, code: "EMPTY_PROMPT", message: "请传入非空 prompt" };
    const tcb = require("@cloudbase/node-sdk");
    const env = process.env.TCB_ENV || process.env.ENV_ID;
    if (!env) return { ok: false, code: "ENV_NOT_FOUND", message: "TCB_ENV 未设置" };
    const refs = (Array.isArray(event.images) ? event.images : [])
      .filter((u) => typeof u === "string" && /^(https?:\/\/|data:image\/)/.test(u)).slice(0, 4);
    const model = tcb.init({ env, timeout: 170_000 }).ai().createImageModel("cloudbase");
    const res = await model.generateImage({
      model: "hy-image-v3.5-preview",
      ...(typeof event.size === "string" && /^\d{3,5}x\d{3,5}$/.test(event.size) ? { size: event.size } : {}),
      footnote: "",
      messages: [{ role: "user", content: [{ type: "text", text: prompt },
        ...refs.map((url) => ({ type: "image_url", image_url: { url } }))] }],
    });
    if (res?.error) return { ok: false, code: "UPSTREAM_ERROR", message: "CloudBase 生图失败，详情见云函数日志" };
    const image = res?.choices?.[0]?.delta?.image;
    if (!image?.url) return { ok: false, code: "NO_IMAGE_URL", message: "上游没有返回图片地址" };
    return { ok: true, url: image.url, width: image.width, height: image.height };
  } catch {
    return { ok: false, code: "UPSTREAM_ERROR", message: "生图函数异常，详情见云函数日志" };
  }
};
