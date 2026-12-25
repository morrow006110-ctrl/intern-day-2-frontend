# ledger-frontend · 温隅工作台（活动助手 + 每日总结 + 记账本）

## 主题与功能范围
同一个前端应用里三个模块，左侧栏切换：**活动助手**（今日安排 / 时段设置 / 本周统计）／**每日总结**／**记账本**。
技术栈：React + TypeScript + Vite，pnpm 管理依赖，浏览器原生 fetch，无路由库（状态切换页面）。
界面：莫兰迪毛玻璃主题 —— 米白到雾蓝灰的多层径向渐变背景 + 半透明圆角卡片（`backdrop-filter`）+ 鼠尾草绿主色，配三枚低饱和辅助色（藕粉 / 茶棕 / 雾蓝）。整体为单页应用外壳：顶栏标题条 + 左侧栏导航 + 右侧内容区，窄屏自动折成横向工具条。

配色与尺寸全部收敛在 `src/index.css` 顶部的 CSS 变量里，改主题只需改变量。图标为 `src/icons.tsx` 的内联 SVG，统一 24 视框、1.6 描边、`currentColor` 上色。

品牌标识在 `src/Logo.tsx`：茶棕圆环里一片鼠尾草绿的主叶（含三道叶脉），环内右侧是点线纹理和两枚脚印，左上和左下各衬一片小叶。整份图形是手写 SVG，登录页（84px）、侧栏（42px）、`public/favicon.svg` 共用同一套造型，缩小后仍认得出「叶子 + 圆环」这个轮廓。设计稿原图另存为 `public/brand-logo.png` 作对照。

记账本：登录 / 注册页（同一张卡片切换）、当前用户的记账页（表单 + 列表 + 月度汇总）、退出登录。
活动助手（第五天新增）：三个子视图 —— 今日安排、时段设置、本周统计。

- 今日安排：按设置生成当天活动，每条提供「完成 / 推迟 / 今天不方便」，可切换日期查看。
- 时段设置：工作起止、上下午可活动时段、免打扰（可关闭）、每日次数 1–8、提醒开关、推迟默认处理。
- 本周统计：计划 / 完成 / 推迟 / 跳过四个数字 + 周一到周日并排双柱（左紫柱是跳过数、右绿柱是完成数，柱身胶囊圆角，当天没有的项只留一条细线），标题前有粉点，标题下是一行「本周共 N 项安排，已完成 M 项」汇总。

每日总结（第六天新增）：后台 worker 每天 00:05 生成前一天的日报，这个页面只读结果。
默认显示最近一个已结束的自然日，可以往前翻；顶部四个数字卡（当天计划 / 已完成 / 已跳过 / 未处理），
下面一行单独标注推迟操作次数（不与完成数相加）和久坐时长（没有采集入口时写「未记录」），
再下面是 Agent 写的「这一天怎么样」和「下次可以试试」两段。状态区分未生成 / 已排队 / 生成中 / 已生成 / 生成失败 /
无活动记录（那一天一条记录都没有时，徽章显示中性灰的「无活动记录」，不写「已生成」），
排队与生成中会自动轮询刷新（3 秒一次，最多 40 次）；等待过久按钮会变成「刷新」，只重新拉状态、不重复入队。

Agent 的交互入口是侧栏底部的「AI 助手」对话抽屉，页面上不再放独立的「生成安排建议」表单。
助手给出时间建议时，抽屉里会出现「待确认建议」草稿卡（可勾选、可改时间），点保存才写进今日安排。

不做：找回密码、改密码、编辑账目、图表库、预算、分类管理、真实通知推送、传感器接入、任何医疗建议。

## 登录流程与登录状态方案
注册：登录卡片底部「还没有账号？注册一个」切到注册态（标题变「创建账号」，多一个确认密码框），
提交 POST /auth/register → 响应直接带 token → 存 localStorage 进功能页。
登录：打开登录页 → POST /auth/login → token 存 localStorage → 进入功能页 →
GET /auth/me 显示用户名 → 记账操作 → 退出调 POST /auth/logout 并清空本地状态。

