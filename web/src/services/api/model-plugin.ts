import axios, { type AxiosRequestConfig } from "axios";

import i18n from "@/i18n";
import { type AiConfig, type ModelCapability } from "@/stores/use-config-store";
import { isModelRequestTarget, isServerManagedModel, modelRequestHeaders, modelRequestUrl } from "./model-proxy";
import { useUserStore, type ServerAccount } from "@/stores/use-user-store";
import { requireBrandSession, type BrandContext } from "./brand-profile";
import { normalizeServerUrl } from "./server-auth";

type RequestOptions = { signal?: AbortSignal };

export type PluginHttpOptions = {
    headers?: Record<string, string>;
    params?: Record<string, unknown>;
    responseType?: "json" | "blob" | "text" | "arraybuffer";
};

export type PluginHttp = {
    url: (path: string) => string;
    post: (path: string, body?: unknown, options?: PluginHttpOptions) => Promise<unknown>;
    get: (path: string, options?: PluginHttpOptions) => Promise<unknown>;
};

export type PluginPollOptions = { intervalMs?: number; timeoutMs?: number };

export type RunPluginArgs = {
    capability: ModelCapability;
    script: string;
    config: AiConfig;
    prompt?: string;
    images?: string[];
    videos?: File[];
    audios?: File[];
    messages?: unknown[];
    params?: Record<string, unknown>;
    brandContext?: BrandContext;
    brandAccount?: ServerAccount | null;
    signal?: AbortSignal;
    onDelta?: (text: string) => void;
};

function pluginHeaders(extra?: Record<string, string>, hasJsonBody = false): Record<string, string> {
    const headers: Record<string, string> = {};
    if (hasJsonBody) headers["Content-Type"] = "application/json";
    return { ...headers, ...extra };
}

function pluginUrl(config: AiConfig, path: string) {
    if (/^[a-z][a-z\d+.-]*:/i.test(path) || path.startsWith("//")) return path;
    const base = config.baseUrl.trim().replace(/\/+$/, "");
    return `${base.toLowerCase().endsWith("/v1") ? base : `${base}/v1`}${path.startsWith("/") ? path : `/${path}`}`;
}

function pluginRequestConfig(config: AiConfig, request: AxiosRequestConfig & { url: string }) {
    const url = pluginUrl(config, request.url);
    const isTarget = isModelRequestTarget(config, url);
    const headers = axios.AxiosHeaders.from(request.headers).toJSON() as Record<string, string>;
    if (!isTarget) {
        for (const name of Object.keys(headers)) {
            if (["authorization", "x-goog-api-key", "x-session-id"].includes(name.toLowerCase())) delete headers[name];
        }
    }
    const target = axios.getUri({ ...request, baseURL: undefined, url });
    return { ...request, baseURL: undefined, auth: isServerManagedModel(config) || !isTarget ? undefined : request.auth, params: undefined, url: modelRequestUrl(isTarget ? config : {}, target), headers: modelRequestHeaders(isTarget ? config : {}, headers) };
}

function createPluginHttp(config: AiConfig, options?: RequestOptions): PluginHttp {
    const run = async (method: "get" | "post", path: string, body: unknown, opts?: PluginHttpOptions) => {
        const isForm = typeof FormData !== "undefined" && body instanceof FormData;
        const response = await axios.request({
            ...pluginRequestConfig(config, {
                method,
                url: path,
                data: method === "post" ? body : undefined,
                params: opts?.params,
                headers: pluginHeaders({ Authorization: `Bearer ${config.apiKey}`, ...opts?.headers }, method === "post" && !isForm && body !== undefined),
                responseType: opts?.responseType || "json",
            }),
            signal: options?.signal,
        });
        return response.data;
    };
    return {
        url: (path) => pluginUrl(config, path),
        post: (path, body, opts) => run("post", path, body, opts),
        get: (path, opts) => run("get", path, undefined, opts),
    };
}

/** Raw request with no automatic auth header — the script controls method, url, headers, body entirely. */
function createPluginRequest(config: AiConfig, options?: RequestOptions) {
    return async (requestConfig: AxiosRequestConfig & { url: string }) => {
        const response = await axios.request({ ...pluginRequestConfig(config, requestConfig), signal: options?.signal });
        return response.data;
    };
}

function sleep(ms: number, signal?: AbortSignal) {
    return new Promise<void>((resolve, reject) => {
        if (signal?.aborted) {
            reject(new DOMException("Aborted", "AbortError"));
            return;
        }
        const timer = setTimeout(resolve, ms);
        signal?.addEventListener(
            "abort",
            () => {
                clearTimeout(timer);
                reject(new DOMException("Aborted", "AbortError"));
            },
            { once: true },
        );
    });
}

function createPoll(signal?: AbortSignal) {
    return async function poll<T, R>(request: () => Promise<T>, extract: (value: T) => R | null | undefined | false, options?: PluginPollOptions): Promise<R> {
        const intervalMs = options?.intervalMs ?? 2500;
        const timeoutMs = options?.timeoutMs ?? 300000;
        const deadline = performance.now() + timeoutMs;
        for (;;) {
            if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
            const result = extract(await request());
            if (result !== null && result !== undefined && result !== false) return result;
            if (performance.now() >= deadline) throw new Error(i18n.t("modelPlugin.pollTimeout"));
            await sleep(intervalMs, signal);
        }
    };
}

export function requireBrandJobSession(config: AiConfig, script: string, account?: ServerAccount | null) {
    if (!isBrandJobScript(script)) throw new Error("当前模型脚本不支持品牌档案，请使用内置拓全Gen Agnes 后台任务模板");
    const session = requireBrandSession();
    if (useUserStore.getState().serverAccount !== account) throw new Error("拓全Gen账号已变更，请重新确认品牌档案");
    if (session.serverUrl !== normalizeServerUrl(config.baseUrl)) throw new Error("使用品牌档案时，模型渠道地址必须与拓全Gen登录地址一致");
    return session;
}

