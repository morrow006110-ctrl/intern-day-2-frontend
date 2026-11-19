# ledger-frontend · 记账本前端

## 主题与功能范围
记账本前端：登录页、登录后展示当前用户的记账页（表单 + 列表 + 月度汇总）、退出登录。
技术栈：React + TypeScript + Vite，pnpm 管理依赖，浏览器原生 fetch，无路由库（状态切换页面）。
界面：古风雪景主题 —— 水墨山水背景（public/bg-landscape.jpg，AI 生成素材）+ 宣纸质感半透明卡片 + 朱砂红主色 + 宋体衬线字。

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
登录后的记账页还通过 Runtime 调用 POST /agent（AG-UI 事件流），见下节。

## Agent 对话（第三天）
链路：浏览器 → `/api/copilotkit`（Vite 代理）→ CopilotKit Runtime（`server/runtime.mjs`）
→ 后端 `POST /agent` → 模型服务。

- 前端注册的 Agent 标识为 `ledger_assistant`，与后端 Agent 的 `name` 一一对应。
- 令牌不进 Runtime 的初始化配置：每次请求由 Provider 的 `headers` 从 localStorage 读当前令牌，
  Runtime 再原样转发给后端；Runtime 在转发前用 `GET /auth/me` 校验一次，未登录直接返回 401，
  不建立事件流。后端始终是唯一鉴权方，页面上隐藏入口不算保护。
- 抽屉内可输入问题、逐字显示回复，并有发送中与失败提示；空输入直接忽略，发送中重复提交被拦掉。
- 失败处理：事件流开始前 401 → 清凭证回登录页；开始后运行出错 → 提示「回复中断」并可重试。

启动方式（两个进程）：

```bash
docker compose up --build -d    # web 5173 + runtime 3001
# 或本机分别执行
pnpm dev
pnpm run dev:runtime
```

环境变量：
- `COPILOT_RUNTIME_URL`：Vite 代理目标，默认 `http://localhost:3001`；compose 内为 `http://runtime:3001`
- `AGENT_BACKEND_URL`：Runtime 访问后端的地址，compose 内默认 `http://host.docker.internal:8000`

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

## 验证记录（2026-11-15 实测，浏览器自动化逐项操作，全部通过）
后端以前端配套仓库的 feat/login-and-custom-feature 分支按其 README 用
docker compose 启动在 http://localhost:8000 。

| 检查项 | 实际操作 | 结果 |
| --- | --- | --- |
| 页面保护 | 未登录直接打开 http://localhost:5173 | 停留在登录页，不展示受保护内容 |
| 正常登录 | 输入 demo + 密码点登录 | 进入功能页，显示后端返回的“练习用户（demo）” |
| 空值校验 | 不填任何内容直接点登录 | 提示“请输入账号和密码” |
| 错误密码 | 故意写错密码提交 | 提示“登录已失效，请重新登录” |
| 自选功能 | 新增支出 25.50（餐饮，备注“容器自测”） | 列表出现条目，本月支出 ¥25.50、结余 ¥2,974.50 |
| 刷新页面 | 登录后刷新浏览器 | 保持登录，用户信息重新经 GET /auth/me 校验 |
| 退出登录 | 点击“退出登录” | 回到登录页；旧令牌调后端受保护接口返回 401 |
| 网络异常 | docker compose stop api 后尝试登录 | 提示“网络异常，无法连接后端服务”；start api 后重新登录成功 |

页面截图见 PR「演示截图」。

## 第三天 Agent 联调实测（2026-11-19）
前后端分别用 compose 启动在 8000 / 5173(3001)，模型用 OpenAI 兼容服务（本机 `.env` 配置，不入库）。

| 检查项 | 实际操作 | 结果 |
| --- | --- | --- |
| Runtime 已注册 | `GET /api/copilotkit/info` | 200，`agents` 含 `ledger_assistant` |
| 未登录拦截 | `POST /api/copilotkit/agent/ledger_assistant/run` 不带凭证 | 401 `{"detail":"未登录或登录已失效"}`，未建立事件流 |
| 正常提问 | 抽屉输入「2026-11 这个月花了多少？」 | 逐字显示：支出 25.50，收入 3000.00，结余 2974.50 |
| 两轮上下文 | 追问「那这个月有几笔支出？」 | 回答「1 笔，金额 25.50」，沿用上一轮月份，未重复问月份 |
| 令牌失效 | localStorage 换成无效令牌后发送 | 清空凭证并回到登录页，未发起对话 |
| 浏览器控制台 | 两轮对话全程 | 无 pageerror，无未捕获异常 |
| 发送中状态 | 提问后到回复完成之间 | 输入框与按钮禁用，助手消息位置显示「正在回复…」 |
| 事件流中途出错 | 未构造（需要模型侧异常） | 代码路径：`runAgent` 抛错 → 「回复中断，请稍后重试」+ 重试按钮，尚未实测 |

截图：`_shots/agent-chat-1.png`（首轮）、`_shots/agent-chat-2.png`（两轮）、`_shots/agent-chat-401.png`（令牌失效回登录页）。


## 已知问题与限制
token 存 localStorage 有 XSS 风险，仅练习用；无注册与多账号；数据持久化行为
由后端决定，见后端 README「数据与持久化」。
