import { useEffect, useMemo, useState } from "react";
import { Button, Modal, Segmented, Slider } from "antd";
import { FileArchive } from "lucide-react";
import { useTranslation } from "react-i18next";

import { compressDataUrl, type ImageCompressFormat, type ImageCompressParams } from "@/lib/canvas/canvas-image-data";
import { formatBytes, getDataUrlByteSize, readImageMeta } from "@/lib/image-utils";

export type CanvasImageCompressParams = ImageCompressParams;

const formats: ImageCompressFormat[] = ["jpeg", "webp"];

const longEdgeOptions = [
    { value: 0 },
    { label: "2048", value: 2048 },
    { label: "1024", value: 1024 },
];

const defaultParams: CanvasImageCompressParams = {
    quality: 0.8,
    format: "jpeg",
    maxLongEdge: 0,
};

export function CanvasNodeCompressDialog({ dataUrl, open, onClose, onConfirm }: { dataUrl: string; open: boolean; onClose: () => void; onConfirm: (params: CanvasImageCompressParams) => void }) {
    const { t } = useTranslation();
    const [params, setParams] = useState<CanvasImageCompressParams>(defaultParams);
    const [image, setImage] = useState<{ width: number; height: number } | null>(null);
    const [preview, setPreview] = useState<{ width: number; height: number; bytes: number } | null>(null);
    const sourceBytes = useMemo(() => getDataUrlByteSize(dataUrl), [dataUrl]);

    useEffect(() => {
        if (!open) return;
        setParams(defaultParams);
        setImage(null);
        setPreview(null);
    }, [dataUrl, open]);

    useEffect(() => {
        if (!open) return;
        void readImageMeta(dataUrl).then(setImage);
    }, [dataUrl, open]);

    // 防抖预览压缩后的体积
    useEffect(() => {
        if (!open || !image) return;
        const timer = setTimeout(() => {
            void compressDataUrl(dataUrl, params).then((output) => {
                void readImageMeta(output).then((meta) => setPreview({ width: meta.width, height: meta.height, bytes: getDataUrlByteSize(output) }));
            });
        }, 300);
        return () => clearTimeout(timer);
    }, [dataUrl, image, open, params]);

    return (
        <Modal title={null} open={open && Boolean(dataUrl)} onCancel={onClose} footer={null} width={820} centered destroyOnHidden>
            <div className="space-y-5">
                <div>
                    <h2 className="text-xl font-semibold">{t("canvas.editors.compressTitle")}</h2>
                </div>
                <div className="grid gap-6 md:grid-cols-[minmax(260px,1fr)_360px]">
                    <div className="rounded-xl border p-4">
                        <div className="grid min-h-[280px] place-items-center rounded-lg bg-black/5">
                            <img src={dataUrl} alt="" className="max-h-[320px] max-w-full rounded-lg object-contain shadow-xl" draggable={false} />
                        </div>
                        <div className="mt-3 flex items-center justify-between text-sm">
                            <span className="opacity-60">{t("canvas.editors.source")}</span>
                            <span className="font-semibold">
                                {image ? `${image.width} x ${image.height} px` : t("canvas.editors.loading")}
                                {sourceBytes ? ` · ${formatBytes(sourceBytes)}` : ""}
                            </span>
                        </div>
                    </div>
                    <div className="space-y-6 py-2">
                        <div className="space-y-2">
                            <div className="flex items-center justify-between font-medium opacity-75">
                                <span>{t("canvas.editors.compressQuality")}</span>
                                <span className="opacity-60">{Math.round(params.quality * 100)}%</span>
                            </div>
                            <Slider min={10} max={100} step={5} value={Math.round(params.quality * 100)} onChange={(value) => setParams((current) => ({ ...current, quality: value / 100 }))} />
                        </div>
                        <div className="space-y-2">
                            <div className="font-medium opacity-75">{t("canvas.editors.compressFormat")}</div>
                            <Segmented
                                block
                                value={params.format}
                                options={formats.map((format) => ({
                                    value: format,
                                    label: (
                                        <span className="flex min-h-12 flex-col justify-center text-left leading-5">
                                            <span className="font-medium uppercase">{format}</span>
                                            <span className="text-xs opacity-55">{t(`canvas.editors.compressFormat_${format}`)}</span>
                                        </span>
                                    ),
                                }))}
                                onChange={(value) => setParams((current) => ({ ...current, format: value as ImageCompressFormat }))}
                            />
                        </div>
                        <div className="space-y-2">
                            <div className="font-medium opacity-75">{t("canvas.editors.compressLongEdge")}</div>
                            <Segmented
                                block
                                value={params.maxLongEdge}
                                options={longEdgeOptions.map((option) => ({
                                    label: option.value ? `${option.label} · ${option.value}px` : t("canvas.editors.compressOriginal"),
                                    value: option.value,
                                }))}
                                onChange={(value) => setParams((current) => ({ ...current, maxLongEdge: Number(value) }))}
                            />
                        </div>
                        <div className="rounded-xl border px-4 py-3 text-sm">
                            <div className="flex items-center justify-between">
                                <span className="opacity-60">{t("canvas.editors.outputSize")}</span>
                                <span className="font-semibold">
                                    {preview
                                        ? `${preview.width} x ${preview.height} px · ${formatBytes(preview.bytes)}`
                                        : t("canvas.editors.unknown")}
                                </span>
                            </div>
                            {preview && sourceBytes ? (
                                <div className="mt-1 text-right text-xs opacity-55">{t("canvas.editors.compressSaved", { size: formatBytes(sourceBytes - preview.bytes) })}</div>
                            ) : null}
                        </div>
                    </div>
                </div>
                <div className="flex justify-end">
                    <Button type="primary" size="large" icon={<FileArchive className="size-4" />} onClick={() => onConfirm(params)}>
                        {t("canvas.editors.compress")}
                    </Button>
                </div>
            </div>
        </Modal>
    );
}