/**
 * Run a user-authored model call script. Locals are injected (see PLUGIN_VARIABLES); templates wrap them in an async function.
 * The script still runs as an async function body and must `return` the result.
 */
export async function runModelPlugin<T = unknown>(args: RunPluginArgs): Promise<T> {
    const { config, brandContext } = args;
    const account = useUserStore.getState().serverAccount;
    if (brandContext && args.capability !== "image") throw new Error("品牌档案仅支持画布生图");
    const brandSession = brandContext ? requireBrandJobSession(config, args.script, args.brandAccount) : null;
    const http = createPluginHttp(config, { signal: args.signal });
    const request = brandSession
        ? async (requestConfig: AxiosRequestConfig & { url: string }) => {
              const { data } = await axios.request({ ...requestConfig, headers: { ...requestConfig.headers, ...brandSession.headers }, signal: args.signal });
              return data;
          }
        : createPluginRequest(config, { signal: args.signal });
    const poll = createPoll(args.signal);
    const runner = new Function(
        "prompt",
        "images",
        "videos",
        "audios",
        "messages",
        "params",
        "model",
        "baseUrl",
        "apiKey",
        "systemPrompt",
        "reasoningEffort",
        "http",
        "request",
        "poll",
        "sleep",
        "signal",
        "onDelta",
        "account",
        "brandContext",
        `"use strict"; return (async () => {\n${args.script}\n})();`,
    ) as (...fnArgs: unknown[]) => Promise<T>;
    try {
        return await runner(
            args.prompt || "",
            args.images || [],
            args.videos || [],
            args.audios || [],
            args.messages || [],
            args.params || {},
            config.model,
            brandSession?.serverUrl ?? config.baseUrl,
            isServerManagedModel(config) ? "" : config.apiKey,
            config.systemPrompt || "",
            config.reasoningEffort,
            http,
            request,
            poll,
            (ms: number) => sleep(ms, args.signal),
            args.signal,
            args.onDelta,
            account,
            brandContext,
        );
    } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") throw error;
        if (axios.isCancel(error)) throw error;
        if (brandSession && axios.isAxiosError<{ message?: string; detail?: string }>(error)) {
            const status = error.response?.status;
            if (status === 401) throw new Error("品牌档案登录凭据已失效，请重新登录拓全Gen");
            const details = error.response?.data;
            throw new Error(details?.message || (typeof details?.detail === "string" && details.detail) || "品牌任务请求失败，请确认档案版本、样板及账号权限");
        }
        const message = error instanceof Error ? error.message : String(error);
        throw new Error(i18n.t("modelPlugin.executionFailed", { message }));
    }
}

export type PluginVariable = { name: string; type: string; desc: string; capabilities?: ModelCapability[] };

/** Documentation surface shown in the script editor. */
export function getPluginVariables(): PluginVariable[] {
    return [
        { name: "prompt", type: "string", desc: i18n.t("modelPlugin.variables.prompt"), capabilities: ["image", "video", "audio"] },
        { name: "images", type: "string[]", desc: i18n.t("modelPlugin.variables.images"), capabilities: ["image", "video"] },
        { name: "videos", type: "File[]", desc: i18n.t("modelPlugin.variables.videos"), capabilities: ["video"] },
        { name: "audios", type: "File[]", desc: i18n.t("modelPlugin.variables.audios"), capabilities: ["video"] },
        { name: "messages", type: "{ role, content }[]", desc: i18n.t("modelPlugin.variables.messages"), capabilities: ["text"] },
        { name: "params", type: "object", desc: i18n.t("modelPlugin.variables.params") },
        { name: "model", type: "string", desc: i18n.t("modelPlugin.variables.model") },
        { name: "baseUrl", type: "string", desc: i18n.t("modelPlugin.variables.baseUrl") },
        { name: "apiKey", type: "string", desc: i18n.t("modelPlugin.variables.apiKey") },
        { name: "systemPrompt", type: "string", desc: i18n.t("modelPlugin.variables.systemPrompt") },
        { name: "reasoningEffort", type: '"auto" | "low" | "medium" | "high" | "xhigh"', desc: i18n.t("modelPlugin.variables.reasoningEffort"), capabilities: ["text"] },
        { name: "http", type: "object", desc: i18n.t("modelPlugin.variables.http") },
        { name: "request", type: "function", desc: i18n.t("modelPlugin.variables.request") },
        { name: "poll", type: "function", desc: i18n.t("modelPlugin.variables.poll") },
        { name: "sleep", type: "function", desc: i18n.t("modelPlugin.variables.sleep") },
        { name: "signal", type: "AbortSignal", desc: i18n.t("modelPlugin.variables.signal") },
        { name: "onDelta", type: "function", desc: i18n.t("modelPlugin.variables.onDelta"), capabilities: ["text"] },
        { name: "account", type: "object | null", desc: i18n.t("modelPlugin.variables.account") },
    ];
}

export function getPluginReturn(capability: ModelCapability) {
    return i18n.t(`modelPlugin.returns.${capability}`);
}

