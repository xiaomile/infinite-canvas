import { definePlugin } from "@topboth/plugin-sdk";
import type { CanvasAgentOp, CanvasListData, CanvasListValue } from "@topboth/plugin-sdk";
import { nanoid } from "nanoid";
import * as XLSX from "xlsx";
import type { CellObject, WorkBook } from "xlsx";

const emptySheet = "工作表没有可导入的数据";
const missingFormulaCache = (count: number) => `${count} 个公式单元格没有缓存值，已按 null 处理`;

function parseExcelSheet(workbook: WorkBook, sheetName: string, fileName: string) {
    const sheet = workbook.Sheets[sheetName];
    if (!sheet?.["!ref"]) throw new Error(emptySheet);
    const range = XLSX.utils.decode_range(sheet["!ref"]);
    const valueOf = (cell?: CellObject): CanvasListValue => {
        if (!cell || cell.v == null || cell.t === "e" || cell.t === "z") return null;
        if (typeof cell.v === "string") return cell.v.trim() ? cell.v : null;
        if (cell.t === "d") return XLSX.utils.format_cell(cell);
        if (typeof cell.v === "number" && cell.z && XLSX.SSF.is_date(cell.z)) return XLSX.utils.format_cell(cell);
        return typeof cell.v === "number" || typeof cell.v === "boolean" ? cell.v : null;
    };
    let lastColumn = -1;
    for (const address of Object.keys(sheet)) {
        if (address.startsWith("!")) continue;
        const cell = sheet[address] as CellObject;
        if (valueOf(cell) !== null || cell.f) lastColumn = Math.max(lastColumn, XLSX.utils.decode_cell(address).c);
    }
    if (lastColumn < 0) throw new Error(emptySheet);
    const columns: string[] = [];
    for (let column = 0; column <= lastColumn; column++) {
        const label = XLSX.utils.encode_col(column);
        const value = valueOf(sheet[XLSX.utils.encode_cell({ r: 0, c: column })]);
        const name = value === null ? "" : String(value).trim();
        if (!name) throw new Error(`第 ${label} 列的首行字段不能为空`);
        if (columns.includes(name)) throw new Error(`第 ${label} 列字段重复：${name}`);
        columns.push(name);
    }
    let missingFormulaCacheCount = 0;
    const rows: CanvasListData["rows"] = [];
    for (let row = 1; row <= range.e.r; row++) {
        const entries = columns.map((column, index) => {
            const cell = sheet[XLSX.utils.encode_cell({ r: row, c: index })] as CellObject | undefined;
            if (cell?.f && cell.v == null) missingFormulaCacheCount++;
            return [column, valueOf(cell)] as const;
        });
        if (entries.every(([, value]) => value === null)) continue;
        rows.push({ id: nanoid(), rowNumber: row + 1, values: Object.fromEntries(entries) });
    }
    if (!rows.length) {
        const warning = missingFormulaCacheCount ? `${missingFormulaCache(missingFormulaCacheCount)} ` : "";
        throw new Error(`${warning}${emptySheet}`);
    }
    return { listData: { fileName, sheetName, columns, rows }, missingFormulaCacheCount };
}

export default definePlugin({
    id: "excel",
    name: "Excel 导入",
    version: "1.0.1",
    description: "将 Excel 工作表导入为画布列表节点",
    nodes: [],
    setup: (app) => app.registerFileImporter({
        id: "excel",
        extensions: [".xlsx", ".xls"],
        import: async (file, { position, signal, ui }): Promise<CanvasAgentOp[] | null> => {
            if (signal.aborted) return null;
            const buffer = await file.arrayBuffer();
            if (signal.aborted) return null;
            const workbook = XLSX.read(buffer, { type: "array", cellDates: false, cellNF: true });
            if (!workbook.SheetNames.length) throw new Error("工作簿中没有工作表");
            const sheetName = await ui.select({
                title: "选择工作表",
                options: workbook.SheetNames.map((name) => ({ value: name, label: name })),
            });
            if (signal.aborted || sheetName === null) return null;
            const { listData, missingFormulaCacheCount } = parseExcelSheet(workbook, sheetName, file.name);
            if (signal.aborted) return null;
            if (missingFormulaCacheCount) ui.warning(missingFormulaCache(missingFormulaCacheCount));
            const id = nanoid();
            return [
                { type: "add_node", id, nodeType: "list", title: file.name, position, metadata: { listData } },
                { type: "select_nodes", ids: [id] },
            ];
        },
    }),
});
