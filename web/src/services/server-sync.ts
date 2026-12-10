import i18n from "@/i18n";
import { accountStorageScope, USER_STORAGE_SCOPE } from "@/lib/localforage-storage";
import { useUserStore } from "@/stores/use-user-store";

const SERVER_REQUEST_TIMEOUT_MS = 120000;
const serverText = (key: string) => i18n.t(`config.serverSync.errors.${key}`);

export async function testServerConnection(url: string) {
    assertServerUrl(url);
    const response = await serverFetch(url, "health", { method: "GET" });
    if (!response.ok) throw new Error(serverText("testFailed"));
    const health = await response.json();
    if (health.version !== 2 || health.userScoped !== true) throw new Error("同步服务尚未启用账号隔离，请更新服务端后重试");
}

export async function downloadServerFile(url: string, path: string) {
    assertServerUrl(url);
    const response = await serverFetch(url, `files/${path}`, { method: "GET" });
    if (response.status === 404) return null;
    if (!response.ok) throw new Error(serverText("downloadFailed"));
    const file = await response.blob();
    return file.size ? file : null;
}

export async function uploadServerFile(url: string, path: string, file: Blob, contentType = "application/octet-stream") {
    assertServerUrl(url);
    const response = await serverFetch(url, `files/${path}`, {
        method: "PUT",
        headers: { "Content-Type": contentType },
        body: file,
    });
    if (!response.ok) throw new Error(serverText("uploadFailed"));
}

async function serverFetch(url: string, path: string, init: RequestInit) {
    const { sessionId, serverAccount } = useUserStore.getState();
    if (!sessionId || !serverAccount) throw new Error("请先登录账号再使用服务器同步");
    let storedAccount;
    try { storedAccount = JSON.parse(localStorage.getItem("canvas.server-account") || "null"); } catch { storedAccount = null; }
    if (accountStorageScope(serverAccount) !== USER_STORAGE_SCOPE || accountStorageScope(storedAccount) !== USER_STORAGE_SCOPE || localStorage.getItem("canvas.server-session-id") !== sessionId) {
        throw new Error("账号已切换，请刷新后再同步");
    }
    const headers = new Headers(init.headers);
    headers.set("x-session-id", sessionId);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), SERVER_REQUEST_TIMEOUT_MS);
    try {
        return await fetch(`${url.trim().replace(/\/+$/, "")}/canvas/sync/${path}`, { ...init, headers, signal: controller.signal });
    } catch (error) {
        if (error instanceof Error && error.name === "AbortError") throw new Error(serverText("requestTimeout"));
        if (error instanceof TypeError) throw new Error(serverText("connectionFailed"));
        throw error;
    } finally {
        window.clearTimeout(timer);
    }
}

function assertServerUrl(url: string) {
    if (!url.trim()) throw new Error(serverText("urlRequired"));
}
