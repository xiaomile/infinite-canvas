# STSAT 用户信息对接计划

## Context

当前画布账号登录直接调用 `/Oauth/loginVerify`，只在内存保存 `brandToken`，刷新后用户信息与品牌档案会失效。现已确认改为对接 STSAT 认证服务：登录使用 `/auth/login`，刷新使用 `/auth/current-user`，退出使用 `/auth/logout`；STSAT 地址通过运行时配置或 Vite 构建变量注入。品牌档案继续使用独立的 `brandToken`，并假定 STSAT 登录或当前用户响应会同时返回该字段。

## 实施方案

1. **增加 STSAT 地址配置**
   - 修改 [web/src/constant/runtime-config.ts](I:/topboth-canvas/web/src/constant/runtime-config.ts)，增加 `STSAT_BASE_URL`，优先级沿用运行时 `window.__RUNTIME_CONFIG__`，其次 `VITE_STSAT_BASE_URL`，未配置时返回空值。
   - 修改 [web/docker-entrypoint.sh](I:/topboth-canvas/web/docker-entrypoint.sh) 和 [web/public/config.js](I:/topboth-canvas/web/public/config.js) 的运行时配置结构，使容器部署可注入该地址。
   - 登录界面不再让用户填写服务器地址；未配置时显示明确的配置错误。

2. **替换认证 API**
   - 修改 [web/src/services/api/server-auth.ts](I:/topboth-canvas/web/src/services/api/server-auth.ts)，将旧 `loginVerify()` 改为 `login()`、`fetchCurrentUser()`、`logout()`。
   - 登录请求调用 `${STSAT_BASE_URL}/auth/login`，读取 `sessionId`、用户资料和独立 `brandToken`。
   - 当前用户和退出请求统一使用 `x-session-id` 请求头；认证接口的 URL 拼接集中在该文件。
   - 保留统一响应类型，确保用户字段和 `brandToken` 的读取位置明确。

3. **扩展用户 Store 与刷新恢复**
   - 修改 [web/src/stores/use-user-store.ts](I:/topboth-canvas/web/src/stores/use-user-store.ts)，持久化 `sessionId`、STSAT 用户摘要和品牌 token；不保存密码。
   - 增加登录成功、当前用户恢复、清理认证状态所需的 store 动作，并清理旧的登录状态结构，避免旧 `/Oauth/loginVerify` 数据被误认为有效会话。
   - 在应用启动入口或现有用户状态初始化位置读取 sessionId，调用 `/auth/current-user`；成功后恢复用户和 brandToken，失败或 401 时清除本地认证状态。
   - 保持 `brandToken` 与 `sessionId` 独立，品牌接口仍只使用 brandToken。

4. **更新登录与退出 UI**
   - 修改 [web/src/components/layout/server-account-modal.tsx](I:/topboth-canvas/web/src/components/layout/server-account-modal.tsx)，删除服务器地址输入，调用新的 STSAT 登录 API。
   - 登录成功后写入 sessionId、用户资料和 brandToken；退出时先调用 STSAT `/auth/logout`，无论远端是否成功都清除本地认证状态，失败时提示退出结果。
   - 增加登录、恢复和退出过程中的 loading 与配置缺失提示，避免重复提交。
   - 修改双语文案 [web/src/i18n/locales/zh-CN.ts](I:/topboth-canvas/web/src/i18n/locales/zh-CN.ts) 和 [web/src/i18n/locales/en-US.ts](I:/topboth-canvas/web/src/i18n/locales/en-US.ts)，将旧“服务器地址/拓全Gen登录失败”文案调整为 STSAT 认证语义。

5. **保持品牌档案独立鉴权**
   - 检查 [web/src/services/api/brand-profile.ts](I:/topboth-canvas/web/src/services/api/brand-profile.ts) 及其调用方，继续使用 `Authorization: Bearer ${brandToken}`，不把 sessionId 作为品牌接口凭据。
   - 切换账号、退出或 session 恢复失败时同步清除 brandToken；登录恢复成功但响应未提供 brandToken 时，不误用旧 token，并让品牌档案界面显示需要重新登录或重新获取的状态。

6. **补充变更记录与验收项**
   - 在 [CHANGELOG.md](I:/topboth-canvas/CHANGELOG.md) 的 `Unreleased` 增加一条 `[调整]`，说明账号认证改为 STSAT 并保留品牌档案独立 token。
   - 在 [docs/content/docs/progress/pending-test.zh-CN.mdx](I:/topboth-canvas/docs/content/docs/progress/pending-test.zh-CN.mdx) 追加验收项；同步检查英文进度文档是否存在对应文件。
   - 不更新正式功能说明，待人工验收通过后再补充。

## 关键数据流

- 登录：登录弹窗 -> STSAT `/auth/login` -> 保存 `sessionId`、用户摘要、`brandToken` -> 顶部用户状态更新。
- 刷新：读取本地 sessionId -> STSAT `/auth/current-user` -> 成功恢复，失败清理本地状态。
- 品牌档案：读取独立 brandToken -> `Authorization: Bearer` -> 现有品牌接口。
- 登出：调用 STSAT `/auth/logout` -> 无论响应结果都清理本地 session、用户和 brandToken。

## 验证

1. 配置 `VITE_STSAT_BASE_URL` 与运行时 `STSAT_BASE_URL`，确认运行时配置优先。
2. 未配置地址时，登录界面显示配置错误且不发起请求。
3. 正确登录后确认请求为 `/auth/login`，sessionId、用户信息和 brandToken 保存成功，密码未保存。
4. 刷新页面确认调用 `/auth/current-user` 并恢复账号；伪造或清除 sessionId 后确认回到未登录状态。
5. 退出确认调用 `/auth/logout`，远端失败时本地仍清理。
6. 登录后打开品牌档案，确认请求仍使用 Bearer brandToken；切换账号后旧 brandToken 不再可用。
7. 在支持的部署来源下检查自定义 `x-session-id` 请求头的 CORS 预检与响应。

## 风险与前置确认

- STSAT `/auth/login` 或 `/auth/current-user` 必须实际返回 `brandToken`；实现按该协议接入，若字段名或接口位置不同，需要同步调整类型和解析。
- 浏览器直连 STSAT 时，服务端必须允许画布来源的 CORS 和 `x-session-id` 请求头。
- STSAT 会话是内存会话，服务重启会使本地 sessionId 失效；前端按 401 清理并要求重新登录。
