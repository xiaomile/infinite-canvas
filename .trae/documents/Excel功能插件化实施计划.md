# Excel 功能插件化实施计划

## Context

当前 Excel 解析与导入逻辑放在画布宿主中，但 Excel 文件格式处理、工作表选择属于可独立扩展的能力。按已确认方向，将 Excel 导入实现为官方功能插件；通用列表节点、JSON 列表数据结构、字段引用以及图片/文本/视频/音频逐行生成仍由宿主负责。插件禁用后，既有列表和生成结果保持可用。

## 实施方案

1. **扩展插件契约与生命周期**
   - 在 `plugins/canvas/sdk/src/types.ts` 和 `web/src/types/canvas-plugin.ts` 定义一致的列表数据和文件导入器 API。插件 setup 可注册带 ID、扩展名、文件导入回调的导入器，注册返回 dispose。
   - 导入回调接收 File、画布位置、AbortSignal 和宿主 UI 选择能力，返回待应用的画布操作或取消结果。工作表选择使用宿主的通用 Select 弹窗，插件不直接依赖宿主 Ant Design 实例。
   - 修改 `web/src/lib/canvas/plugin-loader.ts` 与运行时注册表，支持没有自定义节点、仅注册导入器的功能插件；禁用/卸载时注销导入器、取消活动导入并销毁打开的弹窗。清理应幂等，任何异步阶段完成后都检查取消状态，避免禁用后迟到写入。

2. **统一宿主文件导入入口**
   - 在 `web/src/pages/canvas/project.tsx` 将文件上传与画布拖放统一交给已注册导入器分发；导入器按扩展名匹配，使用当前画布位置。媒体替换入口继续只接受图片、音频、视频。
   - 导入结果由宿主统一应用操作并进入现有画布历史/撤销流程；取消、错误、切换项目和页面卸载不得留下空节点或错误位置的节点。

3. **迁移 Excel 专属能力到插件**
   - 将 `web/src/lib/canvas/excel.ts` 中的文件识别、工作簿读取和工作表解析移动到 `plugins/canvas/excel/`，SheetJS 依赖随插件构建，不再作为 web 运行时依赖。
   - 插件处理 `.xlsx`、`.xls`，调用宿主工作表选择 UI；确认后解析并返回 `add_node` 操作，创建宿主内置的 `list` 节点并填入 `metadata.listData`。继续遵守首行表头、空/重复表头校验、跳过空行、保留 0/false、日期文本、公式只读缓存的现有规则。
   - JSON 数组序列化等与 Excel 格式无关的逻辑留在宿主通用列表工具。内置 List 节点继续提供数据预览、复制/下载、批次执行、停止和逐行进度，不被插件禁用影响。

4. **插件包与变更记录**
   - 参照 `plugins/canvas/template/` 建立 Excel 插件包、构建入口和必要的依赖/类型配置；接入 `plugins/canvas/registry/build.mjs` 官方插件登记及生成清单。
   - 同步更新现有中英文界面、`CHANGELOG.md`、pending-test 文档；检查 todo 文档是否仍有相关事项。避免改动无关锁文件或用户现有工作区变更。

## 关键文件

- 宿主：`web/src/types/canvas-plugin.ts`、`web/src/lib/canvas/plugin-loader.ts`、`web/src/lib/canvas/plugin-runtime.ts`、`web/src/pages/canvas/project.tsx`、`web/src/lib/canvas/excel.ts`、`web/src/components/canvas/nodes/list-node.tsx`
- SDK：`plugins/canvas/sdk/src/types.ts`
- 新插件：`plugins/canvas/excel/`（参照 `plugins/canvas/template/`）
- 官方登记：`plugins/canvas/registry/build.mjs`
- 文案与记录：`web/src/i18n/locales/zh-CN.ts`、`web/src/i18n/locales/en-US.ts`、`CHANGELOG.md`、`docs/content/docs/progress/pending-test*.mdx`

## 验收

按项目约定不主动运行构建、语法检查或测试。完成后静态核对插件启停及清理、上传/拖放分发、取消与切项目、Excel 多工作表选择和现有解析规则；手动验收既有列表数据、JSON 复制/下载、字段引用及四类逐行生成在插件禁用后仍可用。
