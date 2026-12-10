import { App, Table } from "antd";
import { saveAs } from "file-saver";
import { Copy, Download, Play, Square, Table2, X } from "lucide-react";
import { useTranslation } from "react-i18next";

import { useCopyText } from "@/hooks/use-copy-text";
import { listDataToJson } from "@/lib/canvas/list-data";
import type { CanvasNodeContext } from "@/types/canvas-plugin";

export const LIST_START_EVENT = "list:start";
export const LIST_STOP_EVENT = "list:stop";

export function ListNodeContent({ ctx }: { ctx: CanvasNodeContext }) {
    const { t } = useTranslation();
    const data = ctx.node.metadata?.listData;
    return (
        <div className="pointer-events-none flex h-full flex-col gap-3 overflow-hidden p-4" style={{ color: ctx.theme.node.text }}>
            <div className="flex items-center gap-2 text-sm"><Table2 className="size-4 shrink-0" /><span className="truncate">{data?.sheetName || t("canvas.nodeTypes.list")}</span></div>
            {data ? <>
                <div className="truncate text-xs" style={{ color: ctx.theme.node.muted }}>{t("canvas.list.summary", { rows: data.rows.length, columns: data.columns.length })} · {data.fileName}</div>
                <div className="min-h-0 overflow-hidden text-xs">
                    <table className="w-full table-fixed border-collapse text-left">
                        <thead><tr>{data.columns.slice(0, 3).map((column) => <th key={column} className="truncate border-b px-1 py-2 font-medium" style={{ borderColor: ctx.theme.node.stroke }}>{column}</th>)}</tr></thead>
                        <tbody>{data.rows.slice(0, 3).map((row) => <tr key={row.id}>{data.columns.slice(0, 3).map((column) => <td key={column} className="truncate px-1 py-2" style={{ color: ctx.theme.node.muted }}>{row.values[column] === null ? "—" : String(row.values[column])}</td>)}</tr>)}</tbody>
                    </table>
                </div>
            </> : <span className="text-xs" style={{ color: ctx.theme.node.muted }}>{t("canvas.list.empty")}</span>}
        </div>
    );
}

export function ListNodePanel({ ctx, onClose }: { ctx: CanvasNodeContext; onClose: () => void }) {
    const { t } = useTranslation();
    const copyText = useCopyText();
    const { message } = App.useApp();
    const data = ctx.node.metadata?.listData;
    const batch = ctx.node.metadata?.listBatch;
    const running = batch?.status === "running" || batch?.status === "stopping";
    const buttonClass = "inline-flex items-center gap-1.5 rounded px-2 py-1.5 text-xs hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-40";
    return (
        <div className="w-[640px] max-w-[85vw] space-y-3 rounded-xl border p-4" style={{ background: ctx.theme.node.panel, borderColor: ctx.theme.node.stroke, color: ctx.theme.node.text }} onMouseDown={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()} onWheel={(event) => event.stopPropagation()}>
            <div className="flex items-center justify-between gap-2">
                <span className="min-w-0 truncate text-sm font-medium">{data?.sheetName || t("canvas.nodeTypes.list")}</span>
                <button type="button" onClick={onClose} className={buttonClass} aria-label={t("canvas.list.close")}><X className="size-4" /></button>
            </div>
            {data ? <>
                <div className="truncate text-xs" style={{ color: ctx.theme.node.muted }}>{data.fileName} · {t("canvas.list.summary", { rows: data.rows.length, columns: data.columns.length })}</div>
                <div className="flex flex-wrap gap-1">
                    <button type="button" className={buttonClass} onClick={() => copyText(listDataToJson(data))}><Copy className="size-3.5" />{t("canvas.list.copyJson")}</button>
                    <button type="button" className={buttonClass} onClick={() => { saveAs(new Blob([listDataToJson(data)], { type: "application/json;charset=utf-8" }), `${data.fileName.replace(/\.[^.]+$/, "")}-${data.sheetName}.json`); message.success(t("canvas.list.downloaded")); }}><Download className="size-3.5" />{t("canvas.list.downloadJson")}</button>
                    {running ? <button type="button" className={buttonClass} disabled={batch?.status === "stopping"} onClick={() => ctx.emit(LIST_STOP_EVENT, { nodeId: ctx.node.id })}><Square className="size-3.5" />{t("canvas.list.stop")}</button> : <button type="button" className={buttonClass} disabled={!data.rows.length} onClick={() => ctx.emit(LIST_START_EVENT, { nodeId: ctx.node.id })}><Play className="size-3.5" />{t("canvas.list.start")}</button>}
                </div>
                {batch ? <div className="text-xs" style={{ color: ctx.theme.node.muted }}>{t(`canvas.list.batchStatus.${batch.status}`)} · {t("canvas.list.progress", { completed: batch.rows.filter((row) => row.status === "success" || row.status === "error").length, total: batch.rows.length })}</div> : null}
                <Table size="small" rowKey="id" dataSource={data.rows} scroll={{ x: "max-content", y: 320 }} columns={[
                    { title: t("canvas.list.rowNumber"), dataIndex: "rowNumber", key: "rowNumber", width: 80 },
                    ...data.columns.map((column) => ({ title: column, key: column, render: (_: unknown, row: typeof data.rows[number]) => row.values[column] === null ? "—" : String(row.values[column]) })),
                    ...(batch ? [{ title: t("canvas.list.rowStatus"), key: "status", render: (_: unknown, row: typeof data.rows[number]) => { const state = batch.rows.find((item) => item.rowId === row.id); return state ? <span title={state.errorDetails}>{t(`canvas.list.rowStatuses.${state.status}`)}</span> : "—"; } }] : []),
                ]} />
            </> : <div className="text-xs" style={{ color: ctx.theme.node.muted }}>{t("canvas.list.empty")}</div>}
        </div>
    );
}
