# 端到端联调记录（第二周第二天 · 板块 4）

> 对应任务说明第六节「端到端联调场景」。全部使用模拟账号 `demo` 与模拟记录，不改动真实用户数据。
> 截图见 `docs/screenshots/day-7-e2e/`。设备与构建版本：真机 Xiaomi 14（Android 15 / API 35，1200×2670 @480dpi → 400×852dp），Debug APK（`com.wenyu.ledger`、`@capacitor/core`/`android` 8.7.1、`@capacitor/app` 8.1.2）。

## 联调环境

- App：`https://localhost`（Capacitor 本地资源）→ 包内构建的 `VITE_API_BASE_URL=http://<电脑局域网 IP>:8001`（写在 `.env.android.local`，不入库）。
- 后端：Docker Compose（`api` 映射 `8001→8000`、`redis`、`worker`），CORS 允许 `https://localhost`。
- 真机与电脑在同一局域网；`adb` 无线调试连接。
- 后端日志与数据库用于核对「数据真的来自后端」：`docker compose logs api` / `docker compose exec api python ...`。

验证设备 / 视口：

| 设备 | 系统 | 分辨率 / 密度 | CSS 视口 | 用途 |
|---|---|---|---|---|
| Xiaomi 14（23127PN0CC） | Android 15（API 35） | 1200×2670 @480dpi | 400×852dp（dpr 3） | 7 个场景全部在此设备完成 |
| Emulator: Medium_Phone_API_37.0 | Android 17（API 37） | 1080×2400 @420dpi | 411×914dp | 较大屏补测（见 `docs/mobile-adaptation.md`） |

---

## 场景 1：冷启动显示登录页，输入校验和键盘遮挡正常

**步骤**
1. 在应用内退出登录 → `adb shell am force-stop com.wenyu.ledger` → `am start -n com.wenyu.ledger/.MainActivity`。
2. 不填任何内容，真机点击「登录」。
3. 点击「账号」输入框唤起软键盘，检查底部按钮与注册链接是否可见（向上滚动后再看）。

**结果**：通过。

| 检查点 | 实际结果 | 截图 |
|---|---|---|
| 冷启动落在登录页 | 显示「温隅工作台」卡片、账号/密码两个输入框，无残留登录态 | `01-cold-start-login.png` |
| 空提交校验 | 出现错误条「请输入账号和密码」，不发起网络请求 | `02-login-empty-validation.png` |
| 键盘弹出（账号框） | 视口 852 → 533dp；卡片自动改为从顶部开始，整页可滚动 | `03-login-keyboard-account.png` |
| 滚动后操作可达 | 登录按钮、注册一个、错误提示都在键盘上方，可点到 | `04-login-keyboard-scrolled.png` |

> 备注：密码框聚焦时小米输入法进入安全键盘，`screencap` 会返回黑屏（MIUI 截屏保护），故键盘截图统一用账号输入框完成；密码框同样弹出键盘且可滚动，已由注册流程的截图与测试覆盖。

---

## 场景 2：登录后读取活动安排，完成一项并验证状态刷新

**步骤**
1. 使用演示账号 `demo` 登录（密码从后端 `.env` 的 `DEMO_PASSWORD` 读取，未写入仓库）。
2. 进入「今日安排」，读取 2026-12-21 的 4 条计划（1 项已完成、3 项待处理）。
3. 真机点击「接水或去洗手间」的「完成」按钮。
4. 通过页面、后端日志、数据库三方核对状态。

**结果**：通过。

| 检查点 | 实际结果 | 截图 |
|---|---|---|
| 登录后展示今日安排 | 4 条计划：站起来走动（已完成）、接水或去洗手间、肩颈放松、站立伸展；统计「4 当日计划 / 1 已完成 / 3 待处理」 | `05-today-before.png` |
| 点击完成后刷新 | 顶部提示「「接水或去洗手间」已完成。」；该项徽章变「已完成」；统计变「2 已完成 / 2 待处理」 | `06-today-completed.png` |
| 后端真实收到写请求 | `POST /activities/252/complete 200`，随后 `GET /activities?date=2026-12-21` 与 `GET /activities/stats/weekly` 均 200 | —（日志核对） |
| 数据库落库 | `activity_plans.id=252 status=completed, updated_at=2026-12-21 21:21:13` | —（DB 核对） |

---

## 场景 3：查看前一天的每日总结，未生成时如实显示

**步骤**
1. 切到「每日总结」，默认显示 `2026-12-20 · 周日`（最近一个已结束的自然日）。
2. 检查徽章、统计卡和说明文字。

**结果**：通过。演示账号 2026-12-20 没有日报记录，页面显示「未生成」，四个统计卡全部是 `—`，没有编造数字。

| 检查点 | 实际结果 | 截图 |
|---|---|---|
| 未生成状态 | 徽章「未生成」；下方说明「这一天还没有生成日报。系统每天 00:05 自动生成前一天的总结，也可以点右上角的『生成』现在就补出来。」 | `07-report-not-generated.png`、`08-report-not-generated-detail.png` |
| 不伪造数据 | 当天计划/已完成/已跳过/未处理均为 `—`，无摘要与建议段 | 同上 |

