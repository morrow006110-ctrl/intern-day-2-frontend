# Android 真机移动端适配记录（第二周第二天 · 板块 3）

> 对应任务书第五节「移动端适配与修复」。这里记录在 Android 真机上复现的问题、原因、修改点与验证结果。
> 截图见 `docs/screenshots/day-7-mobile/`（`before-*` 为修复前，`after-*` 为修复后）。

## 验证设备

| 设备 | 系统 | 分辨率 / 密度 | CSS 视口 | 备注 |
|---|---|---|---|---|
| Xiaomi 14（23127PN0CC） | Android 15（API 35） | 1200×2670 @480dpi | 400×852dp（dpr 3） | 系统字体缩放 1.25；手势导航；`edge-to-edge` 生效 |
| Android Emulator：Medium_Phone_API_37.0 | Android 17（API 37） | 412×915dp 左右 | — | 用于补足较大屏尺寸的验证（见下文） |

联调链路：App（WebView，源 `https://localhost`）→ 局域网 `http://<电脑 WLAN IP>:8001`（电脑 WLAN 地址由本地 `.env.android.local` 注入，Docker 映射 `8001→8000`）→ `localhost` 上 debug 变体 `usesCleartextTraffic=true` + Capacitor `allowMixedContent`（仅本地联调，见 `.env.android.local` 与 `capacitor.config.ts`）。

---

## 问题 1：软键盘弹出后遮住登录卡片底部，「注册一个」点不到

**现象**
- 登录页聚焦「账号 / 密码」后软键盘弹出，卡片底部「还没有账号？注册一个」被键盘盖住；切到注册模式（三个输入框）时，确认密码和「注册并进入」更不可见。
- 键盘收起后页面恢复居中。

**复现步骤**
1. 打开 App 到登录页（`before-01-login-keyboard-covered.png`）。
2. 点账号输入框，键盘弹出。
3. 卡片整体被键盘截断，底部链接不可见且页面上滑不动（页面内容居中、上下溢出被裁）。

**原因**
- `src/index.css` 里 `.page--centered` 用 `min-height: 100vh` + `justify-content: center` 做垂直居中。
- Android WebView 在软键盘弹出时会把布局视口压矮（本机 `innerHeight` 从 852 → 533），但 `justify-content: center` 在内容比视口高时会向上溢出，溢出的部分既看不到也滚不回去。
- 与桌面浏览器不同：手机上没有「窗口可以随便长高」的余地，视口是会被键盘动态压矮的。

**修改**
- `src/index.css`：`.page--centered` 去掉 `justify-content: center`，改为 `justify-content: flex-start` + `align-items: center`，并让直接子元素 `margin-block: auto` —— 放得下时垂直居中，放不下（视口矮了）时从顶部开始、整页可滚动。
- 同步用 `100dvh` 与 `env(safe-area-inset-*)` 包住上下 padding（见问题 5）。

**验证**
- 账号聚焦、键盘弹出后：卡片顶部对齐可视区顶部，登录按钮完整可见（`after-01-login-keyboard-account.png`，视口 533，提交按钮 bottom 496）；页面上滑后「注册一个」完整可见（`docs/screenshots/day-7-e2e/04-login-keyboard-scrolled.png`）。
- 注册模式：页面可滚动到底，三个输入框、错误提示、提交按钮都能滚到可见（`after-02-login-register-scrolled.png`）。
- 空提交触发校验错误后，键盘自动收起（点按钮失焦），错误提示和按钮都在正常视口内（`after-03-login-error-visible.png`）。

**是否依赖特殊设置**：仅依赖 WebView 跟随软键盘 resize 的默认行为（本机 `adjustResize` 生效，`innerHeight` 会变化）。

---

## 问题 2：窄屏顶栏文字全部折行、导航横滑才能看到 5 项中的 1 项

**现象**（`before-02-today-header-wrapped.png`）
- 「温隅工作台」折成两行；「AI 助手」「退出登录」文字折行、按钮被撑到 59px 高。
- 导航条横排溢出：400dp 屏宽下只完整看到「今日安排」，**「时段设置」被裁一半，本周统计 / 每日总结 / 记账本要横滑**才能看到，且没有滚动提示。
- 横屏同样横滑（`before-03-landscape-nav-scroll.png`），且能看到横向滚动条。

