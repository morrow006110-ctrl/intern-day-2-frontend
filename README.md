# ledger-frontend · 记账本前端

## 主题与功能范围
记账本前端：登录页、登录后展示当前用户的记账页（表单 + 列表 + 月度汇总）、退出登录。
技术栈：React + TypeScript + Vite，pnpm 管理依赖，浏览器原生 fetch，无路由库（状态切换页面）。

做：登录页（账号、密码、错误提示、提交中防重复）；功能页显示当前用户名、
新增表单（收支类型/金额/分类/日期/备注）、按月列表（日期倒序）、删除按钮、
本月收入/支出/结余、退出按钮。
不做：注册、编辑、图表、预算、分类管理、多账户、导出、分页、第三方登录。

## 登录流程与登录状态方案
打开登录页 → POST /auth/login → token 存 localStorage → 进入功能页 →
GET /auth/me 显示用户名 → 记账操作 → 退出调 POST /auth/logout 并清空本地状态。

- 后续请求带 Authorization: Bearer <token>；不存密码。
- 刷新页面：先用 token 调 GET /auth/me 重新向后端校验，通过才渲染功能页，
  失败清 localStorage 回登录页，不靠前端标志认定已登录。
- 401 统一拦截：任何接口返回 401 都清登录状态、提示并回登录页。
- 未登录直接输入功能页地址 → 返回登录页，不展示受保护内容。
- 页面提供加载态、空数据态与失败提示。

## 调用的后端接口
GET /health、POST /auth/login 免登录；GET /auth/me、POST /auth/logout、
GET /records?month=、POST /records、DELETE /records/{id}、
GET /records/summary?month= 均需登录。字段以后端 README「接口约定」表为准。

## 环境变量
- VITE_API_BASE_URL：后端基地址，默认 http://localhost:8000
  （浏览器直连宿主机映射端口，不能用容器名或容器内 localhost）

## 开发环境与启动
- 开发：VS Code「Reopen in Container」，pnpm install → pnpm dev --host 0.0.0.0
- 独立启动（本仓库根目录）：docker compose up --build -d，访问 http://localhost:5173
- 联调前提：后端已按其 README 启动在 8000 并放行 CORS 来源 http://localhost:5173

## 配套仓库与联调版本
- 后端仓库：https://github.com/morrow006110-ctrl/ledger-backend
- 联调分支：本仓库 feat/login-and-custom-feature ／ 后端同名分支

## 验收条件（执行后填结果，未验证不打勾）
- [ ] 正常登录显示后端返回的用户名；错误密码/空值/后端停服均有清晰提示
- [ ] 未登录直接输功能页地址 → 回登录页
- [ ] 刷新页面重新向后端校验，行为与本文一致
- [ ] 凭证过期 → 回登录页；退出后旧凭证调接口 → 401
- [ ] 新增一笔 → 列表出现 → 刷新仍在 → 删除生效 → 汇总正确；空列表有提示
- [ ] down 再 up --build 后正常；另一目录克隆按 README 可复现

## 已知问题与限制
token 存 localStorage 有 XSS 风险，仅练习用；无注册与多账号；数据持久化行为
由后端决定，见后端 README「数据与持久化」。
