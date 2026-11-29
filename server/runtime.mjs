/**
 * CopilotKit Runtime（独立 Node 进程）。
 *
 * 作用：浏览器不能直接连后端的 AG-UI 端点，需要一个 Runtime 做协议转换与代理。
 *   React 前端 -> 本进程 /api/copilotkit -> 后端 POST /agent（FastAPI + Agent Framework）
 *
 * 认证：这里不保存任何凭证。每次请求到达时，从请求头取 Authorization，原样放进
 * HttpAgent 的 headers 转给后端；后端仍是唯一做鉴权的地方（未登录返回 401）。
 * 同时在转发前先校验一次令牌，未登录的请求直接 401 返回，不建立事件流。
 *
 * 启动：node server/runtime.mjs
 * 环境变量：
 *   AGENT_BACKEND_URL     后端地址，默认 http://localhost:8000
 *   COPILOT_RUNTIME_PORT  本进程端口，默认 3001
 */

import { createServer } from 'node:http'

// 练习项目不需要匿名使用统计；必须在加载 CopilotKit 之前设置才生效
process.env.COPILOTKIT_TELEMETRY_DISABLED ??= 'true'

const { CopilotRuntime } = await import('@copilotkit/runtime/v2')
const { createCopilotNodeListener } = await import('@copilotkit/runtime/v2/node')
const { HttpAgent } = await import('@ag-ui/client')

const PORT = Number(process.env.COPILOT_RUNTIME_PORT ?? 3001)
const BACKEND_URL = (process.env.AGENT_BACKEND_URL ?? 'http://localhost:8000').replace(/\/$/, '')
const BASE_PATH = '/api/copilotkit'
/** 必须与后端 Agent 的 name 一致，前端用同一个标识发起对话 */
const AGENT_ID = 'sedentary_assistant'

const runtime = new CopilotRuntime({
  // 工厂函数：每个请求单独建一个 HttpAgent，Authorization 跟着本次请求走，
  // 不在进程里缓存令牌，也不会串到别的用户
  agents: ({ request }) => {
    const authorization = request.headers.get('authorization')
    return {
      [AGENT_ID]: new HttpAgent({
        url: `${BACKEND_URL}/agent`,
        headers: authorization ? { Authorization: authorization } : {},
      }),
    }
  },
})

const listener = createCopilotNodeListener({
  runtime,
  basePath: BASE_PATH,
  cors: true,
  activateChannels: false,
})

/** 用第二天的 /auth/me 校验令牌，避免带着失效凭证去建立事件流 */
async function isTokenValid(authorization) {
  if (!authorization) return false
  try {
    const response = await fetch(`${BACKEND_URL}/auth/me`, { headers: { Authorization: authorization } })
    return response.ok
  } catch {
    // 后端没启动或网络异常：交给下面的转发去报错，不在这里伪装成 401
    return true
  }
}

function sendJson(response, status, payload) {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
  response.end(JSON.stringify(payload))
}

const server = createServer(async (request, response) => {
  const path = request.url ?? '/'

  if (!path.startsWith(BASE_PATH)) {
    sendJson(response, 404, { detail: 'Not Found' })
    return
  }

  // 只有真正要发起对话的 POST 才校验；GET /info 之类的探测请求放行
  if (request.method === 'POST') {
    if (!(await isTokenValid(request.headers.authorization))) {
      sendJson(response, 401, { detail: '未登录或登录已失效' })
      return
    }
  }

  listener(request, response)
})

server.listen(PORT, '0.0.0.0', () => {
  console.log(`CopilotKit Runtime listening on http://0.0.0.0:${PORT}${BASE_PATH} -> ${BACKEND_URL}/agent`)
})