**原因**
- `≤900px` 媒体查询把侧栏压成一条横向工具栏：`flex-direction: row` + `overflow-x: auto`，所有按钮 `white-space: normal`。
- 5 个导航项 + 品牌 + 2 个操作按钮在 400dp 宽度里根本排不下。
- 系统字体缩放 1.25 时 WebView 文本被放大，折行更严重（实测名称渲染成 20px）。

**修改**
- `src/index.css`：
  - `≤900px` 的 `.sidebar` 改为 **CSS Grid 两行**：第一行「品牌（`minmax(0,1fr)`，可省略）」+「操作按钮（auto）」；第二行 `.sidebar__nav` 用 `grid-template-columns: repeat(5, minmax(0,1fr))` 五项等分，导航项改成图标在上、文字在下（高约 49px，可点面积 44px 以上）。
  - `.sidebar__ghost`（AI 助手 / 退出登录）`white-space: nowrap`、`min-height: 44px`、靠右放置。
  - `.sidebar__name` 窄屏 16px、单行省略。
  - `html { -webkit-text-size-adjust: 100%; text-size-adjust: 100% }` 关闭 WebView 的字体自动放大（系统字体缩放 1.25 下仍按设定字号渲染）。
- 不改变 >900px 的桌面布局。

**验证**
- 竖屏（`after-04-today-header.png`）：品牌、两个操作按钮、五个导航项全部单行完整可见，无横向滚动；顶栏高 122px（修复前 168px）。
- 横屏（`after-10-landscape.png`）：同为两行顶栏，5 项等分，全部可见。
- 其余页面同顶栏正常：时段设置 / 本周统计 / 每日总结 / 记账本（`after-06-*` ~ `after-09-*`）。

---

## 问题 3：页面滚动时顶栏跟着滚走

**现象**：修复前在手机上下滑看列表，顶栏（品牌、导航、AI 助手、退出登录）随整页滚出屏幕，要切页或退出必须滑回顶部。

**原因**：`≤900px` 下 `.main { overflow-y: visible }`，整页滚动；侧栏不在滚动容器外固定。

**修改**
- `src/index.css`：`≤900px` 下 `.shell { height: 100dvh }`、`.shell__window { height: 100%; min-height: 0; grid-template-rows: auto auto minmax(0, 1fr) }`（顶栏 / 侧栏 / 内容三行），`.main { min-height: 0; overflow-y: auto; overscroll-behavior: contain }` —— 只有内容区滚动。
- `src/App.tsx`：切页时把 `.main` 的 `scrollTop` 归零，避免带着上一页的滚动位置。

**验证**
- 滚到今日安排底部（`after-05-today-scrolled-header-fixed.png`）：顶栏保持固定，4 个活动操作按钮（高 44px）可点。
- 切到其他 page 后 `main.scrollTop === 0`。

---

## 问题 4：触屏点击目标偏小

**现象**：活动操作「完成 / 推迟 / 今天不方便」原高 32px、日期切换按钮 32px，手指点击容易误触。

**修改**（`≤900px` 生效，桌面不变）
- `.button--small { min-height: 44px; padding: 8px 14px }`
- `.report__step { width: 44px; height: 44px }`
- `.sidebar__ghost { min-height: 44px }`
- `.login-switch__link` 左右/上下加 padding 并用负 margin 抵消，命中区变大约 44px 高。

**验证**：`after-05-today-scrolled-header-fixed.png`（活动按钮 44px）、`after-08-report.png`（日期切换圆按钮 44px）。

---

## 问题 5：安全区与 `viewport-fit=cover`

**现象与检查**：WebView 从状态栏下方开始（`screenY=116px≈38.7dp`），底部延伸到屏幕底；实测 `env(safe-area-inset-top/bottom/left/right)` 在该 WebView 中均为 `0px`（状态栏由原生窗口让出，手势导航条没有作为 CSS inset 暴露）。

**修改**
- `index.html`：`viewport-fit=cover`。
- `src/index.css`：`.shell` padding 用 `max(12px, env(safe-area-inset-*))`；`.page--centered` 上下 padding 用 `max(24px, env(safe-area-inset-*))`。
- 不写固定像素刘海补丁；本机实测 env 为 0，所以保留 `max()` 让有 inset 的设备自动生效。

