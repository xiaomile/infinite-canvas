import type { CanvasFileImporter } from "@/types/canvas-plugin";

type ImporterEntry = { importer: CanvasFileImporter; signal: AbortSignal; dispose: () => void };

const importers = new Map<string, ImporterEntry>();
const listeners = new Set<() => void>();
let accept = "";

function notify() {
    accept = [...new Set([...importers.values()].flatMap(({ importer }) => importer.extensions))].sort().join(",");
    listeners.forEach((listener) => listener());
}

export function registerFileImporter(importer: CanvasFileImporter): () => void {
    importers.get(importer.id)?.dispose();
    const controller = new AbortController();
    const normalized = {
        ...importer,
        extensions: [...new Set(importer.extensions.map((extension) => `.${extension.trim().replace(/^\.+/, "").toLowerCase()}`))],
    };
    let disposed = false;
    const entry: ImporterEntry = {
        importer: normalized,
        signal: controller.signal,
        dispose: () => {
            if (disposed) return;
            disposed = true;
            if (importers.get(importer.id) === entry) importers.delete(importer.id);
            controller.abort();
            notify();
        },
    };
    importers.set(importer.id, entry);
    notify();
    return entry.dispose;
}

export function findFileImporter(file: Pick<File, "name">): { importer: CanvasFileImporter; signal: AbortSignal } | undefined {
    const name = file.name.toLowerCase();
    for (const { importer, signal } of importers.values()) {
        if (importer.extensions.some((extension) => name.endsWith(extension))) return { importer, signal };
    }
}

export function subscribeFileImporters(listener: () => void): () => void {
    listeners.add(listener);
    return () => { listeners.delete(listener); };
}

export function getFileImporterAccept(): string {
    return accept;
}
