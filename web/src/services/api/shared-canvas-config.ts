import axios from "axios";

import { STSAT_BASE_URL } from "@/constant/runtime-config";
import type { AiConfig } from "@/stores/use-config-store";
import { useUserStore } from "@/stores/use-user-store";

function requestConfig() {
    const sessionId = useUserStore.getState().sessionId;
    if (!STSAT_BASE_URL || !sessionId) throw new Error("登录后才能读取共享模型配置");
    return {
        baseURL: STSAT_BASE_URL.replace(/\/+$/, ""),
        headers: { "x-session-id": sessionId },
    };
}

export async function fetchSharedCanvasConfig() {
    const { data } = await axios.get<{ success: boolean; config: Partial<AiConfig> }>("/canvas/config", requestConfig());
    if (!data.success) throw new Error("共享配置请求失败");
    return data.config;
}

export async function saveSharedCanvasConfig(config: AiConfig) {
    const { data } = await axios.put<{ success: boolean; config: Partial<AiConfig> }>(
        "/canvas/config",
        { config: { ...config, apiKey: "", serverChannelId: undefined } },
        requestConfig(),
    );
    if (!data.success) throw new Error("共享配置请求失败");
    return data.config;
}