---

## 场景 4：触发受保护的补跑流程，检查等待与结果状态，验证不是静态数据

**步骤**
1. 在场景 3 的页面真机点击「生成」按钮。
2. 观察等待（排队）状态，等待页面轮询刷新到结束。
3. 核对后端 `POST /reports/daily/generate`（需登录）与 worker 日志、数据库记录。

**结果**：通过。后端返回 `202 Accepted`，状态从「已排队」自动刷新到「无活动记录」（该日 0 条计划，按设计不显示「已生成」）。

| 检查点 | 实际结果 | 截图 |
|---|---|---|
| 排队等待状态 | 徽章「已排队」，提示「已排入队列，后台马上开始生成。」页面显示「后台正在生成这一天的总结，页面会自动刷新，不用一直等在这里。」 | `09-report-queued.png` |
| 生成完成（无活动） | 徽章「无活动记录」；统计 0/0/0/0；出现「这一天怎么样」「下次可以试试」和生成时间；按钮隐藏 | `10-report-completed.png` |
| 接口鉴权与入队 | `POST /reports/daily/generate` 需 Bearer 令牌，日志 `202 Accepted`；随后前端 `GET /reports/daily?date=2026-12-20 200` | —（日志核对） |
| worker 真实执行 | `开始生成日报 user=1 date=2026-12-20 planned=0 ...` → `日报已保存 user=1 date=2026-12-20 chars=62`（约 1s） | —（worker 日志） |

> 失败状态（worker 失败 / 队列不可用）本轮未在 App 内触发；`ReportPage` 对 `failed` 的「重试」按钮与后端的失败落库路径此前已有实现与测试，本次未重复构造故障。

---

## 场景 5：后端暂时不可达时错误清楚、恢复后可重新加载

**步骤**
1. `docker compose stop api` 模拟后端不可达（`/health` 无响应）。
2. 在 App 内切换页面触发读取，观察错误提示与恢复入口。
3. `docker compose start api` 恢复后点击「重试」。

**结果**：通过（本轮修复 3 处问题后复测）。

| 检查点 | 实际结果 | 截图 |
|---|---|---|
| 今日安排加载失败 | 约 10 秒后显示错误条「网络异常，无法连接后端服务，请确认后端已启动」+「重试」按钮（单行不折行） | `11-backend-down-error.png` |
| 每日总结加载失败 | 徽章变「加载失败」（不再误显示「未生成」），错误条与「重试」按钮可用 | `11b-report-backend-down.png` |
| 恢复后重试 | `api` 恢复后点「重试」，页面正常加载 4 条活动、统计为「2 已完成 / 2 待处理」（与后端数据一致） | `12-backend-recovered.png` |
| 冷启动时后端不可达 | 保留本地登录凭证，进入「暂时连不上服务」页（提示 + 重试 + 退出登录），不会被踢回登录页 | `14-boot-offline.png` |
| 恢复后直接继续 | 后端恢复后点「重试」，直接以原登录态进入「今日安排」，无需重新登录 | `15-offline-recovered.png` |

**本轮暴露并修复的问题**（详见下文「联调中发现并修复的问题」）：

- 错误等待长达 30 秒以上才失败（原实现无超时，等 TCP 超时）→ 前端请求 10 秒超时。
- 错误条里的「重试」被长文案挤成竖排两行 → 按钮固定不折行。
- 每日总结加载失败仍显示「未生成」且没有重试入口 → 改为「加载失败」+ 重试。
- 后端不可达时冷启动会清空本地令牌并回到登录页 → 新增离线态，保留凭证可重试。

---

## 场景 6：关闭 App 再打开，登录与持久化符合设计，数据仍从服务端读取

**步骤**
1. 保持登录状态；`adb shell am force-stop com.wenyu.ledger`。
2. 重新 `am start -n com.wenyu.ledger/.MainActivity`。
3. 检查页面与后端日志。

**结果**：通过。

| 检查点 | 实际结果 | 截图 |
|---|---|---|
| 登录态保持 | 重开直接进入应用（无登录页），显示「晚上好，温隅客」 | `13-reopen-loggedin.png` |
| 数据来自服务端 | 重开后页面统计为「4 当日计划 / 2 已完成 / 2 待处理」，包含本轮场景 2 完成的记录；后端日志出现 `GET /auth/me`、`GET /activities?date=2026-12-21`、`GET /activities/stats/weekly`、`GET /activities/settings` 均 200 | 同上 |

> 说明：重开时先 `GET /auth/me` 校验会话；只有 401 才清令牌回登录页，网络不通则进入离线态（场景 5）。

---

## 场景 7：不依赖 Live Reload / 开发服务器，使用包内前端资源启动

**结果**：通过（本项目未使用过 Live Reload，从第一次构建起就是包内资源）。