**验证**：本机 `env()` 全为 0，未观察到状态栏/手势条遮挡内容（内容底部留白 30px，与手势提示条不重叠）；`viewport-fit=cover` 后 WebView 视口与 inset 均无变化。如果在支持 `env()` 的 WebView/机型上运行，会自动按 inset 加 padding。

---

## 问题 6：Android 返回键在二级页面直接退出 App

**现象**：在「每日总结」等页面按系统返回键，App 直接退到后台（回到系统上一个 Activity），而不是回到「今日安排」；抽屉打开时按返回也会退出 App。

**原因**：React 里只有 `nav` 状态切换，没有接入 Android 返回键；原生默认 `finish` 当前 Activity。

**修改**
- 新依赖：`@capacitor/app@^8`（8.1.2，Capacitor 官方插件，`package.json` / `pnpm-lock.yaml` 已更新，`cap sync` 自动接入 `capacitor-app` 模块）。
- `src/App.tsx`：仅在原生平台（`Capacitor.isNativePlatform()`）监听 `backButton`：
  1. 抽屉打开 → 关闭抽屉；
  2. `nav !== 'today'` → 切回「今日安排」；
  3. 其余（今日安排 / 登录页）→ `exitApp()`。

**验证**
- 每日总结页按返回 → 回到今日安排，App 仍在前台。
- 抽屉打开按返回 → 抽屉关闭。
- 今日安排页按返回 → 退出 App（正常预期）。
- 退出后重新打开 App：不需要重新登录，直接进入今日安排（登录态持久化，`fetchMe` 校验通过）。

---

## 模拟器验证（较大屏 411×914dp）

- 模拟器：`Medium_Phone_API_37.0`，API 37，1080×2400 @420dpi → **411×914dp（dpr 2.625）**，手势导航。
- 安装同一份 Debug APK；`<电脑 WLAN IP>:8001` 从模拟器 NAT 网络可直连。
- 结果：
  - 冷启动 → 校验登录态（首帧「正在校验登录状态…」）→ 登录页正常居中（`after-15-emulator-login.png`）。
  - demo 账号登录成功，进入「今日安排」（`after-12-emulator-today.png`）；顶栏高 118px，品牌、操作按钮、五个导航项全部单行。
  - 「每日总结」可滚（scrollHeight 747 > clientHeight 701），滚动后顶栏 top 保持不变（`after-13-emulator-report.png`）。
  - 横屏 `914×411dp`：宽度 > 900，命中桌面两列布局，侧栏完整显示（`after-14-emulator-landscape.png`）。
- 模拟器软键盘未弹出（AVD 硬件键盘模式），键盘相关验证仅在真机完成。

## 未测 / 已知限制

- **AI 助手对话输入框的键盘遮挡未验证**：本地没有启动 Agent runtime，输入框一直处于「正在连接助手…」禁用状态（`disabled={!isReady}`），无法聚焦弹键盘。抽屉本身布局已确认（`after-11-agent-drawer.png`），等 runtime 可用后补测。
- 系统字体缩放 1.25 下，页面字号整体较设计稿放大 25%（WebView 遵循系统字体大小），已确认布局不折行、不溢出；如后续希望固定字号可在原生侧调 `WebSettings.setTextZoom`，本次未改。
- 桌面（>900px）布局未变，所有移动端改动都在 `≤900px` 媒体查询或安全区变量中。

---

## 复现与构建命令

```bash
# 1) 前端依赖与构建（本机 pnpm 版本与容器不一致时在容器内执行）
pnpm build:android            # tsc -b && vite build --mode android（读取 .env.android.local）

# 2) 同步到 Android 工程（会带上 @capacitor/app 插件）
pnpm exec cap sync android

# 3) 构建 Debug APK
cd android && ./gradlew assembleDebug

# 4) 安装到真机
adb install -r android/app/build/outputs/apk/debug/app-debug.apk
```

本机联调临时文件（**不提交**）：`.env.android.local`（后端地址）、`ledger-backend/compose.override.yaml`（端口 8001）、`ledger-backend/.env` 的 CORS 项；Debug 变体另有 `android/app/src/debug/AndroidManifest.xml` 的 `usesCleartextTraffic=true`。