- 注册态在本地先校验账号 ≥3 字符、不含空格、密码 ≥6 位、两次密码一致，再发请求；
  两次密码只在本地比对，不发送。切换回登录态会清空密码框，避免把注册密码带进登录。

- 后续请求带 Authorization: Bearer <token>；不存密码。
- 刷新页面：先用 token 调 GET /auth/me 重新向后端校验，通过才渲染功能页，
  失败清 localStorage 回登录页，不靠前端标志认定已登录。
- 401 统一拦截：任何接口返回 401 都清登录状态、提示并回登录页。
- 未登录直接输入功能页地址 → 返回登录页，不展示受保护内容。
- 页面提供加载态、空数据态与失败提示。

## 调用的后端接口
GET /health、POST /auth/login、POST /auth/register 免登录；GET /auth/me、POST /auth/logout、
GET /records?month=、POST /records、DELETE /records/{id}、
GET /records/summary?month= 均需登录。字段以后端 README「接口约定」表为准。

活动助手另外调用（均需登录）：
GET/PUT `/activities/settings`、GET `/activities?date=`、POST `/activities/generate`、
POST `/activities/{id}/complete`、`/postpone`、`/skip`、
GET `/activities/stats/weekly`、POST `/activities/confirm`（保存助手给出的建议）。

`POST /activities/suggest`（只算不落库）前端不直接调：同样的算法由 Agent 的
`suggest_activity_times` 工具触发，走对话链路，见下节「助手建议如何落库」。

每日总结另外调用（均需登录）：
GET `/reports/daily?date=`（读某天日报）、POST `/reports/daily/generate`（排队补跑，只返回 202，不等模型）。
日报由后台 worker 生成，页面不负责触发模型，也不用 WebSocket——排队中靠轮询即可。

登录后的页面都通过 Runtime 调用 POST /agent（AG-UI 事件流），见下节。

## 页面结构与文件对应
| 文件 | 作用 |
| --- | --- |
| `src/App.tsx` | 登录状态判定 + 左侧栏导航（今日安排 / 时段设置 / 本周统计 / 每日总结 / 记账本），默认今日安排 |
| `src/ActivityPage.tsx` | 活动助手：三个子视图、三个操作、各类加载/空/失败状态 |
| `src/ReportPage.tsx` | 每日总结：日期切换（圆形箭头）、五种状态（含无活动记录）、轮询刷新、按状态变化的操作按钮 |
| `src/LedgerPage.tsx` | 记账本：原有页面，未改动 |
| `src/AgentPanel.tsx` | Agent 对话抽屉，两个页面共用；agentId 与后端一致；助手给出的建议在这里渲染成可确认的草稿卡 |
| `src/api.ts` | 全部请求封装与错误处理，新增活动与日报相关类型与函数 |

## Agent 对话（第三天）
链路：浏览器 → `/api/copilotkit`（Vite 代理）→ CopilotKit Runtime（`server/runtime.mjs`）
→ 后端 `POST /agent` → 模型服务。

- 前端注册的 Agent 标识为 `sedentary_assistant`，与后端 Agent 的 `name` 一一对应。
- 令牌不进 Runtime 的初始化配置：每次请求由 Provider 的 `headers` 从 localStorage 读当前令牌，
  Runtime 再原样转发给后端；Runtime 在转发前用 `GET /auth/me` 校验一次，未登录直接返回 401，
  不建立事件流。后端始终是唯一鉴权方，页面上隐藏入口不算保护。
- 抽屉内可输入问题、逐字显示回复，并有发送中与失败提示；空输入直接忽略，发送中重复提交被拦掉。
- 失败处理：事件流开始前 401 → 清凭证回登录页；开始后运行出错 → 提示「回复中断」并可重试。

