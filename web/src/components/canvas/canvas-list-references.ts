import i18n from "@/i18n";
import type { CanvasListData, CanvasNodeData } from "@/types/canvas";

export type ListRowContext = {
    listNodeId: string;
    rowId: string;
    values: Record<string, string | number | boolean | null>;
};

export type { CanvasListData } from "@/types/canvas";

export const CONFIG_REFERENCE_PATTERN = /@\[(?:node:([^\]]+)|field:([^:\]]+):([^\]]*))\]/g;

export function readCanvasListData(node: CanvasNodeData): CanvasListData | undefined {
    return node.metadata?.listData;
}

export function listFieldToken(listNodeId: string, field: string) {
    return `@[field:${listNodeId}:${encodeURIComponent(field)}]`;
}

export function resolveListField(listNodeId: string, field: string, columns: string[], rowContext?: ListRowContext) {
    if (!rowContext) throw new Error(i18n.t("canvas.composer.listContextRequired", { defaultValue: "字段引用需要列表行上下文" }));
    if (rowContext.listNodeId !== listNodeId) throw new Error(i18n.t("canvas.composer.listContextMismatch", { defaultValue: "字段引用与当前行所属列表不一致" }));
    if (!columns.includes(field) || !Object.prototype.hasOwnProperty.call(rowContext.values, field)) {
        throw new Error(i18n.t("canvas.composer.listFieldMissing", { field, defaultValue: "列表字段不存在：{{field}}" }));
    }
    return rowContext.values[field] == null ? "" : String(rowContext.values[field]);
}
