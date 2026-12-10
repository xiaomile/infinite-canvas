import axios from "axios";

import { STSAT_BASE_URL } from "@/constant/runtime-config";

export type ServerUserResponse = {
    success: boolean;
    message?: string;
    sessionId?: string;
    username?: string;
    realname?: string;
    role?: string;
    brand?: string;
    brandToken?: string;
};

export function normalizeServerUrl(serverUrl: string) {
    return serverUrl.trim().replace(/\/+$/, "");
}

function requireStsatUrl() {
    if (!STSAT_BASE_URL) throw new Error("STSAT_BASE_URL_NOT_CONFIGURED");
    return normalizeServerUrl(STSAT_BASE_URL);
}

export async function login(username: string, password: string) {
    const { data } = await axios.post<ServerUserResponse>(`${requireStsatUrl()}/auth/login`, { username, password });
    return data;
}

export async function fetchCurrentUser(sessionId: string) {
    const { data } = await axios.get<ServerUserResponse>(`${requireStsatUrl()}/auth/current-user`, { headers: { "x-session-id": sessionId } });
    return data;
}

export async function logout(sessionId: string) {
    await axios.post(`${requireStsatUrl()}/auth/logout`, undefined, { headers: { "x-session-id": sessionId } });
}
