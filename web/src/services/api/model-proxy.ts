import { STSAT_BASE_URL } from "@/constant/runtime-config";
import { withLocalProxy, type AiConfig } from "@/stores/use-config-store";
import { useUserStore } from "@/stores/use-user-store";

type ModelRequestConfig = Pick<AiConfig, "serverChannelId">;

export function isServerManagedModel(config: ModelRequestConfig) {
    return Boolean(STSAT_BASE_URL && config.serverChannelId);
}

export function modelRequestUrl(config: ModelRequestConfig, url: string) {
    if (!isServerManagedModel(config)) return withLocalProxy(url);
    return `${STSAT_BASE_URL.replace(/\/+$/, "")}/canvas/model-proxy/${encodeURIComponent(config.serverChannelId!)}?path=${encodeURIComponent(url)}`;
}

export function modelRequestHeaders(config: ModelRequestConfig, headers: HeadersInit = {}): Record<string, string> {
    const result = new Headers(headers);
    if (isServerManagedModel(config)) {
        const sessionId = useUserStore.getState().sessionId;
        if (!sessionId) throw new Error("请先登录后再使用服务器模型渠道");
        result.delete("Authorization");
        result.delete("x-goog-api-key");
        result.set("x-session-id", sessionId);
    }
    const entries: Record<string, string> = {};
    result.forEach((value, name) => { entries[name] = value; });
    return entries;
}

export function modelApiUrl(config: Pick<AiConfig, "baseUrl" | "serverChannelId">, path: string) {
    const baseUrl = config.baseUrl.trim().replace(/\/+$/, "");
    return modelRequestUrl(config, `${baseUrl.toLowerCase().endsWith("/v1") ? baseUrl : `${baseUrl}/v1`}${path}`);
}

export function isModelRequestTarget(config: Pick<AiConfig, "baseUrl">, url: string) {
    if (!/^https?:/i.test(url)) return !/^[a-z][a-z\d+.-]*:/i.test(url) && !url.startsWith("//");
    const base = new URL(config.baseUrl, window.location.origin);
    const target = new URL(url, window.location.origin);
    const prefix = base.pathname.replace(/\/+$/, "");
    return base.origin === target.origin && (target.pathname === prefix || target.pathname.startsWith(`${prefix}/`));
}