export function getPluginAuthoringPrompt(capability: ModelCapability, modelName: string, draft = "") {
    const variables = getPluginVariables().filter((variable) => !variable.capabilities || variable.capabilities.includes(capability));
    const lines = [
        i18n.t("modelPlugin.authoring.intro", { capability: i18n.t(`config.channelEditor.capabilities.${capability}`), model: modelName || i18n.t("modelPlugin.authoring.anyModel") }),
        "",
        i18n.t("modelPlugin.authoring.shape"),
        "",
        i18n.t("modelPlugin.authoring.returnTitle"),
        getPluginReturn(capability),
        "",
        i18n.t("modelPlugin.authoring.variablesTitle"),
        ...variables.map((variable) => `- ${variable.name} (${variable.type}): ${variable.desc}`),
        "",
        i18n.t("modelPlugin.authoring.rulesTitle"),
        i18n.t("modelPlugin.authoring.rules"),
    ];
    const templates = getPluginTemplates()[capability];
    if (templates.length) {
        lines.push("", i18n.t("modelPlugin.authoring.examplesTitle"));
        for (const template of templates) {
            lines.push("", `${template.label}`, template.script);
        }
    }
    if (draft.trim()) {
        lines.push("", i18n.t("modelPlugin.authoring.draftTitle"), draft.trim());
    }
    return lines.join("\n");
}

export type PluginTemplate = { label: string; script: string; brandJob?: true };

export function isBrandJobScript(script: string) {
    return getPluginTemplates().image.some((template) => template.brandJob && template.script.trim() === script.trim());
}

