import { useEffect, useState } from "react";
import { Alert, Button, Checkbox, Modal, Select, Spin } from "antd";

import { fetchBrandProfile, fetchBrandReferencePreview, fetchBrands, type BrandContext, type BrandProfile, type BrandSummary } from "@/services/api/brand-profile";
import { normalizeServerUrl } from "@/services/api/server-auth";
import { useCanvasStore } from "@/stores/canvas/use-canvas-store";
import { useUserStore } from "@/stores/use-user-store";

const ruleLabels = { visual: "视觉规则", required: "必须遵守", forbidden: "禁止事项" } as const;

export function CanvasBrandDialog({ projectId, context, onClose, onApply }: {
    projectId: string;
    context?: BrandContext;
    onClose: () => void;
    onApply: (context?: BrandContext) => void;
}) {
    const binding = useCanvasStore((state) => state.projects.find((project) => project.id === projectId)?.brandBinding);
    const updateProject = useCanvasStore((state) => state.updateProject);
    const account = useUserStore((state) => state.serverAccount);
    const brandToken = useUserStore((state) => state.brandToken);
    const serverUrl = normalizeServerUrl(account?.serverUrl || "");
    const [brands, setBrands] = useState<BrandSummary[]>([]);
    const [profile, setProfile] = useState<BrandProfile>();
    const [enabled, setEnabled] = useState(Boolean(context));
    const [removed, setRemoved] = useState<string[]>([]);
    const [listLoading, setListLoading] = useState(false);
    const [profileLoading, setProfileLoading] = useState(false);
    const [listError, setListError] = useState("");
    const [profileError, setProfileError] = useState("");
    const brand = binding?.serverUrl === serverUrl ? brands.find((item) => item.brandId === binding.brandId) : undefined;
    const previewVersion = brand && context?.brandId === brand.brandId ? context.profileVersion : brand?.profileVersion;

    useEffect(() => {
        setBrands([]);
        setListError("");
        setListLoading(Boolean(brandToken));
        if (!brandToken) return;
        const controller = new AbortController();
        void fetchBrands(controller.signal)
            .then((items) => { if (!controller.signal.aborted) setBrands(items); })
            .catch(() => { if (!controller.signal.aborted) setListError("无法读取品牌列表，请确认拓全Gen登录和档案权限"); })
            .finally(() => { if (!controller.signal.aborted) setListLoading(false); });
        return () => controller.abort();
    }, [account, brandToken]);

    useEffect(() => {
        setProfile(undefined);
        setProfileError("");
        setProfileLoading(Boolean(brand));
        if (!brand || previewVersion === undefined || !brandToken) return;
        const controller = new AbortController();
        void fetchBrandProfile({ ...brand, profileVersion: previewVersion }, controller.signal)
            .then((item) => {
                if (controller.signal.aborted) return;
                setProfile(item);
                setRemoved(context && context.brandId === item.brandId ? item.references.filter((reference) => !context.referenceIds.includes(reference.referenceId)).map((reference) => reference.referenceId) : []);
            })
            .catch(() => { if (!controller.signal.aborted) setProfileError("无法读取此版本品牌档案，请确认档案仍可用且账号有权限"); })
            .finally(() => { if (!controller.signal.aborted) setProfileLoading(false); });
        return () => controller.abort();
    }, [account, brand, brandToken, context, previewVersion]);

    const visibleProfile = brandToken && profile && !profileLoading && profile.brandId === brand?.brandId && String(profile.profileVersion) === String(previewVersion) ? profile : undefined;
    const apply = () => {
        onApply(enabled && visibleProfile ? {
            brandId: visibleProfile.brandId,
            profileVersion: visibleProfile.profileVersion,
            referenceIds: visibleProfile.references.filter((item) => !removed.includes(item.referenceId)).map((item) => item.referenceId),
        } : undefined);
        onClose();
    };
    const bind = (brandId?: string) => {
        updateProject(projectId, { brandBinding: brandId ? { serverUrl, brandId } : undefined });
        setEnabled(false);
        onApply(undefined);
    };

    return (
        <Modal title="品牌档案" open onCancel={onClose} onOk={apply} okText="确认" cancelText="取消" okButtonProps={{ disabled: enabled && !visibleProfile }}>
            <div className="flex flex-col gap-3">
                {!brandToken ? <Alert type="info" message="请在右上角重新登录拓全Gen，以读取品牌档案。" /> : null}
                <div className="flex items-center gap-2">
                    <Select<string> className="min-w-0 flex-1" aria-label="绑定品牌" placeholder="选择并绑定项目品牌" value={brand?.brandId} loading={listLoading} disabled={!brandToken || listLoading}
                        options={brands.map((item) => ({ value: item.brandId, label: item.name }))} onChange={(id) => bind(id)} />
                    {binding ? <Button type="text" onClick={() => bind()}>解绑</Button> : null}
                </div>
                {listError || profileError ? <Alert type="error" message={listError || profileError} /> : null}
                {binding && brandToken && !brand && !listLoading && !listError ? <Alert type="warning" message="已绑定的品牌在当前服务器或账号下不可用，请选择其他品牌或解绑。" /> : null}
                {profileLoading ? <Spin /> : null}
                {visibleProfile && brandToken ? (
                    <>
                        <div className="text-sm font-medium">已发布版本：{visibleProfile.profileVersion}</div>
                        <div className="max-h-[50vh] space-y-3 overflow-y-auto">
                            {Object.entries(ruleLabels).map(([key, title]) => {
                                const rules = visibleProfile.rules[key as keyof typeof ruleLabels];
                                return rules.length ? <div key={key}><div className="font-medium">{title}</div><ul className="list-disc pl-5">{rules.map((rule, index) => <li key={index}>{rule}</li>)}</ul></div> : null;
                            })}
                            {visibleProfile.references.map((item) => (
                                <div key={item.referenceId} className="flex items-center gap-3">
                                    <BrandPreview url={item.previewUrl} label={item.label} />
                                    <span className="flex-1">{item.label} · {item.role}</span>
                                    <Button type="text" onClick={() => setRemoved((ids) => ids.includes(item.referenceId) ? ids.filter((id) => id !== item.referenceId) : [...ids, item.referenceId])}>{removed.includes(item.referenceId) ? "恢复" : "移除"}</Button>
                                </div>
                            ))}
                        </div>
                    </>
                ) : null}
                <Checkbox checked={enabled} disabled={!visibleProfile && !enabled} onChange={(event) => setEnabled(event.target.checked)}>应用到下一次画布生图</Checkbox>
                <div className="text-xs opacity-70">仅支持内置拓全Gen Agnes 后台任务模板。移除全部样板仍会应用品牌规则。</div>
            </div>
        </Modal>
    );
}

function BrandPreview({ url, label }: { url: string; label: string }) {
    const [src, setSrc] = useState("");
    const [failed, setFailed] = useState(false);
    useEffect(() => {
        const controller = new AbortController();
        let preview = "";
        setSrc("");
        setFailed(false);
        void fetchBrandReferencePreview(url, controller.signal).then((value) => {
            preview = value;
            if (controller.signal.aborted) {
                if (preview.startsWith("blob:")) URL.revokeObjectURL(preview);
            } else setSrc(preview);
        }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
        return () => {
            controller.abort();
            if (preview.startsWith("blob:")) URL.revokeObjectURL(preview);
        };
    }, [url]);
    return src && !failed ? <img src={src} alt={label} referrerPolicy="no-referrer" className="size-14 rounded object-contain" onError={() => setFailed(true)} /> : <span className="grid size-14 shrink-0 place-items-center text-center text-xs opacity-70">{failed ? "预览不可用" : "加载中"}</span>;
}