### 助手建议如何落库（Agent 生成 → 用户确认 → 后端校验）

问「帮我排一下今天」这类问题时，后端 Agent 调 `suggest_activity_times`，它只算不写库，
返回带 `kind:"activity_suggestion"` 的 JSON。前端把这份 JSON 渲染成抽屉里的
「待确认建议」卡片：

- 每条带复选框（默认全选）和 `type=time` 输入框，时间可以就地改；
- 点「保存选中的 N 条」才调 `POST /activities/confirm`，成功后提示
  「已保存 N 条到 YYYY-MM-DD 的今日安排」，同时通知外层让今日安排页补拉一次列表与统计；
- 后端逐条重新校验免打扰、可活动时段与间隔，不通过返回 422，卡片里直接显示后端原话；
- 助手正文里那段 JSON 不会显示在气泡中，气泡只留说明文字。

取数据的顺序：先监听 AG-UI `TOOL_CALL_RESULT` 事件（模型原样返回，不经转述），
失败再回退解析正文里的 ```json 代码块；两条都不通就只显示纯文字，不弹错、不影响对话。

草稿只在回复收尾后出现，避免「先出卡片再刷字」看着像还在算。

启动方式（两个进程）：

```bash
docker compose up --build -d    # web 5173 + runtime 3001
# 或本机分别执行
pnpm dev
pnpm run dev:runtime
```

### 地址与调用方向

| 环节 | 宿主机地址 | Compose 内地址 | 说明 |
| --- | --- | --- | --- |
| 浏览器 | http://localhost:5173 | — | 只访问这一个地址 |
| Vite 代理 | `/api/copilotkit` | `http://runtime:3001` | 同源转发，浏览器不直连 3001 |
| CopilotKit Runtime | http://localhost:3001 | `http://runtime:3001` | `node server/runtime.mjs`，与 web 同镜像、不同命令 |
| Python AG-UI | http://localhost:8000/agent | `http://host.docker.internal:8000` | `POST`，响应 `Content-Type: text/event-stream` |

调用方向只有一条：浏览器 → Vite(5173) → Runtime(3001) → FastAPI(8000) → 模型服务。
返回方向是同一连接上的事件流，不存在第二条回调。

### 两个 Compose 项目之间怎么通

前后端是两个**独立**的 Compose 项目，服务名只在各自项目内可解析，所以 Runtime 里不能写 `http://backend:8000`。这里走 Docker Desktop 提供的宿主域名 `host.docker.internal`，`AGENT_BACKEND_URL` 默认值就是 `http://host.docker.internal:8000`。

没有创建共享 Docker 网络，因此启动时不需要额外的 `docker network create`。若以后改成共享网络，需要在两个 compose 文件里声明同一个 external network，并把创建命令写进两边 README，不能只在某一侧配置。

### 用什么方式连接 Python Agent

`server/runtime.mjs` 按 CopilotKit 官方 Microsoft Agent Framework 集成页的写法，用 `@ag-ui/client`（1.0.5）的 `HttpAgent` 包住后端 `/agent`：

```js
agents: ({ request }) => ({
  sedentary_assistant: new HttpAgent({ url: `${BACKEND_URL}/agent`, headers }),
})
```

写成工厂函数而不是常量对象，是为了每次请求现取 `Authorization`；Runtime 自身不保存任何令牌。`sedentary_assistant` 这个标识在三处必须完全一致：前端 Provider 的 `agentId`、Runtime 的注册键、后端 `Agent(name=...)`。

### 为什么事件流不会被攒住

四个环节都不做整段缓存：后端用 `StreamingResponse` 逐事件 yield 并 flush；Runtime 拿到事件直接写进响应；Vite 代理对流式响应逐块转发；前端用 `ReadableStream` 逐块读，不用 `res.json()`。

所以回复是逐字出现的，不是等运行结束后一次性显示。

### 为什么没有省略 Runtime