export function getPluginTemplates(): Record<ModelCapability, PluginTemplate[]> {
    return {
    image: [
        {
            label: i18n.t("modelPlugin.templates.openai"),
            script: `/**
 * OpenAI image generation and editing.
 * Text-to-image uses POST /v1/images/generations (JSON) when images is empty.
 * Image editing uses POST /v1/images/edits (multipart) when images has data URLs.
 * @param {string} prompt
 * @param {string[]} images - reference images as data URLs; empty for text-to-image
 * @param {object} params
 * @param {string} params.size - output size, e.g. "1024x1024" or "auto"
 * @param {string} params.quality - "low" | "medium" | "high" | "xhigh" | "max"
 * @param {number} params.count - number of images
 * @param {string} [params.background] - "transparent" when requested
 * @param {string} model
 * @param {string} baseUrl
 * @param {string} apiKey
 * @param {function} request - raw HTTP helper; relative urls join baseUrl without /v1
 * @returns {Promise<string[]>} image URLs or data URLs
 */
async function generateImage({
  prompt,
  images,
  params: {
    size,
    quality,
    count,
    background,
  },
  model,
  baseUrl,
  apiKey,
  request,
}) {
  if (images.length === 0) {
    const data = await request({
      method: "post",
      url: \`\${baseUrl}/v1/images/generations\`,
      headers: {
        "Content-Type": "application/json",
        Authorization: \`Bearer \${apiKey}\`,
      },
      data: {
        model: model,
        prompt: prompt,
        n: count,
        size: size,
        quality: quality,
        background: background,
        response_format: "b64_json",
      },
    });
    const urls = [];
    for (const item of data.data || []) {
      urls.push(item.b64_json ? \`data:image/png;base64,\${item.b64_json}\` : item.url);
    }
    return urls;
  }

  const form = new FormData();
  form.set("model", model);
  form.set("prompt", prompt);
  form.set("n", String(count));
  form.set("size", size);
  form.set("quality", quality);
  form.set("background", background);
  form.set("response_format", "b64_json");
  const imageField = images.length > 1 ? "image[]" : "image";
  for (const dataUrl of images) {
    form.append(imageField, await (await fetch(dataUrl)).blob(), "ref.png");
  }
  const edited = await request({
    method: "post",
    url: \`\${baseUrl}/v1/images/edits\`,
    headers: {
      Authorization: \`Bearer \${apiKey}\`,
    },
    data: form,
  });
  const urls = [];
  for (const item of edited.data || []) {
    urls.push(item.b64_json ? \`data:image/png;base64,\${item.b64_json}\` : item.url);
  }
  return urls;
}

return await generateImage({
  prompt,
  images,
  params,
  model,
  baseUrl,
  apiKey,
  request,
});`,
        },
        {
            label: i18n.t("modelPlugin.templates.gemini"),
            script: `/**
 * Gemini image generation via models/{model}:generateContent.
 * Reference images go into parts.inline_data. size maps to aspectRatio, resolution maps to imageSize; Gemini has no quality parameter.
 * @param {string} prompt
 * @param {string[]} images - reference images as data URLs
 * @param {object} params
 * @param {string} params.size - "2048x2048", "16:9", "auto", etc.; sent as aspectRatio
 * @param {string} params.resolution - "1k" | "2k" | "4k" | "auto"; sent as imageSize
 * @param {string} params.quality - "low" | "medium" | "high" | "xhigh" | "max"; unused here
 * @param {number} params.count - number of generateContent calls
 * @param {string} model
 * @param {string} baseUrl
 * @param {string} apiKey
 * @param {function} request
 * @returns {Promise<string[]>} image data URLs
 */
function gcd(a, b) {
  return b ? gcd(b, a % b) : a;
}

async function generateImage({
  prompt,
  images,
  params: {
    size,
    resolution,
    count,
  },
  model,
  baseUrl,
  apiKey,
  request,
}) {
  const parts = [{ text: prompt }];
  for (const dataUrl of images) {
    const match = dataUrl.match(/^data:([^;]+);base64,(.*)$/);
    if (match) {
      parts.push({
        inline_data: {
          mime_type: match[1],
          data: match[2],
        },
      });
    }
  }

  let aspectRatio = "1:1";
  if (size && size !== "auto") {
    const pixels = size.match(/^(\\d+)x(\\d+)$/);
    if (pixels) {
      const width = Number(pixels[1]);
      const height = Number(pixels[2]);
      const divisor = gcd(width, height);
      aspectRatio = \`\${width / divisor}:\${height / divisor}\`;
    } else if (size.includes(":")) {
      aspectRatio = size;
    }
  }
  const imageSize = resolution && resolution !== "auto" ? resolution.toUpperCase() : undefined;
  const n = Number(count) || 1;
  const urls = [];

  for (let i = 0; i < n; i++) {
    const data = await request({
      method: "post",
      url: \`\${baseUrl}/v1beta/models/\${model}:generateContent\`,
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": apiKey,
      },
      data: {
        contents: [
          {
            role: "user",
            parts: parts,
          },
        ],
        generationConfig: {
          responseModalities: ["TEXT", "IMAGE"],
          imageConfig: {
            aspectRatio: aspectRatio,
            imageSize: imageSize,
          },
        },
      },
    });
    for (const candidate of data.candidates || []) {
      for (const part of candidate.content?.parts || []) {
        const img = part.inlineData || part.inline_data;
        if (img && img.data) {
          urls.push(\`data:\${img.mimeType || img.mime_type || "image/png"};base64,\${img.data}\`);
        }
      }
    }
  }
  return urls;
}

return await generateImage({
  prompt,
  images,
  params,
  model,
  baseUrl,
  apiKey,
  request,
});`,
        },
        {
            label: i18n.t("modelPlugin.templates.agnesImage"),
            brandJob: true,
            script: `/**
 * 拓全Gen（image_server.py）Agnes 生图对接。
 * 参考图为空走 text-to-image，否则走 image-to-image。
 * USE_BACKGROUND_JOB = true（默认）时走服务器后台任务系统 /api/jobs：
 *   提交后立即返回 job_id，服务器侧生成并自动入库（历史 + 积分），画布只轮询进度，
 *   不受画布与服务器之间的请求超时限制，推荐公网/反代部署使用；
 *   此时 PERSIST_TO_SERVER 被忽略（服务器始终入库）。
 * USE_BACKGROUND_JOB = false 时走同步接口 /proxy/agnes/generate-image，
 *   并按 PERSIST_TO_SERVER 决定是否调用 /images/save 入库。
 * 账号取自画布右上角登录的拓全Gen账号（服务器按该账号扣积分），未登录时脚本直接报错；
 * 渠道 baseUrl 填生图服务器地址（如 http://192.168.1.10:8000）。
 * @param {string} prompt
 * @param {string[]} images - 参考图 data URL；空为文生图
 * @param {object} params
 * @param {string} params.size - 如 "1024x1024" 或 "16:9"；映射为 aspectRatio
 * @param {string} params.resolution - "1k" | "2k" | "4k" | "auto"；映射为 imageConfig.imageSize
 * @param {number} params.count - 生成数量（服务器每次返回一张，脚本循环调用）
 * @param {string} model - 服务器侧模型名，如 "拓全快速生成2.5-flash"
 * @param {string} baseUrl - 生图服务器地址
 * @param {function} request
 * @param {object|null} account - 画布登录的拓全Gen账号 { serverUrl, username, realname, role, brand }
 * @returns {Promise<object[]>} 图片列表，每项 { url, generationId? }，generationId 对应服务器 generation_history 记录
 */
if (!account) throw new Error("尚未登录拓全Gen账号，请先在页面右上角登录");
const SERVER_USER = account.username;
const SERVER_BRAND = account.brand || "canvas";
const SERVER_MODELGROUP = "agnes";
const SERVER_MENU = "infinite-canvas";
const PERSIST_TO_SERVER = true;
const USE_BACKGROUND_JOB = true;

function gcd(a, b) {
  return b ? gcd(b, a % b) : a;
}

function aspectRatio(size) {
  if (!size || size === "auto") return "1:1";
  const pixels = size.match(/^(\\d+)x(\\d+)$/);
  if (pixels) {
    const width = Number(pixels[1]);
    const height = Number(pixels[2]);
    const divisor = gcd(width, height);
    return \`\${width / divisor}:\${height / divisor}\`;
  }
  return size.includes(":") ? size : "1:1";
}

function splitDataUrl(dataUrl) {
  const match = dataUrl.match(/^data:([^;]+);base64,(.*)$/);
  if (!match) throw new Error("参考图必须是 data URL");
  return { mimeType: match[1], data: match[2] };
}

const inputImageKeys = images.map((_, idx) => \`inputImages_\${idx}\`);

async function saveToServer(dataUrl) {
  const form = new FormData();
  form.set("username", SERVER_USER);
  form.set("menu", SERVER_MENU);
  form.set("brand", SERVER_BRAND);
  form.set("prompt", prompt);
  form.set("modelname", model);
  form.set("config", JSON.stringify({ imageConfig: { aspectRatio: aspectRatio(params.size) } }));
  form.append("image", await (await fetch(dataUrl)).blob(), "image.png");
  if (inputImageKeys.length > 0) {
    for (let idx = 0; idx < images.length; idx++) {
      form.append(inputImageKeys[idx], await (await fetch(images[idx])).blob(), \`\${inputImageKeys[idx]}.png\`);
    }
    form.set("inputimagelist", JSON.stringify(inputImageKeys));
  }
  const saved = await request({
    method: "post",
    url: \`\${baseUrl}/images/save\`,
    data: form,
  });
  if (!saved.success) throw new Error(saved.message || "保存到服务器失败");
  return { url: \`\${baseUrl}\${saved.url}\`, generationId: saved.generation_id != null ? String(saved.generation_id) : undefined };
}

const imageSize = params.resolution && params.resolution !== "auto" ? params.resolution.toUpperCase() : "2K";
const count = Math.max(1, Number(params.count) || 1);
const body = {
  mode: images.length > 0 ? "image-to-image" : "text-to-image",
  prompt: prompt,
  model: model,
  username: SERVER_USER,
  brand: SERVER_BRAND,
  modelgroup: SERVER_MODELGROUP,
  model_type: "image",
  config: { n: 1, imageConfig: { imageSize: imageSize, aspectRatio: aspectRatio(params.size) } },
};
if (images.length > 0) {
  body.images = images.map(splitDataUrl);
}

// 后台任务模式：提交 /api/jobs，服务器生成并自动入库，画布轮询进度后取结果 URL
if (USE_BACKGROUND_JOB) {
  const urls = [];
  for (let i = 0; i < count; i++) {
    const created = await request({
      method: "post",
      url: \`\${baseUrl}/api/jobs\`,
      headers: { "Content-Type": "application/json" },
      data: {
        target: SERVER_MODELGROUP,
        payload: brandContext ? { ...body, brandContext } : body,
        save_meta: {
          username: SERVER_USER,
          brand: SERVER_BRAND,
          menu: SERVER_MENU,
          prompt: prompt,
          config: body.config,
          modelname: model,
          modelgroup: SERVER_MODELGROUP,
          model_type: "image",
          inputimage_base64: Object.fromEntries(images.map((img, idx) => [inputImageKeys[idx], splitDataUrl(img).data])),
          inputimagelist: inputImageKeys,
        },
      },
    });
    if (!created.success) throw new Error(created.message || "后台任务提交失败");
    if (brandContext && !created.job_id) throw new Error("品牌任务没有返回任务 ID");
    const finished = await poll(
      async () => request({ method: "get", url: \`\${baseUrl}/api/jobs/\${created.job_id}\` }),
      (state) => {
        if (!state.success && state.message) throw new Error(state.message);
        const job = state.job;
        if (!job) return null;
        if (job.status === "failed") throw new Error(job.error || job.message || "生成失败");
        return job.status === "success" && job.result ? job : null;
      },
      { intervalMs: 3000, timeoutMs: 600000 },
    );
    if (brandContext && finished.result.generation_id == null) throw new Error("品牌任务没有返回可追溯的生成记录");
    urls.push({
      url: \`\${baseUrl}\${finished.result.image_url}\`,
      generationId: finished.result.generation_id != null ? String(finished.result.generation_id) : undefined,
    });
  }
  return urls;
}

const urls = [];
for (let i = 0; i < count; i++) {
  const data = await request({
    method: "post",
    url: \`\${baseUrl}/proxy/agnes/generate-image\`,
    headers: { "Content-Type": "application/json" },
    data: body,
  });
  if (!data.success) throw new Error(data.message || "生成失败");
  const dataUrl = data.data.image ? \`data:image/png;base64,\${data.data.image}\` : data.data.url;
  const generationId = data.data.generation_id != null ? String(data.data.generation_id) : undefined;
  urls.push(PERSIST_TO_SERVER ? await saveToServer(dataUrl) : { url: dataUrl, generationId });
}
return urls;
`,
        },
    ],
    video: [
        {
            label: i18n.t("modelPlugin.templates.openai"),
            script: `/**
 * OpenAI-compatible video: POST /v1/videos (multipart), then poll GET /v1/videos/{id}.
 * Do not set Content-Type on FormData; the browser adds the boundary.
 * @param {string} prompt
 * @param {string[]} images - reference images as data URLs
 * @param {File[]} videos - reference videos; empty when none
 * @param {File[]} audios - reference audio; empty when none
 * @param {object} params
 * @param {string} params.mode - "frames" uses first/last frame fields; "reference" sends all images as references. More than 2 images become "reference".
 * @param {string|number} params.seconds - duration
 * @param {string} params.size - output size, e.g. "1280x720"
 * @param {string} params.resolution - e.g. "720p"
 * @param {boolean} params.generateAudio
 * @param {boolean} params.watermark
 * @param {string} model
 * @param {string} baseUrl
 * @param {string} apiKey
 * @param {function} request
 * @param {function} poll
 * @returns {Promise<{url: string}|Blob>}
 */
async function generateVideo({
  prompt,
  images,
  videos,
  audios,
  params: {
    mode,
    seconds,
    size,
    resolution,
    generateAudio,
    watermark,
  },
  model,
  baseUrl,
  apiKey,
  request,
  poll,
}) {
  const form = new FormData();
  form.set("model", model);
  form.set("prompt", prompt);
  form.set("seconds", String(seconds || 8));
  form.set("size", String(size || "1280x720"));
  form.set("resolution_name", String(resolution || "720p"));
  form.set("generate_audio", String(generateAudio !== false));
  form.set("watermark", String(watermark === true));
  form.set("mode", mode);
  if (mode === "frames") {
    if (images[0]) {
      form.append("first_frame", await (await fetch(images[0])).blob(), "first.png");
    }
    if (images[1]) {
      form.append("last_frame", await (await fetch(images[1])).blob(), "last.png");
    }
  } else {
    for (const dataUrl of images) {
      form.append("image[]", await (await fetch(dataUrl)).blob(), "ref.png");
    }
  }
  for (const file of videos) {
    form.append("video[]", file);
  }
  for (const file of audios) {
    form.append("audio[]", file);
  }

  const headers = {
    Authorization: \`Bearer \${apiKey}\`,
  };
  const task = await request({
    method: "post",
    url: \`\${baseUrl}/v1/videos\`,
    headers,
    data: form,
  });

  return await poll(
    async () => {
      const state = await request({
        method: "get",
        url: \`\${baseUrl}/v1/videos/\${task.id}\`,
        headers,
      });
      if (state.status === "failed" || state.status === "cancelled") {
        throw new Error(state.error && state.error.message ? state.error.message : "video generation failed");
      }
      if (state.video_url || state.url) {
        return { url: state.video_url || state.url };
      }
      if (state.status === "completed") {
        return await request({
          method: "get",
          url: \`\${baseUrl}/v1/videos/\${task.id}/content\`,
          headers,
          responseType: "blob",
        });
      }
      return null;
    },
    (result) => result,
    { intervalMs: 2500, timeoutMs: 300000 },
  );
}

return await generateVideo({
  prompt,
  images,
  videos,
  audios,
  params,
  model,
  baseUrl,
  apiKey,
  request,
  poll,
});`,
        },
        {
            label: i18n.t("modelPlugin.templates.gemini"),
            script: `/**
 * Gemini Veo video: POST models/{model}:predictLongRunning, then poll the operation.
 * First/last-frame mode: images[0] -> image, images[1] -> lastFrame.
 * Reference mode: all images -> referenceImages.
 * @param {string} prompt
 * @param {string[]} images - reference images as data URLs
 * @param {File[]} videos - reference videos; empty when none
 * @param {File[]} audios - reference audio; empty when none
 * @param {object} params
 * @param {string} params.mode - "frames" or "reference"
 * @param {string|number} params.seconds - sent as durationSeconds
 * @param {string} params.size - pixel size; mapped to aspectRatio when needed
 * @param {string} params.ratio - aspect ratio, e.g. "16:9"
 * @param {string} params.resolution - e.g. "720p"
 * @param {boolean} params.generateAudio
 * @param {boolean} params.watermark - sent as addWatermark
 * @param {string} model
 * @param {string} baseUrl
 * @param {string} apiKey
 * @param {function} request
 * @param {function} poll
 * @returns {Promise<{url: string}>}
 */
async function generateVideo({
  prompt,
  images,
  videos,
  audios,
  params: {
    mode,
    seconds,
    size,
    resolution,
    ratio,
    generateAudio,
    watermark,
  },
  model,
  baseUrl,
  apiKey,
  request,
  poll,
}) {
  async function toInline(source) {
    if (typeof source === "string") {
      const match = source.match(/^data:([^;]+);base64,(.*)$/);
      return {
        bytesBase64Encoded: match ? match[2] : "",
        mimeType: match ? match[1] : "image/png",
      };
    }
    const dataUrl = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(source);
    });
    const match = String(dataUrl).match(/^data:([^;]+);base64,(.*)$/);
    return {
      bytesBase64Encoded: match ? match[2] : "",
      mimeType: match ? match[1] : (source.type || "application/octet-stream"),
    };
  }

  const aspectRatioMap = {
    "1280x720": "16:9",
    "1920x1080": "16:9",
    "720x1280": "9:16",
    "1080x1920": "9:16",
  };
  let aspectRatio = ratio || size || "16:9";
  if (aspectRatio === "auto") {
    aspectRatio = "16:9";
  }
  if (aspectRatioMap[aspectRatio]) {
    aspectRatio = aspectRatioMap[aspectRatio];
  }

  const instance = {
    prompt: prompt,
  };
  if (mode === "frames") {
    if (images[0]) {
      instance.image = await toInline(images[0]);
    }
    if (images[1]) {
      instance.lastFrame = await toInline(images[1]);
    }
  } else {
    instance.referenceImages = [];
    for (const dataUrl of images) {
      instance.referenceImages.push({
        image: await toInline(dataUrl),
        referenceType: "asset",
      });
    }
  }
  if (videos[0]) {
    instance.video = await toInline(videos[0]);
  }
  if (audios[0]) {
    instance.audio = await toInline(audios[0]);
  }

  const headers = {
    "Content-Type": "application/json",
    "x-goog-api-key": apiKey,
  };
  const op = await request({
    method: "post",
    url: \`\${baseUrl}/v1beta/models/\${model}:predictLongRunning\`,
    headers,
    data: {
      instances: [instance],
      parameters: {
        aspectRatio: aspectRatio,
        durationSeconds: Number(seconds) || 8,
        resolution: resolution || "720p",
        generateAudio: generateAudio !== false,
        addWatermark: watermark === true,
      },
    },
  });

  return await poll(
    async () => {
      const state = await request({
        method: "get",
        url: \`\${baseUrl}/v1beta/\${op.name}\`,
        headers,
      });
      if (state.error) {
        throw new Error(state.error.message || "video generation failed");
      }
      if (!state.done) return null;
      const uri = state.response?.generateVideoResponse?.generatedSamples?.[0]?.video?.uri;
      if (!uri) throw new Error("Gemini did not return a video URI");
      return await request({ method: "get", url: uri, headers, responseType: "blob" });
    },
    (result) => result,
    { intervalMs: 5000, timeoutMs: 300000 },
  );
}

return await generateVideo({
  prompt,
  images,
  videos,
  audios,
  params,
  model,
  baseUrl,
  apiKey,
  request,
  poll,
});`,
        },
        {
            label: i18n.t("modelPlugin.templates.agnesVideo"),
            script: `/**
 * 拓全Gen（image_server.py）Agnes 视频对接。
 * USE_BACKGROUND_JOB = true（默认）时走服务器后台任务系统 /api/jobs：
 *   服务器侧负责提交、轮询上游、下载入库（历史 + 积分），画布只轮询任务进度，
 *   画布与服务器之间没有长请求，推荐公网/反代部署使用。
 * USE_BACKGROUND_JOB = false 时画布自己提交 /proxy/agnes/generate-video 并轮询 query-video。
 * 参考图为空走文生视频；有参考图时先经服务器 /images/save 换取 URL 再走图生视频
 * （注意：上游 Agnes 需能访问该服务器地址，内网部署时图生视频不可用时请改用文生视频）。
 * 账号取自画布右上角登录的拓全Gen账号（服务器按该账号扣积分），未登录时脚本直接报错；
 * 渠道 baseUrl 填生图服务器地址。
 * @param {string} prompt
 * @param {string[]} images - 首帧参考图 data URL；空为文生视频
 * @param {object} params
 * @param {string|number} params.seconds - 时长（秒），30 帧每秒，最长 90 帧
 * @param {string} params.size - 如 "1280x720"
 * @param {string} model - 服务器侧模型名，如 "agnes-video-v2.0"
 * @param {string} baseUrl - 生图服务器地址
 * @param {function} request
 * @param {function} poll
 * @param {object|null} account - 画布登录的拓全Gen账号 { serverUrl, username, realname, role, brand }
 * @returns {Promise<{url: string}>}
 */
if (!account) throw new Error("尚未登录拓全Gen账号，请先在页面右上角登录");
const SERVER_USER = account.username;
const SERVER_BRAND = account.brand || "canvas";
const SERVER_MODELGROUP = "agnes";
const SERVER_MENU = "infinite-canvas";
const USE_BACKGROUND_JOB = true;

function parseSize(size) {
  const pixels = String(size || "").match(/^(\\d+)x(\\d+)$/);
  return pixels ? { width: Number(pixels[1]), height: Number(pixels[2]) } : { width: 1280, height: 720 };
}

const size = parseSize(params.size);
const seconds = Number(params.seconds) || 5;
const videoModel = model || "agnes-video-v2.0";
const body = {
  prompt: prompt,
  model: videoModel,
  username: SERVER_USER,
  brand: SERVER_BRAND,
  modelgroup: SERVER_MODELGROUP,
  model_type: "video",
  width: size.width,
  height: size.height,
  num_frames: Math.min(Math.floor(seconds * 30), 90),
  frame_rate: 30,
};

if (images.length > 0) {
  const form = new FormData();
  form.set("username", SERVER_USER);
  form.set("menu", SERVER_MENU);
  form.set("brand", SERVER_BRAND);
  form.set("prompt", prompt);
  form.set("modelname", videoModel);
  form.append("image", await (await fetch(images[0])).blob(), "first.png");
  const saved = await request({
    method: "post",
    url: \`\${baseUrl}/images/save\`,
    data: form,
  });
  if (!saved.success) throw new Error(saved.message || "参考图上传失败");
  body.image_url = \`\${baseUrl}\${saved.url}\`;
}

// 后台任务模式：服务器侧提交上游 + 轮询 + 下载入库，画布只轮询 /api/jobs 进度
if (USE_BACKGROUND_JOB) {
  const created = await request({
    method: "post",
    url: \`\${baseUrl}/api/jobs\`,
    headers: { "Content-Type": "application/json" },
    data: {
      target: SERVER_MODELGROUP,
      payload: {
        mode: images.length > 0 ? "image-to-video" : "text-to-video",
        request: body,
      },
      save_meta: {
        username: SERVER_USER,
        brand: SERVER_BRAND,
        menu: SERVER_MENU,
        prompt: prompt,
        config: JSON.stringify({ width: size.width, height: size.height, num_frames: body.num_frames, frame_rate: body.frame_rate }),
        modelname: videoModel,
        modelgroup: SERVER_MODELGROUP,
        model_type: "video",
      },
    },
  });
  if (!created.success) throw new Error(created.message || "后台任务提交失败");
  const finished = await poll(
    async () => request({ method: "get", url: \`\${baseUrl}/api/jobs/\${created.job_id}\` }),
    (state) => {
      if (!state.success && state.message) throw new Error(state.message);
      const job = state.job;
      if (!job) return null;
      if (job.status === "failed") throw new Error(job.error || job.message || "视频生成失败");
      return job.status === "success" && job.result ? job : null;
    },
    { intervalMs: 5000, timeoutMs: 960000 },
  );
  return { url: \`\${baseUrl}\${finished.result.video_url}\` };
}

const task = await request({
  method: "post",
  url: \`\${baseUrl}/proxy/agnes/generate-video\`,
  headers: { "Content-Type": "application/json" },
  data: body,
});
const taskId = task.task_id || task.id;
if (!taskId) throw new Error(task.message || "视频任务提交失败");

return await poll(
  async () => request({
    method: "post",
    url: \`\${baseUrl}/proxy/agnes/query-video\`,
    headers: { "Content-Type": "application/json" },
    data: { task_id: taskId, username: SERVER_USER, brand: SERVER_BRAND, modelgroup: SERVER_MODELGROUP, model_type: "video" },
  }),
  (state) => {
    if (state.status === "failed") throw new Error(state.error_message || "视频生成失败");
    return state.status === "completed" && state.video_url ? { url: state.video_url } : null;
  },
  { intervalMs: 5000, timeoutMs: 600000 },
);
`,
        },
    ],
    audio: [
        {
            label: i18n.t("modelPlugin.templates.openai"),
            script: `/**
 * OpenAI speech: POST /v1/audio/speech.
 * @param {string} prompt - text to speak
 * @param {object} params
 * @param {string} params.voice
 * @param {string} params.format - response_format, e.g. "mp3"
 * @param {string|number} params.speed
 * @param {string} [params.instructions] - voice style instructions
 * @param {string} model
 * @param {string} baseUrl
 * @param {string} apiKey
 * @param {function} request
 * @returns {Promise<Blob>}
 */
async function generateAudio({
  prompt,
  params: {
    voice,
    format,
    speed,
    instructions,
  },
  model,
  baseUrl,
  apiKey,
  request,
}) {
  return await request({
    method: "post",
    url: \`\${baseUrl}/v1/audio/speech\`,
    headers: {
      "Content-Type": "application/json",
      Authorization: \`Bearer \${apiKey}\`,
    },
    responseType: "blob",
    data: {
      model: model,
      input: prompt,
      voice: voice,
      response_format: format,
      speed: Number(speed),
      instructions: instructions,
    },
  });
}

return await generateAudio({
  prompt,
  params,
  model,
  baseUrl,
  apiKey,
  request,
});`,
        },
        {
            label: i18n.t("modelPlugin.templates.gemini"),
            script: `/**
 * Gemini TTS: POST models/{model}:generateContent with AUDIO modality.
 * Audio bytes are returned in inlineData.data (base64 PCM).
 * @param {string} prompt - text to speak
 * @param {object} params
 * @param {string} params.voice - prebuilt voice name
 * @param {string} model
 * @param {string} baseUrl
 * @param {string} apiKey
 * @param {function} request
 * @returns {Promise<{data: string}>}
 */
async function generateAudio({
  prompt,
  params: {
    voice,
  },
  model,
  baseUrl,
  apiKey,
  request,
}) {
  const data = await request({
    method: "post",
    url: \`\${baseUrl}/v1beta/models/\${model}:generateContent\`,
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    data: {
      contents: [
        {
          role: "user",
          parts: [{ text: prompt }],
        },
      ],
      generationConfig: {
        responseModalities: ["AUDIO"],
        speechConfig: {
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: voice,
            },
          },
        },
      },
    },
  });
  const parts = data.candidates?.[0]?.content?.parts || [];
  let audio = null;
  for (const part of parts) {
    audio = part.inlineData || part.inline_data;
    if (audio && audio.data) break;
  }
  if (!audio || !audio.data) throw new Error("Gemini did not return audio");
  return { data: audio.data };
}

return await generateAudio({
  prompt,
  params,
  model,
  baseUrl,
  apiKey,
  request,
});`,
        },
    ],
    text: [
        {
            label: i18n.t("modelPlugin.templates.openai"),
            script: `/**
 * OpenAI text: POST /v1/responses.
 * @param {{role: string, content: string}[]} messages - includes the system message when present
 * @param {string} model
 * @param {string} baseUrl
 * @param {string} apiKey
 * @param {string} reasoningEffort - "auto" | "low" | "medium" | "high" | "xhigh"; omit reasoning when "auto"
 * @param {function} request
 * @param {function} onDelta - push streaming text
 * @returns {Promise<string>}
 */
async function generateText({
  messages,
  model,
  baseUrl,
  apiKey,
  reasoningEffort,
  request,
  onDelta,
}) {
  const body = {
    model: model,
    input: messages,
  };
  if (reasoningEffort && reasoningEffort !== "auto") {
    body.reasoning = {
      effort: reasoningEffort,
    };
  }
  const data = await request({
    method: "post",
    url: \`\${baseUrl}/v1/responses\`,
    headers: {
      "Content-Type": "application/json",
      Authorization: \`Bearer \${apiKey}\`,
    },
    data: body,
  });
  const text = data.output_text
    || (data.output || []).flatMap((o) => o.content || []).map((c) => c.text || "").join("")
    || "";
  onDelta(text);
  return text;
}

return await generateText({
  messages,
  model,
  baseUrl,
  apiKey,
  reasoningEffort,
  request,
  onDelta,
});`,
        },
        {
            label: i18n.t("modelPlugin.templates.gemini"),
            script: `/**
 * Gemini text: POST models/{model}:generateContent.
 * System messages are skipped in contents; systemPrompt goes to systemInstruction.
 * @param {{role: string, content: string}[]} messages
 * @param {string} systemPrompt
 * @param {string} model
 * @param {string} baseUrl
 * @param {string} apiKey
 * @param {function} request
 * @param {function} onDelta - push streaming text
 * @returns {Promise<string>}
 */
async function generateText({
  messages,
  systemPrompt,
  model,
  baseUrl,
  apiKey,
  request,
  onDelta,
}) {
  const contents = [];
  for (const message of messages) {
    if (message.role === "system") continue;
    contents.push({
      role: message.role === "assistant" ? "model" : "user",
      parts: [{ text: message.content }],
    });
  }
  const body = {
    contents: contents,
  };
  if (systemPrompt) {
    body.systemInstruction = {
      parts: [{ text: systemPrompt }],
    };
  }
  const data = await request({
    method: "post",
    url: \`\${baseUrl}/v1beta/models/\${model}:generateContent\`,
    headers: {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    },
    data: body,
  });
  let text = "";
  for (const part of data.candidates?.[0]?.content?.parts || []) {
    text += part.text || "";
  }
  onDelta(text);
  return text;
}

return await generateText({
  messages,
  systemPrompt,
  model,
  baseUrl,
  apiKey,
  request,
  onDelta,
});`,
        },
    ],
    };
}

/** Normalize whatever an image script returns into the app's generated-image shape. */
export type PluginImageResult = { dataUrl: string; generationId?: string };

export function normalizePluginImages(result: unknown): PluginImageResult[] {
    const items = Array.isArray(result) ? result : [result];
    const images = items
        .map((item) => {
            if (typeof item === "string") return { dataUrl: item };
            if (item && typeof item === "object") {
                const record = item as Record<string, unknown>;
                const dataUrl =
                    typeof record.dataUrl === "string" ? record.dataUrl : typeof record.url === "string" ? record.url : typeof record.b64_json === "string" ? `data:image/png;base64,${record.b64_json}` : "";
                if (!dataUrl) return null;
                const rawGenerationId = record.generationId ?? record.generation_id;
                const generationId = typeof rawGenerationId === "string" ? rawGenerationId : typeof rawGenerationId === "number" ? String(rawGenerationId) : undefined;
                return { dataUrl, ...(generationId ? { generationId } : {}) };
            }
            return null;
        })
        .filter((item): item is PluginImageResult => Boolean(item));
    if (!images.length) throw new Error(i18n.t("modelPlugin.noImages"));
    return images;
}
