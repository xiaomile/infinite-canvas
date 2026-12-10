import axios from "axios";

import { useUserStore } from "@/stores/use-user-store";
import { normalizeServerUrl } from "./server-auth";

export type BrandSummary = { brandId: string; name: string; profileVersion: string | number };
export type BrandContext = { brandId: string; profileVersion: BrandSummary["profileVersion"]; referenceIds: string[] };
export type BrandProfile = Pick<BrandContext, "brandId" | "profileVersion"> & {
    rules: { visual: string[]; required: string[]; forbidden: string[] };
    references: { referenceId: string; role: string; label: string; previewUrl: string }[];
};

export function requireBrandSession() {
    const { serverAccount, brandToken } = useUserStore.getState();
    if (!serverAccount || !brandToken) throw new Error("请在右上角重新登录拓全Gen，以使用品牌档案");
    return { serverUrl: normalizeServerUrl(serverAccount.serverUrl), headers: { Authorization: `Bearer ${brandToken}` } };
}

export async function fetchBrands(signal?: AbortSignal) {
    const { serverUrl, headers } = requireBrandSession();
    const { data } = await axios.get<{ brands: BrandSummary[] }>(`${serverUrl}/api/brands`, { headers, signal });
    return data.brands;
}

export async function fetchBrandProfile(brand: BrandSummary, signal?: AbortSignal) {
    const { serverUrl, headers } = requireBrandSession();
    const { data } = await axios.get<{ profile: BrandProfile }>(`${serverUrl}/api/brands/${encodeURIComponent(brand.brandId)}/profile`, { headers, params: { version: brand.profileVersion }, signal });
    if (data.profile.brandId !== brand.brandId || String(data.profile.profileVersion) !== String(brand.profileVersion)) throw new Error("返回的品牌档案与所选版本不符");
    return data.profile;
}

export async function fetchBrandReferencePreview(previewUrl: string, signal?: AbortSignal) {
    const { serverUrl, headers } = requireBrandSession();
    const url = new URL(previewUrl, `${serverUrl}/`);
    if (!/^https?:$/.test(url.protocol)) throw new Error("无效的品牌样板预览地址");
    if (url.origin !== new URL(serverUrl).origin) return url.href;
    const { data } = await axios.get<Blob>(url.href, { headers, responseType: "blob", signal });
    return URL.createObjectURL(data);
}