CopilotKit 当前版本的官方集成方式是 Runtime + `HttpAgent`。直连需要浏览器跨域访问 8000、还要自己解析 AG-UI 事件、自己处理运行中与失败状态，比多起一个容器更麻烦。所以采用真实 Runtime 容器，Vite 只做同源转发。

### 构建所需文件都在仓库内

镜像构建不依赖仓库外未提交的配置：`Dockerfile`、`compose.yaml`、`pnpm-workspace.yaml` 都已提交。最后这个文件不能少——pnpm 12 的 `allowBuilds` 策略写在其中，`Dockerfile` 也必须 `COPY` 它，否则容器内安装依赖会被构建脚本策略拦下。

### 新建对话与历史保留

抽屉顶部有「新建对话」按钮：点击后中断正在进行的回复、清空当前消息并聚焦输入框；没有消息时按钮不可点。

历史消息的处理分两层：**界面只显示当前这一轮**（外观未变），**服务端按账号留档**：

- 每轮问答在跑模型前后各写一条：`POST /conversations`（首轮建会话）、`POST /conversations/{id}/messages`；
  写失败只在控制台留痕，不影响对话本身，也不会因为「存历史失败」打断用户。
- **刷新页面**：界面回到空会话，但记录已在服务端，`GET /conversations/{id}` 可完整取回；
  登录状态由 token + `GET /auth/me` 重新校验，不受影响。
- **点「新建对话」**：前端换一条新会话，旧会话在服务端保留，两轮问答不会串在一条里。
- **多人隔离**：会话全部按 `user_id` 过滤，「不存在」与「不是你的」都返回 404，
  拿别人的 id 也读不到、删不掉。
- 只保存最终文本，不保存工具调用过程与事件流。

### 失败提示与重试（第四天）

三种失败分别处理，避免「点了没反应」：

| 失败类型 | 触发场景 | 界面表现 |
| --- | --- | --- |
| 登录失效 | token 过期、已退出、后端返回 401 | 清本地凭证并回到登录页 |
| 运行失败 | 模型服务不可用、后端返回 `RUN_ERROR` | 抽屉底部一行提示 + 「重试」按钮 |
| 输入前置校验 | 问题为空、超过 200 字、助手未就绪 | 输入框上方提示，不发请求 |

关键点：`RUN_ERROR` 是 AG-UI 事件流里的**一条事件**，`agent.runAgent()` 不会因此抛错，
所以只用 `try/catch` 是接不到它的，必须订阅 `agent.subscribe({ onRunErrorEvent })`。
否则模型失败时界面上只留下用户那句提问，看起来像发送无响应。

界面只显示固定的一句「助手暂时没能回复，请稍后重试」，不展示服务端返回的 `code` 与
`message`（原始信息写入控制台），避免把内部类名、堆栈暴露给用户。重试会沿用当前消息列表重新请求，
不重复添加用户消息。

验证截图见后端仓库 `docs/screenshots/`：失败前、失败后、恢复后各一张。

原理说明与交互图维护在后端仓库 `feat/agent-chat` 分支，两个仓库不重复维护两份：

- 学习文档：`docs/day-3-agent-learning.md`
- 交互图：`docs/diagrams/day-3-agent-interaction.png`

环境变量：
- `COPILOT_RUNTIME_URL`：Vite 代理目标，默认 `http://localhost:3001`；compose 内为 `http://runtime:3001`
- `AGENT_BACKEND_URL`：Runtime 访问后端的地址，compose 内默认 `http://host.docker.internal:8000`

## 环境变量
- VITE_API_BASE_URL：后端基地址，默认 http://localhost:8000
  （浏览器直连宿主机映射端口，不能用容器名或容器内 localhost）
- VITE_RUNTIME_URL：Agent Runtime 地址，默认 `/api/copilotkit`（Web 走 Vite 同源代理）
  （Android App 内没有 Vite 代理，构建时需填电脑上的完整地址，如 `http://<电脑 IP>:3001/api/copilotkit`）

