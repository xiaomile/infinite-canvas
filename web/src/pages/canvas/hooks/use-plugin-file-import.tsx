import { App, Select } from "antd";
import { useCallback, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";

import { findFileImporter, getFileImporterAccept, subscribeFileImporters } from "@/lib/canvas/plugin-file-importers";
import type { CanvasAgentOp } from "@/lib/canvas/canvas-agent-ops";
import type { Position } from "@/types/canvas";
import type { CanvasFileImportContext } from "@/types/canvas-plugin";

export function usePluginFileImport(projectId: string | undefined, applyOps: (ops: CanvasAgentOp[]) => unknown) {
    const { message, modal } = App.useApp();
    const { t } = useTranslation();
    const accept = useSyncExternalStore(subscribeFileImporters, getFileImporterAccept, getFileImporterAccept);
    const sessions = useRef(new Set<AbortController>());
    const currentProject = useRef(projectId);
    currentProject.current = projectId;

    useLayoutEffect(() => () => {
        sessions.current.forEach((controller) => controller.abort());
        sessions.current.clear();
    }, [projectId]);

    const importFile = useCallback(async (file: File, position: Position) => {
        const entry = findFileImporter(file);
        if (!entry) return false;
        if (!projectId || entry.signal.aborted) return true;
        const controller = new AbortController();
        const { signal } = controller;
        const abort = () => controller.abort();
        const isActive = () => !signal.aborted && !entry.signal.aborted && currentProject.current === projectId;
        entry.signal.addEventListener("abort", abort, { once: true });
        sessions.current.add(controller);

        const ui: CanvasFileImportContext["ui"] = {
            select: ({ title, options }) => new Promise<string | null>((resolve) => {
                if (!isActive() || !options.length) { resolve(null); return; }
                let value = options[0].value;
                let settled = false;
                const finish = (result: string | null) => {
                    if (settled) return;
                    settled = true;
                    signal.removeEventListener("abort", onAbort);
                    dialog.destroy();
                    resolve(result);
                };
                const onAbort = () => finish(null);
                const dialog = modal.confirm({
                    title,
                    icon: null,
                    okText: t("canvas.fileImport.confirm"),
                    cancelText: t("common.cancel"),
                    content: <Select className="w-full" defaultValue={value} options={options} onChange={(next: string) => { value = next; }} />,
                    onOk: () => finish(isActive() ? value : null),
                    onCancel: () => finish(null),
                    afterClose: () => finish(null),
                });
                signal.addEventListener("abort", onAbort, { once: true });
            }),
            warning: (text) => { if (isActive()) message.warning(text); },
        };

        try {
            const ops = await entry.importer.import(file, { position, signal, ui });
            if (isActive() && ops?.length) await applyOps(ops);
        } catch (error) {
            if (isActive()) message.error(error instanceof Error ? error.message : t("canvas.fileImport.failed"));
        } finally {
            controller.abort();
            entry.signal.removeEventListener("abort", abort);
            sessions.current.delete(controller);
        }
        return true;
    }, [applyOps, message, modal, projectId, t]);

    return { accept, importFile };
}
