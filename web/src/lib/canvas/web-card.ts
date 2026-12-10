import DOMPurify from "dompurify";
import Mustache from "mustache";

export type WebCardField = {
    key: string;
    label: string;
    type?: "text" | "table" | "select";
    value: string;
    options?: Record<string, string>;
};

export type WebCardData = {
    templateId: string;
    html: string;
    width: number;
    height: number;
    fields: WebCardField[];
};

const templateStyles = `
    * { box-sizing: border-box; }
    body { padding: 48px; color: #27251f; background: #faf8f2; font-family: Arial, "Microsoft YaHei", sans-serif; }
    h1 { margin: 18px 0; font-size: 38px; line-height: 1.3; }
    p { margin: 0; line-height: 1.8; white-space: pre-wrap; }
    .eyebrow { font-size: 14px; letter-spacing: 3px; }
    .subtitle { color: #746e62; font-size: 16px; }
    table { width: 100%; margin-top: 32px; border-collapse: collapse; font-size: 16px; }
    th, td { padding: 16px 12px; border-bottom: 1px solid #ded9ce; text-align: left; }
    th { background: #eeeade; font-weight: 600; }
    .footer { margin-top: 28px; color: #746e62; font-size: 13px; }
`;

export const WEB_CARD_TEMPLATES: { id: string; nameKey: string; data: WebCardData }[] = [
    {
        id: "product",
        nameKey: "canvas.webCard.templates.product",
        data: {
            templateId: "product",
            width: 640,
            height: 720,
            html: `<html lang="zh-CN"><head><style>${templateStyles}
                .price { margin-top: 24px; color: #93643e; font-size: 32px; font-weight: 700; }
                td:first-child { width: 30%; color: #746e62; }
            </style></head><body>
                <p class="eyebrow">{{series}}</p><h1>{{title}}</h1><p class="subtitle">{{description}}</p>
                <p class="price">{{price}}</p>
                <table><tbody>{{#parameters}}<tr><td>{{name}}</td><td>{{value}}</td></tr>{{/parameters}}</tbody></table>
                <p class="footer">{{note}}</p>
            </body></html>`,
            fields: [
                { key: "series", label: "产品系列", value: "日常好物 · 产品档案" },
                { key: "title", label: "产品名称", value: "轻盈帆布托特包" },
                { key: "description", label: "产品介绍", value: "装下日常所需，让出行更轻松。" },
                { key: "price", label: "价格", value: "¥ 129" },
                {
                    key: "parameters",
                    label: "产品参数（name / value）",
                    type: "table",
                    value: JSON.stringify([
                        { name: "材质", value: "高密度纯棉帆布" },
                        { name: "尺寸", value: "宽 36 × 高 32 × 厚 12 厘米" },
                        { name: "颜色", value: "原色米白" },
                        { name: "重量", value: "约 280 克" },
                    ], null, 2),
                },
                { key: "note", label: "底部说明", value: "手工测量存在少量误差，请以实物为准。" },
            ],
        },
    },
    {
        id: "size",
        nameKey: "canvas.webCard.templates.size",
        data: {
            templateId: "size",
            width: 760,
            height: 560,
            html: `<html lang="zh-CN"><head><style>${templateStyles}
                th, td { text-align: center; }
            </style></head><body>
                <p class="eyebrow">{{collection}}</p><h1>{{title}}</h1><p class="subtitle">{{unit}}</p>
                <table><thead><tr><th>尺码</th><th>衣长</th><th>胸围</th><th>肩宽</th></tr></thead>
                <tbody>{{#sizes}}<tr><td>{{size}}</td><td>{{length}}</td><td>{{chest}}</td><td>{{shoulder}}</td></tr>{{/sizes}}</tbody></table>
                <p class="footer">{{note}}</p>
            </body></html>`,
            fields: [
                { key: "collection", label: "系列名称", value: "舒适日常 · 穿搭指南" },
                { key: "title", label: "标题", value: "基础款衬衫尺码表" },
                { key: "unit", label: "单位说明", value: "单位：厘米 / 平铺测量" },
                {
                    key: "sizes",
                    label: "尺码数据（size / length / chest / shoulder）",
                    type: "table",
                    value: JSON.stringify([
                        { size: "S", length: "66", chest: "100", shoulder: "42" },
                        { size: "M", length: "68", chest: "104", shoulder: "44" },
                        { size: "L", length: "70", chest: "108", shoulder: "46" },
                        { size: "XL", length: "72", chest: "112", shoulder: "48" },
                    ], null, 2),
                },
                { key: "note", label: "底部说明", value: "因测量方式不同，尺寸可能存在 1–3 厘米误差。" },
            ],
        },
    },
    {
        id: "notice",
        nameKey: "canvas.webCard.templates.notice",
        data: {
            templateId: "notice",
            width: 640,
            height: 640,
            html: `<html lang="zh-CN"><head><style>${templateStyles}
                body { padding: 56px; border-top: 12px solid #93643e; }
                h1 { margin: 32px 0; font-size: 44px; }
                .content { margin-top: 30px; font-size: 20px; line-height: 2; }
                .signature { margin-top: 40px; text-align: right; font-size: 16px; }
            </style></head><body>
                <p class="eyebrow">{{category}}</p><h1>{{title}}</h1><p class="subtitle">{{subtitle}}</p>
                <p class="content">{{content}}</p><p class="signature">{{signature}}</p>
                <p class="footer">{{note}}</p>
            </body></html>`,
            fields: [
                {
                    key: "category",
                    label: "公告类型",
                    type: "select",
                    value: "温馨提示",
                    options: { "温馨提示": "温馨提示", "店铺公告": "店铺公告", "活动通知": "活动通知" },
                },
                { key: "title", label: "标题", value: "把好心情带回家" },
                { key: "subtitle", label: "副标题", value: "感谢每一份陪伴与支持" },
                { key: "content", label: "正文", value: "本店所有商品均经过认真挑选。\n如有任何问题，欢迎随时联系我们。\n愿每一次相遇，都为日常增添一点美好。" },
                { key: "signature", label: "落款", value: "生活好物小店" },
                { key: "note", label: "底部说明", value: "用心服务，安心选购。" },
            ],
        },
    },
];