## 开发环境与启动
- 开发：VS Code「Reopen in Container」，pnpm install → pnpm dev --host 0.0.0.0
- 独立启动（本仓库根目录）：docker compose up --build -d，访问 http://localhost:5173
- 联调前提：后端已按其 README 启动在 8000 并放行 CORS 来源 http://localhost:5173
- 测试：`pnpm test`（vitest，用例在 `tests/`，覆盖登录表单、接口封装、日报失败重试与移动端样式守卫）

## Android App（Capacitor 8）构建与真机联调

Web 端通过 Capacitor 8 打包为 Android Debug App，APK 内是 `dist` 构建产物，运行时不依赖 Vite / Live Reload 开发服务器。

### 版本与环境
- 依赖：`@capacitor/core`、`@capacitor/android`、`@capacitor/cli` 8.7.1；`@capacitor/app` 8.1.2（返回键处理）
- 本机验证环境：Node 22、JDK 21、Android Studio 2026.2.3（满足 ≥2025.2.1）、Android SDK Platform 36（`compileSdk 36` / `minSdk 24`）、Gradle Wrapper 8.14.3、AGP 8.13.0
- 真机：Xiaomi 14（Android 15 / API 35）；模拟器：`Medium_Phone_API_37.0`（Android 17 / API 37）
- `android/local.properties` 由本机生成（指向本机 Android SDK），已在 `.gitignore` 中，不入库

### 构建与安装
```bash
pnpm build:android                    # tsc -b && vite build --mode android（读取 .env.android.local）
pnpm exec cap sync android           # 把 dist 同步为 android/app/src/main/assets/public
cd android && ./gradlew assembleDebug # Windows: gradlew.bat assembleDebug；或 Android Studio 直接 Run
# 产物：android/app/build/outputs/apk/debug/app-debug.apk（约 11 MB）
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

> 本机在 `ledger-frontend:local` 容器内跑 pnpm（容器与宿主机 pnpm 版本不同，统一用容器版）；`gradlew` 在宿主机用 Android Studio 自带的 JDK 21 执行。

### 后端地址如何切换
- WebView 的页面源固定是 Capacitor 的 `https://localhost`，不是电脑的 localhost；后端地址由构建时的 `VITE_API_BASE_URL` 写进 JS。
- 本地联调在 `.env.android.local` 写电脑局域网地址，例如 `VITE_API_BASE_URL=http://<电脑 WLAN IP>:8001`（该文件被 `*.local` 忽略，不入库）；普通开发仍用 `.env` 的 `http://localhost:8001`。
- Agent 对话还需要 Runtime：App 内没有 Vite 代理，`.env.android.local` 同时写 `VITE_RUNTIME_URL=http://<电脑 WLAN IP>:3001/api/copilotkit`；电脑上需先启动 `docker compose up -d runtime`（`AGENT_BACKEND_URL` 指向后端映射端口，如 `http://host.docker.internal:8001`）。Runtime 未启动或地址写错时，助手页会显示「无法连接助手服务…」并提供「重试连接」。
- 换网络 / 换 IP：改 `.env.android.local` 后依次执行 `pnpm build:android` → `cap sync` → `gradlew assembleDebug` → `adb install -r`，没有硬编码地址。
- 真机：手机与电脑连同一 Wi-Fi，手机访问电脑 WLAN IP；模拟器：可直接访问电脑 WLAN IP（本机实测），或按 Android 惯例用 `http://10.0.2.2:<端口>` 访问宿主机。
- 后端需在 `CORS_ORIGINS` 中放行 `https://localhost`；后端 8000 被占用时可在后端仓库用 `compose.override.yaml` 映射 `8001:8000`（该本地覆盖文件不入库）。
- 安全配置仅影响 Debug 变体：`android/app/src/debug/AndroidManifest.xml` 的 `usesCleartextTraffic="true"`（Android 9+ 默认禁明文 HTTP）；`capacitor.config.ts` 仅在检测到本机存在 `.env.android.local` 时开启 `android.allowMixedContent`（`https` 页面访问 `http` 后端）。仓库不含 `.env.android.local`；正式 Release 构建应在干净检出（无该文件）上执行 `cap sync`，或删除该文件后重新同步，确保 `capacitor.config.json` 不保留混合内容放行与联调地址。
- 首次真机连接：手机开启开发者选项 → 无线调试 → 配对码配对（`adb pair <ip:port>`）→ `adb devices` 确认；小米还需打开「USB 安装」与「USB 调试（安全设置）」，否则 `adb install` 报 `INSTALL_FAILED_USER_RESTRICTED`。

