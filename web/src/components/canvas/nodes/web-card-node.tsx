import { App, Input, InputNumber, Select } from "antd";
import { Code2, ImagePlus, LayoutTemplate, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { nanoid } from "nanoid";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import i18n from "@/i18n";
import { captureWebCard, renderWebCard, WEB_CARD_TEMPLATES, type WebCardData } from "@/lib/canvas/web-card";
import { deleteStoredImages, uploadImage } from "@/services/image-storage";
import { CanvasNodeType } from "@/types/canvas";
import type { CanvasNodeContext, CanvasNodeDefinition } from "@/types/canvas-plugin";

const buttonClass = "inline-flex items-center gap-1.5 rounded px-2 py-1.5 text-xs hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-40";
const initialData = () => structuredClone(WEB_CARD_TEMPLATES[0].data);

function WebCardContent({ ctx }: { ctx: CanvasNodeContext }) {
    const { t } = useTranslation();
    const container = useRef<HTMLDivElement>(null);
    const [size, setSize] = useState({ width: 0, height: 0 });
    const data = ctx.node.metadata?.webCard;
    const preview = useMemo(() => {
        try { return { html: renderWebCard(data || initialData()), error: false }; }
        catch { return { html: "", error: true }; }
    }, [data]);
    useEffect(() => {
        if (!container.current) return;
        const observer = new ResizeObserver(([entry]) => setSize({ width: entry.contentRect.width, height: entry.contentRect.height }));
        observer.observe(container.current);
        return () => observer.disconnect();
    }, []);
    const card = data || WEB_CARD_TEMPLATES[0].data;
    const scale = Math.min(size.width / card.width, size.height / card.height);
    return <div ref={container} className="pointer-events-none relative h-full w-full overflow-hidden" style={{ color: ctx.theme.node.muted }}>
        {preview.error ? <div className="p-4 text-xs">{t("canvas.webCard.previewError")}</div> : <iframe title={t("canvas.webCard.title")} sandbox="" srcDoc={preview.html} tabIndex={-1} aria-hidden="true" scrolling="no" className="absolute border-0" style={{ width: card.width, height: card.height, left: (size.width - card.width * scale) / 2, top: (size.height - card.height * scale) / 2, transform: `scale(${scale})`, transformOrigin: "top left" }} />}
    </div>;
}

function WebCardPanel({ ctx, onClose }: { ctx: CanvasNodeContext; onClose: () => void }) {
    const { t } = useTranslation();
    const { message } = App.useApp();
    const [draft, setDraft] = useState<WebCardData>(() => structuredClone(ctx.node.metadata?.webCard || initialData()));
    const [tab, setTab] = useState<"fields" | "html">("fields");
    const [busy, setBusy] = useState(false);
    const busyRef = useRef(false);
    const editedNodeId = useRef(ctx.node.id);
    useEffect(() => {
        if (editedNodeId.current === ctx.node.id) return;
        editedNodeId.current = ctx.node.id;
        setDraft(structuredClone(ctx.node.metadata?.webCard || initialData()));
        setTab("fields");
    }, [ctx.node.id, ctx.node.metadata?.webCard]);
    const fieldPatch = (index: number, patch: Partial<WebCardData["fields"][number]>) => setDraft((current) => ({ ...current, fields: current.fields.map((field, i) => i === index ? { ...field, ...patch } : field) }));
    function save() {
        if (!Number.isInteger(draft.width) || !Number.isInteger(draft.height) || draft.width <= 0 || draft.height <= 0) throw new Error(t("canvas.webCard.invalidSize"));
        const keys = draft.fields.map((field) => field.key.trim());
        if (keys.some((key) => !key) || new Set(keys).size !== keys.length) throw new Error(t("canvas.webCard.invalidFields"));
        const data = { ...draft, fields: draft.fields.map((field) => ({ ...field, key: field.key.trim() })) };
        renderWebCard(data);
        if (!ctx.getNode(ctx.node.id)) throw new Error(t("canvas.webCard.nodeRemoved"));
        ctx.updateMetadata({ webCard: structuredClone(data) });
        return data;
    }
    async function generate() {
        if (busyRef.current) return;
        busyRef.current = true;
        setBusy(true);
        try {
            const data = save();
            const blob = await captureWebCard(data);
            const source = ctx.getNode(ctx.node.id);
            if (!source) throw new Error(t("canvas.webCard.nodeRemoved"));
            const image = await uploadImage(blob);
            if (!ctx.getNode(ctx.node.id)) {
                if (image.storageKey) await deleteStoredImages([image.storageKey]);
                throw new Error(t("canvas.webCard.nodeRemoved"));
            }
            const id = nanoid();
            const width = Math.min(image.width, 480);
            ctx.applyOps([
                { type: "add_node", id, nodeType: CanvasNodeType.Image, title: t("canvas.webCard.imageTitle", { title: source.title }), position: { x: source.position.x + source.width + 80, y: source.position.y }, width, height: width * image.height / image.width, metadata: { content: image.url, storageKey: image.storageKey, naturalWidth: image.width, naturalHeight: image.height, bytes: image.bytes, mimeType: image.mimeType, status: "success" } },
                { type: "connect_nodes", fromNodeId: source.id, toNodeId: id },
                { type: "select_nodes", ids: [id] },
            ]);
            message.success(t("canvas.webCard.generated"));
        } catch (error) {
            message.error(error instanceof Error ? error.message : t("canvas.webCard.generateError"));
        } finally {
            busyRef.current = false;
            setBusy(false);
        }
    }
    return <div className="w-[640px] max-w-[85vw] space-y-3 rounded-xl border p-4" style={{ background: ctx.theme.node.panel, borderColor: ctx.theme.node.stroke, color: ctx.theme.node.text }} onMouseDown={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()} onWheel={(event) => event.stopPropagation()}>
        <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2 text-sm font-medium"><LayoutTemplate className="size-4" />{t("canvas.webCard.title")}</span>
            <button type="button" className={buttonClass} onClick={onClose} aria-label={t("canvas.webCard.close")}><X className="size-4" /></button>
        </div>
        <div className="flex flex-wrap items-end gap-3">
            <label className="min-w-40 flex-1 space-y-1 text-xs"><span>{t("canvas.webCard.template")}</span><Select className="w-full" disabled={busy} value={draft.templateId} options={WEB_CARD_TEMPLATES.map((template) => ({ value: template.id, label: t(template.nameKey) }))} onChange={(id) => { const template = WEB_CARD_TEMPLATES.find((item) => item.id === id); if (template) setDraft(structuredClone(template.data)); }} /></label>
            <label className="space-y-1 text-xs"><span className="block">{t("canvas.webCard.width")}</span><InputNumber aria-label={t("canvas.webCard.width")} disabled={busy} precision={0} value={draft.width} onChange={(width) => setDraft((current) => ({ ...current, width: width ?? 0 }))} /></label>
            <label className="space-y-1 text-xs"><span className="block">{t("canvas.webCard.height")}</span><InputNumber aria-label={t("canvas.webCard.height")} disabled={busy} precision={0} value={draft.height} onChange={(height) => setDraft((current) => ({ ...current, height: height ?? 0 }))} /></label>
        </div>
        <div className="text-xs" style={{ color: ctx.theme.node.muted }}>{t("canvas.webCard.templateHint")}</div>
        <div className="flex gap-1 border-b pb-2" style={{ borderColor: ctx.theme.node.stroke }}>
            <button type="button" className={buttonClass} style={{ color: tab === "fields" ? ctx.theme.node.text : ctx.theme.node.muted }} onClick={() => setTab("fields")}><Pencil className="size-3.5" />{t("canvas.webCard.parameters")}</button>
            <button type="button" className={buttonClass} style={{ color: tab === "html" ? ctx.theme.node.text : ctx.theme.node.muted }} onClick={() => setTab("html")}><Code2 className="size-3.5" />{t("canvas.webCard.html")}</button>
        </div>
        <div className="max-h-[45vh] space-y-3 overflow-y-auto pr-1">
            {tab === "html" ? <>
                <div className="text-xs" style={{ color: ctx.theme.node.muted }}>{t("canvas.webCard.htmlHint", { interpolation: { prefix: "[[", suffix: "]]" } })}</div>
                <Input.TextArea aria-label={t("canvas.webCard.html")} disabled={busy} value={draft.html} onChange={(event) => setDraft((current) => ({ ...current, html: event.target.value }))} autoSize={{ minRows: 10, maxRows: 18 }} className="font-mono text-xs" spellCheck={false} />
            </> : <>
                {draft.fields.map((field, index) => <div key={index} className="space-y-2 border-b pb-3" style={{ borderColor: ctx.theme.node.stroke }}>
                    <div className="flex items-center gap-2">
                        <Input aria-label={t("canvas.webCard.fieldLabel")} placeholder={t("canvas.webCard.fieldLabel")} disabled={busy} value={field.label} onChange={(event) => fieldPatch(index, { label: event.target.value })} />
                        <Input aria-label={t("canvas.webCard.fieldKey")} placeholder={t("canvas.webCard.fieldKey")} disabled={busy} value={field.key} onChange={(event) => fieldPatch(index, { key: event.target.value })} className="font-mono" />
                        <Select<NonNullable<WebCardData["fields"][number]["type"]>> aria-label={t("canvas.webCard.fieldType")} className="min-w-24" disabled={busy} value={field.type || "text"} options={["text", "table", "select"].map((value) => ({ value, label: t(`canvas.webCard.fieldTypes.${value}`) }))} onChange={(type) => fieldPatch(index, { type })} />
                        <button type="button" className={buttonClass} disabled={busy} aria-label={t("canvas.webCard.removeField")} onClick={() => setDraft((current) => ({ ...current, fields: current.fields.filter((_, i) => i !== index) }))}><Trash2 className="size-3.5" /></button>
                    </div>
                    {field.type === "select" ? <>
                        <Select aria-label={field.label} className="w-full" disabled={busy} value={field.value} options={Object.entries(field.options || {}).map(([label, value]) => ({ label, value }))} onChange={(value) => fieldPatch(index, { value })} />
                        <Input.TextArea aria-label={t("canvas.webCard.options")} placeholder={t("canvas.webCard.optionsHint")} disabled={busy} value={Object.entries(field.options || {}).map(([label, value]) => `${label}=${value}`).join("\n")} onChange={(event) => fieldPatch(index, { options: Object.fromEntries(event.target.value.split("\n").filter(Boolean).map((line) => { const separator = line.indexOf("="); return separator < 0 ? [line, line] : [line.slice(0, separator), line.slice(separator + 1)]; })) })} autoSize={{ minRows: 2, maxRows: 5 }} />
                    </> : <Input.TextArea aria-label={field.label} disabled={busy} value={field.value} onChange={(event) => fieldPatch(index, { value: event.target.value })} autoSize={{ minRows: field.type === "table" ? 4 : 2, maxRows: 8 }} className={field.type === "table" ? "font-mono text-xs" : ""} />}
                    {field.type === "table" ? <div className="text-xs" style={{ color: ctx.theme.node.muted }}>{t("canvas.webCard.tableHint")}</div> : null}
                </div>)}
                <button type="button" className={buttonClass} disabled={busy} onClick={() => setDraft((current) => { let suffix = current.fields.length + 1; while (current.fields.some((field) => field.key === `field${suffix}`)) suffix++; return { ...current, fields: [...current.fields, { key: `field${suffix}`, label: t("canvas.webCard.newField"), type: "text", value: "" }] }; })}><Plus className="size-3.5" />{t("canvas.webCard.addField")}</button>
            </>}
        </div>
        <div className="flex items-center justify-end gap-1">
            <button type="button" className={buttonClass} disabled={busy} onClick={() => { try { save(); message.success(t("canvas.webCard.saved")); } catch (error) { message.error(error instanceof Error ? error.message : t("canvas.webCard.previewError")); } }}><Save className="size-3.5" />{t("canvas.webCard.save")}</button>
            <button type="button" className={buttonClass} disabled={busy} onClick={generate}><ImagePlus className="size-3.5" />{t(busy ? "canvas.webCard.generating" : "canvas.webCard.generate")}</button>
        </div>
    </div>;
}

export const webCardNodeDefinition: CanvasNodeDefinition = {
    type: "web-card:card",
    get title() { return i18n.t("canvas.webCard.title"); },
    icon: <LayoutTemplate className="size-4" />,
    defaultSize: { width: 360, height: 360 },
    defaultMetadata: { webCard: initialData() },
    autoOpenPanel: true,
    Content: WebCardContent,
    Panel: WebCardPanel,
    toolbar: (ctx) => [{ id: "edit-web-card", title: i18n.t("canvas.webCard.edit"), label: i18n.t("canvas.webCard.edit"), icon: <Pencil className="size-4" />, onClick: ctx.openPanel }],
    onDoubleClick: (ctx) => { ctx.openPanel(); return true; },
};