export function renderWebCard(data: WebCardData): string {
    if (!Number.isInteger(data.width) || !Number.isInteger(data.height) || data.width <= 0 || data.height <= 0) {
        throw new Error("卡片宽高必须是正整数像素");
    }
    const values = Object.create(null) as Record<string, unknown>;
    for (const field of data.fields) {
        if (field.type !== "table") {
            values[field.key] = field.value;
            continue;
        }
        let rows: unknown;
        try {
            rows = JSON.parse(field.value);
        } catch {
            throw new Error(`「${field.label}」不是有效的 JSON`);
        }
        if (!Array.isArray(rows) || rows.some((row) => !row || typeof row !== "object" || Array.isArray(row))) {
            throw new Error(`「${field.label}」必须是 JSON 对象数组`);
        }
        values[field.key] = rows;
    }
    const sanitized = DOMPurify.sanitize(Mustache.render(data.html, values), {
        WHOLE_DOCUMENT: true,
        USE_PROFILES: { html: true },
        ADD_TAGS: ["style"],
        FORBID_TAGS: ["script", "iframe", "object", "embed", "form", "base", "link", "meta", "input", "button", "select", "textarea", "option", "audio", "video", "source", "track"],
        FORBID_ATTR: ["srcdoc", "action", "formaction", "form", "method", "formmethod", "enctype", "formenctype", "target", "formtarget", "novalidate", "formnovalidate", "autofocus", "ping"],
    });
    const doc = new DOMParser().parseFromString(sanitized, "text/html");
    const csp = doc.createElement("meta");
    csp.httpEquiv = "Content-Security-Policy";
    csp.content = "default-src 'none'; script-src 'none'; connect-src 'none'; object-src 'none'; frame-src 'none'; child-src 'none'; worker-src 'none'; base-uri 'none'; form-action 'none'; img-src https: http: data: blob:; style-src 'unsafe-inline'; font-src https: http: data: blob:";
    doc.head.prepend(csp);
    const style = doc.createElement("style");
    style.textContent = `html { width: ${data.width}px !important; height: ${data.height}px !important; margin: 0 !important; overflow: hidden !important; } body { box-sizing: border-box !important; width: ${data.width}px !important; height: ${data.height}px !important; margin: 0 !important; overflow: hidden !important; }`;
    doc.head.append(style);
    for (const image of doc.querySelectorAll("img")) {
        image.setAttribute("crossorigin", "anonymous");
        image.setAttribute("loading", "eager");
    }
    for (const anchor of doc.querySelectorAll("a, area")) anchor.removeAttribute("href");
    return `<!DOCTYPE html>\n${doc.documentElement.outerHTML}`;
}

export async function captureWebCard(data: WebCardData): Promise<Blob> {
    const html = renderWebCard(data);
    const { default: html2canvas } = await import("html2canvas");
    const frame = document.createElement("iframe");
    frame.setAttribute("sandbox", "allow-same-origin");
    frame.setAttribute("aria-hidden", "true");
    frame.style.cssText = `position:fixed;left:-${data.width + 1}px;top:0;width:${data.width}px;height:${data.height}px;border:0;pointer-events:none;`;
    try {
        await new Promise<void>((resolve, reject) => {
            frame.onload = () => resolve();
            frame.onerror = () => reject(new Error("卡片文档加载失败"));
            frame.srcdoc = html;
            document.body.append(frame);
        });
        const doc = frame.contentDocument;
        if (!doc) throw new Error("无法读取卡片文档");
        await doc.fonts.ready;
        await Promise.all(Array.from(doc.images, async (image) => {
            try {
                await image.decode();
                if (!image.naturalWidth || !image.naturalHeight) throw new Error("图片为空");
            } catch {
                throw new Error(`卡片图片加载失败：${image.currentSrc || image.src}`);
            }
        }));
        frame.contentWindow?.scrollTo(0, 0);
        const canvas = await html2canvas(doc.body, {
            width: data.width,
            height: data.height,
            windowWidth: data.width,
            windowHeight: data.height,
            x: 0,
            y: 0,
            scrollX: 0,
            scrollY: 0,
            scale: 1,
            backgroundColor: null,
            useCORS: true,
            imageTimeout: 0,
        });
        return await new Promise<Blob>((resolve, reject) => {
            canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error("卡片 PNG 导出失败")), "image/png");
        });
    } finally {
        frame.onload = null;
        frame.onerror = null;
        frame.remove();
    }
}