### 文档与验证记录
- 移动端适配（板块 3）：`docs/mobile-adaptation.md`，修复前后截图在 `docs/screenshots/day-7-mobile/`
- 端到端 7 场景（板块 4）：`docs/day-7-e2e.md`，截图在 `docs/screenshots/day-7-e2e/`

## 配套仓库与联调版本
- 后端仓库：https://github.com/morrow006110-ctrl/intern-day-2-backend
- 联调分支：本仓库 feat/agent-chat ／ 后端同名分支

## 验证记录（2026-11-15 实测，浏览器自动化逐项操作，全部通过）
后端以前端配套仓库的 feat/login-and-custom-feature 分支按其 README 用
docker compose 启动在 http://localhost:8000 。

| 检查项 | 实际操作 | 结果 |
| --- | --- | --- |
| 页面保护 | 未登录直接打开 http://localhost:5173 | 停留在登录页，不展示受保护内容 |
| 正常登录 | 输入 demo + 密码点登录 | 进入功能页，显示后端返回的“温隅客（demo）” |
| 空值校验 | 不填任何内容直接点登录 | 提示“请输入账号和密码” |
| 错误密码 | 故意写错密码提交 | 提示“登录已失效，请重新登录”（2026-12-21 已修正为保留后端原文“账号或密码错误”） |
| 自选功能 | 新增支出 25.50（餐饮，备注“容器自测”） | 列表出现条目，本月支出 ¥25.50、结余 ¥2,974.50 |
| 刷新页面 | 登录后刷新浏览器 | 保持登录，用户信息重新经 GET /auth/me 校验 |
| 退出登录 | 点击“退出登录” | 回到登录页；旧令牌调后端受保护接口返回 401 |
| 网络异常 | docker compose stop api 后尝试登录 | 提示“网络异常，无法连接后端服务”；start api 后重新登录成功 |
| 注册新账号 | 点“注册一个”，填账号 + 6 位以上密码 + 确认密码提交 | 201 直接进工作台，侧栏显示新账号，今日安排为 0（2026-11-30 实测） |
| 重复注册 | 用已存在的账号再注册 | 提示“该账号已被注册，请换一个”（409，2026-11-30 实测） |
| 注册态本地校验 | 两次密码填不同 / 密码只填 5 位 | 分别提示“两次输入的密码不一致”“密码至少 6 位”，不发请求（2026-11-30 实测） |
| 助手指令出草稿 | 抽屉里问「帮我排一下今天，下午比较忙，安排两次就好」 | 回复收尾后出现「待确认建议」卡：2026-11-30 共 2 条，默认全选，气泡里只有说明文字、没有 JSON（2026-11-30 实测） |
| 确认保存建议 | 点「保存选中的 2 条」 | 提示「已保存 2 条到 2026-11-30 的今日安排」；库里两条 `source=agent`，时间为 11:00 / 16:05，自动避开已有安排（2026-11-30 实测） |
| 建议被后端拒绝 | 把第一条时间改成 09:30（可活动时段之外）再保存 | 卡片内红字显示后端原话「09:30 落在免打扰或不可活动时段，请换个时间再保存」，库中未写入（2026-11-30 实测） |

页面截图见 PR「演示截图」。

