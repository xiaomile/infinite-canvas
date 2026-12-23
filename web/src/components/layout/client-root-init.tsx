import type { ReactNode } from "react";
import { isAxiosError } from "axios";
import { useEffect, useRef } from "react";
import { App } from "antd";
import { useTranslation } from "react-i18next";

import { fetchCurrentUser } from "@/services/api/server-auth";
import { fetchSharedCanvasConfig } from "@/services/api/shared-canvas-config";
import { useConfigStore } from "@/stores/use-config-store";
import { usePromptSourceScheduler } from "@/hooks/use-prompt-source-scheduler";
import { STSAT_BASE_URL } from "@/constant/runtime-config";
import { useUserStore } from "@/stores/use-user-store";

export function ClientRootInit({ children }: { children: ReactNode }) {
    const { message } = App.useApp();
    const { t } = useTranslation();
    const handledConfigParams = useRef(false);
    const importChannelCredentials = useConfigStore((state) => state.importChannelCredentials);
    const openConfigDialog = useConfigStore((state) => state.openConfigDialog);
    const sessionId = useUserStore((state) => state.sessionId);
    const setServerAccount = useUserStore((state) => state.setServerAccount);
    const clearServerAccount = useUserStore((state) => state.clearServerAccount);

    usePromptSourceScheduler();

    useEffect(() => {
        const handleStorage = (event: StorageEvent) => {
            if (event.key !== "canvas.server-session-id" && event.key !== null) return;
            void import("@/stores/canvas/use-canvas-store").then(async ({ flushCanvasStorage }) => {
                await flushCanvasStorage();
                window.location.reload();
            });
        };
        window.addEventListener("storage", handleStorage);
        return () => window.removeEventListener("storage", handleStorage);
    }, []);

    useEffect(() => {
        if (!STSAT_BASE_URL) return;
        useConfigStore.setState({ sharedConfigLoaded: false });
        if (!sessionId) return;
        let cancelled = false;
        const isCurrent = () => !cancelled && localStorage.getItem("canvas.server-session-id") === sessionId;
        void fetchCurrentUser(sessionId)
            .then(async (result) => {
                if (!isCurrent()) return;
                if (!result.success || !result.username) {
                    await clearServerAccount();
                    return;
                }
                await setServerAccount({
                    serverUrl: STSAT_BASE_URL,
                    username: result.username,
                    realname: result.realname || "",
                    role: result.role || "",
                    brand: result.brand || "",
                }, sessionId, result.brandToken);
                if (!isCurrent()) return;
                try {
                    const config = await fetchSharedCanvasConfig();
                    if (isCurrent()) useConfigStore.getState().applySharedConfig(config);
                } catch {
                    if (isCurrent()) message.error("共享模型配置加载失败，请刷新后重试");
                }
            })
            .catch(async (error) => {
                if (!isCurrent()) return;
                if (isAxiosError(error) && error.response?.status === 401) await clearServerAccount();
                else message.warning("暂时无法验证账号，请检查服务器连接后重试");
            });
        return () => { cancelled = true; };
    }, [clearServerAccount, message, sessionId, setServerAccount]);

    useEffect(() => {
        if (handledConfigParams.current) return;
        const searchParams = new URLSearchParams(window.location.search);
        const baseUrl = searchParams.get("baseUrl") || searchParams.get("baseurl");
        const apiKey = searchParams.get("apiKey") || searchParams.get("apikey");
        if (!baseUrl && !apiKey) return;
        handledConfigParams.current = true;
        searchParams.delete("baseUrl");
        searchParams.delete("baseurl");
        searchParams.delete("apiKey");
        searchParams.delete("apikey");
        window.history.replaceState(null, "", `${window.location.pathname}${searchParams.size ? `?${searchParams}` : ""}${window.location.hash}`);
        if (STSAT_BASE_URL && useUserStore.getState().serverAccount?.role !== "admin") {
            message.warning("渠道只能由管理员配置");
            return;
        }
        const result = importChannelCredentials({ baseUrl, apiKey });
        openConfigDialog(false, "channels");
        if (result.status === "created") message.success(t("config.importedChannelCreated", { name: result.channelName }));
        else if (result.status === "updated") message.success(t("config.importedChannelUpdated", { name: result.channelName }));
        else if (result.status === "missing-base-url") message.error(t("config.importedChannelBaseUrlRequired"));
        else message.error(t("config.importedChannelBaseUrlInvalid"));
    }, [importChannelCredentials, message, openConfigDialog, t]);

    return <>{children}</>;
}
