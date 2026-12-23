# 画布数据持久化到本地 image_server 存储

## Context

画布数据目前全部存在浏览器 IndexedDB（localforage，按源隔离），换端口/换浏览器/清缓存即"看不到"数据。用户选择在自己已有的 Flask 服务 `I:\AI\STSAT\image_server.py`（127.0.0.1:8000，已接 PostgreSQL/七牛云）上增加画布存储接口，前端把画布数据同步过去，实现真正落盘。

前端已有一套完整的 WebDAV 同步架构（[app-sync.ts](file:///i:/topboth-canvas/web/src/services/app-sync.ts)）：按域（canvas/assets/image-workbench/video-workbench）生成 manifest + files，媒体并发上传/下载、按 updatedAt 合并。本方案把远端从 WebDAV 换成本地 HTTP 文件接口，**复用全部合并与媒体同步逻辑**。

存储介质选磁盘目录而非 PostgreSQL：manifest 与媒体本身就是文件形态，二进制媒体入 bytea 无收益且增加表结构维护成本；服务只监听 127.0.0.1，安全性与现状一致。

## 服务端：I:\AI\STSAT\image_server.py（工作区外文件，编辑需绕过沙箱）

在文件末尾 `if __name__ == '__main__':` 之前追加一段，风格与现有代码一致：

1. `CANVAS_DATA_DIR = os.path.join(os.path.dirname(__file__), 'canvas_data')`，启动时确保目录存在。
2. 路径安全函数：拼出的绝对路径必须位于 CANVAS_DATA_DIR 内，拒绝 `..` 等（参考 `secure_filename` 已导入，但需保留目录结构，用手动校验 `os.path.realpath` 前缀判断）。
3. 两个接口（路径语义与 WebDAV 的 `domain/files/xxx` 对齐）：
   - `GET /canvas/sync/files/<path:filepath>`：文件存在则返回文件内容（带 mimeType），不存在返回 404 JSON。
   - `PUT /canvas/sync/files/<path:filepath>`：请求体原样写入磁盘（自动建子目录），返回 `{"success": true}`。
   - `GET /canvas/sync/health`：返回版本信息，用于前端连通性检测。
4. CORS：沿用现有 `ENABLE_CORS`/`CORS_ALLOW_ORIGIN` 开关（[image_server.py#L728](file:///I:/AI/STSAT/image_server.py#L728)），PUT 携带 Content-Type 会触发预检，Flask 自动处理 OPTIONS，`after_request` 会补响应头，无需额外代码。用户需在 `.env.local` 里加 `ENABLE_CORS=1`。

## 前端：web/

1. **新增** `web/src/services/server-sync.ts`：`uploadServerFile(url, path, blob)` / `downloadServerFile(url, path)`，用 fetch 实现 PUT/GET，签名与 webdav-sync.ts 的同名函数对齐（仅去掉 username/password/directory）。
2. **改造** `web/src/services/app-sync.ts`：把内部硬编码的 `uploadWebdavFile`/`downloadWebdavFile` 抽成 transport 参数（`{ uploadFile, downloadFile }`），`syncAppDataToWebdav` 保持不变；新增导出 `syncAppDataToServer(serverUrl, onProgress)`，复用同一套 `syncDomain`/合并/媒体逻辑，manifest 与文件路径不变（`canvas/manifest.json`、`canvas/files/...` 等）。
3. **配置 store** `web/src/stores/use-config-store.ts`：仿照 `WebdavSyncConfig` 增加 `ServerSyncConfig { url: string; lastSyncedAt: string }`（默认 `http://127.0.0.1:8000`）、`updateServerSyncConfig`、默认值与持久化合并逻辑。
4. **配置弹窗** `web/src/components/layout/app-config-modal.tsx`：在现有 WebDAV 同步 tab 里追加"本地服务器同步"区块（URL 输入 + 连通性测试 + 同步按钮 + 进度展示），样式复用 WebDAV 区块写法；tab 文案改为"数据同步"。
5. **i18n**：`web/src/i18n/`（zh/en）补充本地服务器同步相关文案，页面文案保持中文。

## 不做的事

- 不改动现有 localforage 本地存储为主存储的结构（同步是备份/恢复，本地仍可离线用）。
- 不做自动定时同步，入口放在配置弹窗手动触发（与 WebDAV 同步一致）。
- 不动数据库表结构，不在服务端引入新依赖。

## 验证

1. `I:\AI\STSAT` 下 `.env.local` 加 `ENABLE_CORS=1`，启动 image_server（127.0.0.1:8000）。
2. curl 验证接口：PUT 一个测试文件 → GET 读回一致 → GET 不存在路径返回 404。
3. 启动 `npm run dev`（6001），配置弹窗填 `http://127.0.0.1:8000`，测试连通 → 执行同步，确认 `canvas_data/` 下出现 manifest 与媒体文件。
4. 换一个浏览器 profile（全新 IndexedDB）打开同地址，执行同步，确认画布/资产/生图记录被完整拉回。
5. 按 AGENTS.md 更新 CHANGELOG.md Unreleased 与 pending-test.mdx。
