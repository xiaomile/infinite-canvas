import localforage from "localforage";
import { accountStorageScope, localForageStorage, reloadAccountData, USER_DATABASE_NAME, USER_STORAGE_SCOPE } from "@/lib/localforage-storage";
import { useUserStore } from "@/stores/use-user-store";
import { flushCanvasStorage } from "@/stores/canvas/use-canvas-store";

const legacyState = localforage.createInstance({ name: "topboth-canvas", storeName: "app_state" });
const CLAIMED_BY_KEY = "claimed-by";
const CANVAS_KEY = "topboth-canvas:canvas_store";
const ASSET_KEY = "topboth-canvas:asset_store";
const dataStores = ["image_files", "image_previews", "media_files", "image_generation_logs", "video_generation_logs"];
type StoredState = { state: Record<string, unknown>; version?: number };
type Entry = { id: string };

export type LegacyAccountDataSummary = { canvases: number; assets: number; imageLogs: number; videoLogs: number };

function assertAccount() {
    const { serverAccount, sessionId } = useUserStore.getState();
    const storedAccount = JSON.parse(localStorage.getItem("canvas.server-account") || "null");
    if (!serverAccount || !sessionId || localStorage.getItem("canvas.server-session-id") !== sessionId || accountStorageScope(storedAccount) !== USER_STORAGE_SCOPE || accountStorageScope(serverAccount) !== USER_STORAGE_SCOPE || USER_STORAGE_SCOPE === "guest") {
        throw new Error("请登录当前账号后再认领旧数据");
    }
}

function parseState(value: string | null): StoredState {
    if (!value) return { state: {}, version: 0 };
    const parsed = JSON.parse(value) as StoredState;
    if (!parsed || !parsed.state || typeof parsed.state !== "object" || Array.isArray(parsed.state)) throw new Error("旧数据清单格式异常，无法认领");
    return parsed;
}

function entries(state: StoredState, key: string): Entry[] {
    const value = state.state[key] ?? [];
    if (!Array.isArray(value) || value.some((item) => !item || typeof item.id !== "string")) throw new Error("数据清单格式异常，无法认领");
    return value;
}

async function readLegacyState(key: string) {
    return parseState(await legacyState.getItem<string>(key) ?? localStorage.getItem(key));
}

function mergeEntries(current: Entry[], legacy: Entry[]) {
    const merged = new Map(current.map((item) => [item.id, item]));
    for (const item of legacy) if (!merged.has(item.id)) merged.set(item.id, item);
    return [...merged.values()];
}

export async function getLegacyAccountDataSummary(): Promise<LegacyAccountDataSummary | null> {
    assertAccount();
    if (await legacyState.getItem(CLAIMED_BY_KEY)) return null;
    const [canvas, asset, imageLogs, videoLogs] = await Promise.all([
        readLegacyState(CANVAS_KEY),
        readLegacyState(ASSET_KEY),
        localforage.createInstance({ name: "topboth-canvas", storeName: "image_generation_logs" }).length(),
        localforage.createInstance({ name: "topboth-canvas", storeName: "video_generation_logs" }).length(),
    ]);
    const summary = { canvases: entries(canvas, "projects").length, assets: entries(asset, "assets").length, imageLogs, videoLogs };
    return Object.values(summary).some((count) => count > 0) ? summary : null;
}

export async function claimLegacyAccountData() {
    assertAccount();
    if (!navigator.locks) throw new Error("认领需要安全的跨标签锁，请使用 HTTPS 或 localhost 打开后重试");
    await navigator.locks.request("topboth-canvas:legacy-account-claim", async () => {
        assertAccount();
        if (await legacyState.getItem(CLAIMED_BY_KEY)) throw new Error("旧数据已被认领，请重新打开账号弹窗");
        await flushCanvasStorage();
        const [legacyCanvas, legacyAsset] = await Promise.all([readLegacyState(CANVAS_KEY), readLegacyState(ASSET_KEY)]);
        entries(legacyCanvas, "projects");
        entries(legacyCanvas, "deletedProjects");
        entries(legacyAsset, "assets");
        for (const storeName of dataStores) {
            const source = localforage.createInstance({ name: "topboth-canvas", storeName });
            const target = localforage.createInstance({ name: USER_DATABASE_NAME, storeName });
            for (const key of await source.keys()) {
                if (await target.getItem(key) !== null) continue;
                const value = await source.getItem(key);
                if (value !== null) await target.setItem(key, value);
            }
        }
        // 清单最后写入，失败后重试仍保留当前账号已有记录。
        await flushCanvasStorage();
        const [canvasValue, assetValue] = await Promise.all([localForageStorage.getItem(CANVAS_KEY), localForageStorage.getItem(ASSET_KEY)]);
        const canvas = parseState(canvasValue);
        const asset = parseState(assetValue);
        const deletedProjects = entries(canvas, "deletedProjects");
        const deletedIds = new Set(deletedProjects.map((item) => item.id));
        const projects = mergeEntries(entries(canvas, "projects"), entries(legacyCanvas, "projects").filter((item) => !deletedIds.has(item.id)));
        const projectIds = new Set(projects.map((item) => item.id));
        const nextCanvas = { ...legacyCanvas, ...canvas, state: { ...legacyCanvas.state, ...canvas.state, projects, deletedProjects: mergeEntries(deletedProjects, entries(legacyCanvas, "deletedProjects")).filter((item) => !projectIds.has(item.id)) } };
        const nextAsset = { ...legacyAsset, ...asset, state: { ...legacyAsset.state, ...asset.state, assets: mergeEntries(entries(asset, "assets"), entries(legacyAsset, "assets")) } };
        assertAccount();
        await localForageStorage.setItem(CANVAS_KEY, JSON.stringify(nextCanvas));
        await localForageStorage.setItem(ASSET_KEY, JSON.stringify(nextAsset));
        await legacyState.setItem(CLAIMED_BY_KEY, USER_STORAGE_SCOPE);
        reloadAccountData();
    });
}