## 第三天 Agent 联调实测（2026-11-19）
前后端分别用 compose 启动在 8000 / 5173(3001)，模型用 OpenAI 兼容服务（本机 `.env` 配置，不入库）。

| 检查项 | 实际操作 | 结果 |
| --- | --- | --- |
| Runtime 已注册 | `GET /api/copilotkit/info` | 200，`agents` 含 `sedentary_assistant` |
| 未登录拦截 | `POST /api/copilotkit/agent/sedentary_assistant/run` 不带凭证 | 401 `{"detail":"未登录或登录已失效"}`，未建立事件流 |
| 正常提问 | 抽屉输入「2026-11 这个月花了多少？」 | 逐字显示：支出 25.50，收入 3000.00，结余 2974.50 |
| 两轮上下文 | 追问「那这个月有几笔支出？」 | 回答「1 笔，金额 25.50」，沿用上一轮月份，未重复问月份 |
| 令牌失效 | localStorage 换成无效令牌后发送 | 清空凭证并回到登录页，未发起对话 |
| 浏览器控制台 | 两轮对话全程 | 无 pageerror，无未捕获异常 |
| 发送中状态 | 提问后到回复完成之间 | 输入框与按钮禁用，助手消息位置显示「正在回复…」 |
| 事件流中途出错 | 未构造（需要模型侧异常） | 代码路径：`runAgent` 抛错 → 「回复中断，请稍后重试」+ 重试按钮，尚未实测 |

截图：`_shots/agent-chat-1.png`（首轮）、`_shots/agent-chat-2.png`（两轮）、`_shots/agent-chat-401.png`（令牌失效回登录页）。


## 第五天 活动助手实测（2026-11-29，无头 Chrome + 接口自动化）

| 检查项 | 实际操作 | 结果 |
| --- | --- | --- |
| 一级切换 | 登录后默认进入活动助手，点「记账本」 | 两页都能打开，记账数据与页面均未变化 |
| 生成安排 | 设置 09:00–18:00 / 上午 10–12 / 下午 14–17:30 / 免打扰 12–14 / 每天 4 次 | 生成 11:00、14:35、15:45、16:55，全部避开午休 |
| 完成 | 点第一天 11:00 那条的「完成」 | 状态变「已完成」，卡片计数 1，按钮禁用 |
| 跳过 | 点 15:45 那条「今天不方便」 | 状态变「已跳过」，备注显示跳过原因 |
| 推迟成功 | 切到次日后点「推迟」 | 11:00 → 11:20，标注「原计划 11:00，已改到 11:20」 |
| 推迟无空档 | 当天时段已过时点「推迟」 | 卡片内红色提示「这个日期没有更晚的空档了（可活动时段已过去或已排满）」 |
| 周统计 | 打开本周统计 | 计划 28、完成 1、推迟 1、跳过 1；周一并排两柱等高（紫=跳过 1、绿=完成 1），周二到周日只剩细线，图例两项齐全 |
| 空数据 | 未生成时打开今日安排 | 显示「今天还没有安排，先点生成今日安排」 |
| 加载失败 | 后端停止时刷新页面 | 显示错误条与「重试」按钮，点重试恢复 |
| Agent | 抽屉问「今天还有哪些活动没做？」 | 调用日期与活动工具，回答与实际状态一致，并说明不能直接修改 |
| 刷新持久化 | 完成/推迟后刷新浏览器 | 状态与统计数据保持 |

截图存放在 `docs/screenshots/day-5/`（已按莫兰迪改版后的界面重拍）：

| 文件 | 内容 |
| --- | --- |
| `00-login.jpg` | 登录页（温隅工作台） |
| `01-activity-today.jpg` | 今日安排，含已完成 / 待处理 / 已跳过三种状态 |
| `02-activity-postponed.jpg` | 推迟成功，顶部提示「已推迟到 11:20」，卡片标注原计划与现时间 |
| `03-activity-no-slot.jpg` | 推迟无空档时的红色提示 |
| `04-activity-settings.jpg` | 时段设置表单 |
| `05-activity-stats.jpg` | 本周统计，并排双柱（左跳过 / 右完成） |
| `06-ledger-kept.jpg` | 原记账本页面，功能未受影响 |
| `07-agent-confirm.png` | 助手给出建议后的「待确认建议」草稿卡（2 条默认勾选、可就地改时间），保存后才写库 |