| 检查点 | 证据 |
|---|---|
| 没有配置 Live Reload / 远程地址 | `capacitor.config.ts` 中没有 `server.url`、`server.liveReload`；`android/app/src/main/assets/capacitor.config.json` 同样没有 |
| 前端产物已打进 APK | `unzip -l android/app/build/outputs/apk/debug/app-debug.apk` 包含 `assets/public/index.html`、`assets/public/assets/index-*.js`（与 `dist/` 同名哈希文件） |
| 本机没有开发服务器 | `netstat` 无 `:5173` / `:4173` 监听；App 运行时页面 URL 为 `https://localhost/`，由 Capacitor 本地资源服务提供 |
| 启动验证 | 场景 1、6 的冷启动均发生在无任何 Vite 开发进程时，页面正常渲染；包内地址由构建时环境变量决定（非运行时连接开发服务器） |

---

## 联调中发现并修复的问题

除板块 3 已记录的 6 类移动端适配问题外，本轮端到端联调新增 5 处修复：

| # | 现象 | 原因 | 修改 | 验证 |
|---|---|---|---|---|
| 1 | 后端不可达时页面要等 30 秒以上才报错，一直停在「正在读取…」 | `fetch` 没有超时，等底层 TCP 超时 | `src/api.ts`：`AbortController` + 10 秒主动中断，统一转成「网络异常…」提示 | 场景 5 计时约 10 秒出现错误；`tests/api.test.ts` 假时钟用例 |
| 2 | 错误提示条里的「重试」在窄屏被挤成「重/试」竖排 | `.alert` 是 flex，按钮默认可收缩、文字可换行 | `src/index.css`：`.alert > .button { flex: 0 0 auto; white-space: nowrap }`，文案 `min-width: 0` | `11-backend-down-error.png`；样式守卫测试 |
| 3 | 每日总结读取失败时徽章仍显示「未生成」，且没有重试入口 | 失败态只渲染了一行错误文字，徽章仍按 `report?.status ?? 'not_generated'` 推导 | `src/ReportPage.tsx`：失败时徽章「加载失败」、隐藏「生成」、错误条加重试按钮；对应 `.report__error` 样式 | `11b-report-backend-down.png`；`tests/ReportPage.test.tsx` |
| 4 | 后端不通时冷启动 App 会清空本地 token 并回登录页，恢复后要重新登录 | 启动校验 `fetchMe()` 对所有异常一律 `clearToken()` | `src/App.tsx`：仅 401 清凭证；网络异常/5xx 进入「暂时连不上服务」离线页，保留凭证，可重试或主动退出 | `14-boot-offline.png`、`15-offline-recovered.png` |
| 5 | 密码输错时登录页提示「登录已失效，请重新登录」 | 全局 401 拦截覆盖了 `/auth/login` 自身的 401 语义 | `src/api.ts`：登录/注册接口的 401 保留后端原文「账号或密码错误」，不触发失效处理 | `tests/api.test.ts`、`tests/LoginPage.test.tsx` |

## 前端自动化测试（`pnpm test`）

新增 vitest + jsdom + Testing Library 测试（22 条，全部通过），测试文件在 `tests/`：

| 文件 | 覆盖内容 |
|---|---|
| `tests/LoginPage.test.tsx` | 空提交校验、注册模式四类校验、登录成功保存令牌并进入、密码错误提示后端原文、网络异常后按钮恢复可用 |
| `tests/api.test.ts` | 地址配置（缺省/去尾斜杠/Android 地址）、登录请求格式、Authorization 头、网络异常文案、10 秒超时中断、401 清凭证并通知、登录 401 不被改写、后端错误信息透传 |
| `tests/ReportPage.test.tsx` | 后端不可达时显示「加载失败」+ 错误文案 + 重试按钮，重试成功后恢复「未生成」正常态 |
| `tests/mobile-layout.test.ts` | 移动端样式守卫：`viewport-fit=cover`、`100dvh` + `margin-block:auto`、四边安全区、5 等分导航网格、`text-size-adjust`、重试按钮不折行 |

命令：`pnpm test`（需先 `pnpm install`，本机在 `ledger-frontend:local` 容器内执行），结果 `Test Files 4 passed / Tests 22 passed`；`pnpm lint` 0 errors。

## 未测 / 已知限制

- AI 助手抽屉输入框的键盘遮挡：本地未启动 Agent runtime，输入框处于禁用态，无法聚焦弹键盘；抽屉静态布局已在板块 3 验证。
- 模拟器上的软键盘：模拟器为硬件键盘模式，未弹出；键盘相关验证均在真机完成。
- 每日总结「生成失败」状态：本轮在 App 内只走了「已排队 → 成功（无活动记录）」，未实机触发失败分支（前端重试按钮与后端失败落库此前已有实现）。
- 大屏只覆盖到 411×914dp 的模拟器，未在平板 / 折叠屏真机验证。
- 应用发布签名、上架、原生插件开发不在本次范围。
- 错误条内「重试」按钮实际高度 32px（视觉紧凑），低于 44px 触控建议值；已记录为已知项，未在本次改动范围内扩大。
