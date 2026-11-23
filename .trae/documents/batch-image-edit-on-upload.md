# 批量上传图片合并堆叠节点 + 同一提示词批量图生图

## Context

用户期望：一次性上传/拖拽/粘贴多张图片时，不是每张图一个节点，而是像多图生成结果那样合并为**一个堆叠节点**（点击可展开切换每张图）；并且可以输入同一提示词，对每张图批量图生图，结果同样输出为一个堆叠节点（原图节点保留）。

现状：
- 图片节点已支持多图堆叠展示（`metadata.images` + `primaryImageId`，见 canvas-node.tsx L765-824），但只有生成流程使用，上传路径从未使用（上传都是逐文件 `createImageFileNode` 建独立节点）。
- 粘贴（`pasteSystemClipboard`，project.tsx L1563-1580）只取剪贴板第一张图片，多张时其余被丢弃——用户实测多张粘贴只出一张就是这个原因。
- 单图 edit 模板：`generateAngleNode`（project.tsx L2088-2140）；多图并发 + 逐张写回/失败标记模板：生成流程 L2409-2535。

用户已确认：
- 交互：批量上传时弹窗输入提示词（可留空/取消 = 仅导入）。
- 呈现：多张图片导入一律合并为一个堆叠节点；批量处理结果也是堆叠节点。
- 边界值：≥2 张纯图片触发；全并发不设上限；单张失败仅标记该图。

## 改动方案（集中在 web/src/pages/canvas/project.tsx）

1. 修复粘贴只取一张
   - `pasteSystemClipboard`：遍历剪贴板中所有图片项收集为 File 列表，走统一的多图导入逻辑（单张行为不变）。

2. 多图导入合并堆叠节点
   - 新增辅助函数 `createStackedImageNodes(files: File[], position)`：并发 `uploadImage` 每个文件 → 构建 `CanvasNodeImage[]`（对齐生成流程 L2481 的 item 结构）→ 创建单个图片节点（`metadata.images` = 全部 items、`primaryImageId` = 首张、`content/storageKey/naturalWidth/...` 取首张、`fitNodeSize` 定尺寸）。
   - `handleImageInputChange`（无替换目标分支 L2263-2276）、`handleDrop`（L2294-2304）、`pasteSystemClipboard`：图片文件 ≥2 时改走上述堆叠导入；单张、混合视频/音频、替换已有节点保持原逻辑。
   - 替换目标节点场景（往已有节点上传多张）暂不改变，仍走原逻辑。

3. 批量提示词弹窗
   - 新增状态 + antd Modal（TextArea），文案加到 `web/src/i18n/locales/zh-CN.ts`、`en-US.ts` 的 `canvas.projectPage`（标题、占位、确认/取消）。
   - 检测到 ≥2 张纯图片时先弹窗：确认且有提示词 → 先创建堆叠节点，再启动批量处理；留空或取消 → 仅导入堆叠节点。

4. 新增 `batchEditImages(sourceNode, items, prompt)`（组合 L2088-2140 单图 edit 模板 + L2409-2535 多图写回模式）
   - `config = buildGenerationConfig(effectiveConfig, sourceNode, "image") + count:"1"`；AI 配置未就绪 `openConfigDialog(true)` 终止。
   - 创建结果堆叠节点（位于原图节点右侧 96px）：`metadata.images` = 每张对应 `{id, status: LOADING}`，`generationMetadata = buildImageGenerationMetadata("edit", config, items.length, references)`，连线 sourceNode → resultNode。
   - `Promise.all` 并发：每张以其对应原图为 references 调 `requestEdit` → `uploadImage` → 写回对应 item（含首张完成时 `fitNodeSize` 调整节点尺寸，对齐 L2482-2505）。
   - 失败处理对齐 L2509-2535：单张失败该 item 标 `NODE_STATUS_ERROR` + `errorDetails`；全部结束按 `hasSuccess/hasFailure` 设置节点状态并 `message.error`（部分失败/全部失败文案复用现有 i18n key）；`isGenerationCanceled` 静默。
   - `startGenerationRequest` / `finishGenerationRequest` 接入现有取消机制。

## 边界值说明（用户已确认）

- 触发条件：文件选择/拖拽/粘贴一次进入 ≥2 张纯图片；单张、混合视频/音频、替换已有节点均走原逻辑。
- 并发：与现有多图生成一致，全部同时并发，不设上限，请求数等于图片张数。
- 失败处理：单张失败只在该图上标记错误，其余继续；可用现有停止生成入口取消。

## 文档

- `CHANGELOG.md` 的 `Unreleased` 追加 `[新增]`（批量上传堆叠 + 批量图生图）和 `[修复]`（粘贴多张只出一张）各一条。
- `docs/content/docs/progress/pending-test.mdx` 记录本变更；检查 `todo.mdx`。

## 验证

- 本地启动 web（`npm run dev`）：
  1. 粘贴/拖拽/文件框选多张图片 → 画布出现一个堆叠节点，点击可展开切换每张图；弹窗留空或取消则仅导入。
  2. 弹窗输入提示词确认 → 原图节点旁出现结果堆叠节点并连线，逐张完成。
  3. 配置无效模型使单张失败 → 结果节点中仅该图标记错误，其余正常，整体提示部分失败。
