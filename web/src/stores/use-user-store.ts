import { create } from "zustand";
import { accountStorageScope, USER_STORAGE_SCOPE, reloadAccountData } from "@/lib/localforage-storage";

async function prepareAccountSwitch(account: ServerAccount | null) {
    const switching = accountStorageScope(account) !== USER_STORAGE_SCOPE;
    if (switching) {
        const { flushCanvasStorage } = await import("@/stores/canvas/use-canvas-store");
        await flushCanvasStorage();
    }
    return switching;
}

export type LocalUser = {
    id: string;
    username: string;
    displayName: string;
    avatarUrl: string;
};

export type ServerAccount = {
    serverUrl: string;
    username: string;
    realname: string;
    role: string;
    brand: string;
};

const SERVER_ACCOUNT_STORAGE_KEY = "canvas.server-account";
const SERVER_SESSION_STORAGE_KEY = "canvas.server-session-id";
const BRAND_TOKEN_STORAGE_KEY = "canvas.brand-token";

function loadServerAccount(): ServerAccount | null {
    if (!localStorage.getItem(SERVER_SESSION_STORAGE_KEY)) return null;
    try {
        const raw = localStorage.getItem(SERVER_ACCOUNT_STORAGE_KEY);
        return raw ? (JSON.parse(raw) as ServerAccount) : null;
    } catch {
        return null;
    }
}

function loadStorageValue(key: string) {
    return localStorage.getItem(key);
}

type UserStore = {
    user: LocalUser | null;
    serverAccount: ServerAccount | null;
    sessionId: string | null;
    brandToken: string | null;
    clearSession: () => void;
    setServerAccount: (account: ServerAccount, sessionId: string, brandToken?: string) => Promise<void>;
    clearServerAccount: () => Promise<void>;
};

export const useUserStore = create<UserStore>()((set) => ({
    user: null,
    serverAccount: loadServerAccount(),
    sessionId: loadStorageValue(SERVER_SESSION_STORAGE_KEY),
    brandToken: loadStorageValue(BRAND_TOKEN_STORAGE_KEY),
    clearSession: () => set({ user: null }),
    setServerAccount: async (account, sessionId, brandToken) => {
        const previousSession = localStorage.getItem(SERVER_SESSION_STORAGE_KEY);
        const switching = await prepareAccountSwitch(account);
        if (localStorage.getItem(SERVER_SESSION_STORAGE_KEY) !== previousSession) return;
        localStorage.setItem(SERVER_ACCOUNT_STORAGE_KEY, JSON.stringify(account));
        localStorage.setItem(SERVER_SESSION_STORAGE_KEY, sessionId);
        if (brandToken) localStorage.setItem(BRAND_TOKEN_STORAGE_KEY, brandToken);
        else localStorage.removeItem(BRAND_TOKEN_STORAGE_KEY);
        if (switching) reloadAccountData();
        else set({ serverAccount: account, sessionId, brandToken: brandToken || null });
    },
    clearServerAccount: async () => {
        const previousSession = localStorage.getItem(SERVER_SESSION_STORAGE_KEY);
        const switching = await prepareAccountSwitch(null);
        if (localStorage.getItem(SERVER_SESSION_STORAGE_KEY) !== previousSession) return;
        localStorage.removeItem(SERVER_ACCOUNT_STORAGE_KEY);
        localStorage.removeItem(SERVER_SESSION_STORAGE_KEY);
        localStorage.removeItem(BRAND_TOKEN_STORAGE_KEY);
        if (switching) reloadAccountData();
        else set({ serverAccount: null, sessionId: null, brandToken: null, user: null });
    },
}));
