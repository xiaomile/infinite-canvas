import type { CanvasListData } from "@/types/canvas";

export function listDataToJson(listData: CanvasListData): string {
    return JSON.stringify(listData.rows.map((row) => row.values), null, 2);
}
