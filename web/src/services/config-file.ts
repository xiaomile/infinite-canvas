import { saveAs } from "file-saver";

import i18n from "@/i18n";
import { useConfigStore, type AiConfig, type WebdavSyncConfig } from "@/stores/use-config-store";
import { usePromptSourceStore, type PromptSourceSchedule } from "@/stores/use-prompt-source-store";
import type { PromptSource } from "@/services/api/prompt-source-presets";
import { STSAT_BASE_URL } from "@/constant/runtime-config";
import { saveSharedCanvasConfig } from "@/services/api/shared-canvas-config";
import { useUserStore } from "@/stores/use-user-store";

type AppConfigFile = {
    app: "topboth-canvas";
    version: 1;
    exportedAt: string;
    config: AiConfig;
    webdav: WebdavSyncConfig;
    promptSources: {
        sources: PromptSource[];
        schedule: PromptSourceSchedule;
    };
};

export function exportAppConfig() {
    const { config, webdav } = useConfigStore.getState();
    const { sources, schedule } = usePromptSourceStore.getState();
    const exportedConfig = STSAT_BASE_URL ? { ...config, apiKey: "", channels: config.channels.map((channel) => ({ ...channel, apiKey: "" })) } : config;
    const data: AppConfigFile = { app: "topboth-canvas", version: 1, exportedAt: new Date().toISOString(), config: exportedConfig, webdav, promptSources: { sources, schedule } };
    saveAs(new Blob([JSON.stringify(data, null, 2)], { type: "application/json;charset=utf-8" }), "topboth-canvas-config.json");
}

export async function importAppConfig(file: File) {
    let data: AppConfigFile;
    try {
        data = JSON.parse(await file.text()) as AppConfigFile;
    } catch {
        throw new Error(i18n.t("config.invalidFile"));
    }
    if (data.app !== "topboth-canvas" || data.version !== 1 || !data.config || !data.webdav || !data.promptSources) throw new Error(i18n.t("config.invalidFile"));
    const current = useConfigStore.getState();
    const account = useUserStore.getState().serverAccount;
    const config = STSAT_BASE_URL
        ? account?.role === "admin"
            ? { ...current.config, ...data.config, proxyEnabled: current.config.proxyEnabled, proxyUrl: current.config.proxyUrl }
            : { ...current.config, proxyEnabled: data.config.proxyEnabled, proxyUrl: data.config.proxyUrl }
        : data.config;
    useConfigStore.setState({ webdav: data.webdav });
    if (STSAT_BASE_URL && account?.role === "admin") useConfigStore.getState().applySharedConfig(await saveSharedCanvasConfig(config));
    else useConfigStore.setState({ config });
    usePromptSourceStore.setState(data.promptSources);
}
