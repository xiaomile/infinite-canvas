import localforage from "localforage";
import type { StateStorage } from "zustand/middleware";

type StorageAccount = { serverUrl: string; username: string };

export function accountStorageScope(account: StorageAccount | null) {
    return account ? `${account.serverUrl.trim().replace(/\/+$/, "")}::${account.username}` : "guest";
}

function storedAccount(): StorageAccount | null {
    try {
        if (!localStorage.getItem("canvas.server-session-id")) return null;
        return JSON.parse(localStorage.getItem("canvas.server-account") || "null");
    } catch {
        return null;
    }
}

// 固定当前页面的作用域，切换账号后旧异步任务仍只访问旧库。
export const USER_STORAGE_SCOPE = accountStorageScope(storedAccount());
export const USER_DATABASE_NAME = `topboth-canvas:user:${encodeURIComponent(USER_STORAGE_SCOPE)}`;
const userStorage = localforage.createInstance({ name: USER_DATABASE_NAME, storeName: "app_state" });
localforage.config({ name: "topboth-canvas", storeName: "app_state" });

export const localForageStorage: StateStorage = {
    getItem: async (name) => {
        if (typeof window === "undefined") return null;
        return userStorage.getItem<string>(name);
    },
    setItem: async (name, value) => {
        if (typeof window === "undefined") return;
        await userStorage.setItem(name, value);
    },
    removeItem: async (name) => {
        if (typeof window === "undefined") return;
        await userStorage.removeItem(name);
    },
};

export function reloadAccountData() {
    window.location.replace(`${import.meta.env.BASE_URL}canvas`);
}