## 第六天 每日总结页实测（2026-12-02，无头 Chrome 截图 + 接口自动化）

| 检查项 | 实际操作 | 结果 |
| --- | --- | --- |
| 页面入口 | 登录后点侧栏「每日总结」 | 默认打开昨天（2026-12-01），徽章「已生成」 |
| 统计展示 | 该天 4 条活动：完成 1、跳过 1、推迟 1 次后未处理 1、纯未处理 1 | 四卡显示 4 / 1 / 1 / 2；下方单独一行「推迟操作 1 次（单独计数，可能与完成数重叠）；久坐时长：未记录」 |
| 回顾与建议 | 后端 worker 生成后刷新 | 显示「这一天怎么样」（含具体数字）与「下次可以试试」，底部标注生成时间 |
| 未生成状态 | 点日期左边圆形箭头翻到 2026-11-30 | 徽章「未生成」，四卡显示「—」，正文提示每天 00:05 自动生成或点「生成」 |
| 手动生成 | 点「生成」 | 按钮变「排队中」并禁用，页面轮询；成功后自动显示日报，按钮与「已排入队列」提示一起消失 |
| 生成失败 | 模型校验不通过 | 徽章「生成失败」，显示具体原因，按钮变「重试」 |
| 队列不可用 | 后端停掉 Redis 后点「生成」 | 页面提示「队列暂时不可用，日报没有入队，请稍后再试」，不会一直转圈 |
| 无活动记录 | 翻到 2026-11-20（那天没有活动） | 徽章中性灰「无活动记录」，四卡全 0，正文写“这一天没有活动记录，数据不足以判断久坐情况” |
| 权限 | 换另一个账号查同一天 | 显示「未生成」，看不到别人的日报 |
| 刷新持久化 | 生成后刷新浏览器 / 重启后端 api | 内容仍在，来自服务端而不是浏览器内存 |
| 原页面回归 | 切回今日安排、记账本 | 生成、完成/推迟/跳过、记账都正常 |

截图存放在 `docs/screenshots/day-6/`：

| 文件 | 内容 |
| --- | --- |
| `01-daily-report.png` | 已生成的日报：四卡 4/1/1/2、推迟操作 1 次、回顾与建议 |
| `02-daily-report-empty.png` | 未生成状态：徽章「未生成」、数字显示「—」、提示可点「生成」 |
| `03-today-activity.png` | 今日安排页，确认新增页面没有影响原有功能 |
| `04-daily-report-queued.png` | 点「生成」后：徽章「已排队」、按钮变「排队中」并禁用 |
| `05-daily-report-generated.png` | 生成完成后：徽章「已生成」、按钮消失、展示回顾与建议 |
| `06-daily-report-no-activity.png` | 无活动记录：徽章中性灰「无活动记录」，四卡全 0，正文如实说明数据不足 |

## 已知问题与限制
token 存 localStorage 有 XSS 风险，仅练习用；注册只做基础校验，没有邮箱/手机验证、
没有找回密码与改密码，账号一旦注册无法自行注销；数据持久化行为
由后端决定，见后端 README「数据与持久化」。

日报页相关：
- 只能看「已经结束的自然日」，不能选今天（今天还没结束，正午看日报没有意义）；需要时可以手动补跑历史日期。
- 轮询上限 40 次（约 2 分钟），超过后不再自动刷新，只提示可以再点补跑；没有引入 WebSocket。
- 页面不展示原始错误堆栈，只显示概括提示（`error_hint`），排查要去看后端日志。
