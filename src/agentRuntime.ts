/**
 * Agent Runtime 地址解析与连接探测。
 *
 * - Web：默认走同源 /api/copilotkit，由 Vite 代理到本地 3001 端口的 Runtime；
 * - Android：App 内没有 Vite 代理，构建时用 VITE_RUNTIME_URL 指向电脑上运行的 Runtime。
 *
 * 连接前先探测 /info：Runtime 关掉或地址写错时尽早给出明确错误，
 * 而不是让输入框一直停在「正在连接助手…」；同时校验响应确实是 Runtime 的
 * JSON（避免代理/网关返回 200 + HTML 被当成连接成功）。
 */

/** 与后端 Agent 的 name 保持一致 */
export const AGENT_ID = 'sedentary_assistant'

export function resolveRuntimeUrl(raw: string | undefined): string {
  const value = (raw ?? '').trim().replace(/\/+$/, '')
  return value || '/api/copilotkit'
}

export const AGENT_RUNTIME_URL = resolveRuntimeUrl(import.meta.env.VITE_RUNTIME_URL)

// Runtime 不可达时底层 TCP 可能要拖很久，主动超时，让页面尽快显示错误与重试入口
const PROBE_TIMEOUT_MS = 6000

export type RuntimeFailure = 'unreachable' | 'invalid'

export type RuntimeProbeResult = { ok: true } | { ok: false; reason: RuntimeFailure }

/** /info 至少要有版本号和本项目注册的 Agent，缺一个都不算有效的 Runtime */
export function isRuntimeInfo(payload: unknown): boolean {
  if (!payload || typeof payload !== 'object') return false
  const { version, agents } = payload as { version?: unknown; agents?: unknown }
  if (typeof version !== 'string' || !agents || typeof agents !== 'object') return false
  return AGENT_ID in (agents as Record<string, unknown>)
}

export async function probeAgentRuntime(
  runtimeUrl: string = AGENT_RUNTIME_URL,
  timeoutMs: number = PROBE_TIMEOUT_MS,
  fetcher: typeof fetch = fetch,
): Promise<RuntimeProbeResult> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetcher(`${runtimeUrl}/info`, { signal: controller.signal })
    if (!response.ok) return { ok: false, reason: 'unreachable' }
    const contentType = response.headers.get('content-type') ?? ''
    if (!contentType.toLowerCase().includes('application/json')) return { ok: false, reason: 'invalid' }
    let payload: unknown
    try {
      payload = await response.json()
    } catch {
      return { ok: false, reason: 'invalid' }
    }
    return isRuntimeInfo(payload) ? { ok: true } : { ok: false, reason: 'invalid' }
  } catch {
    return { ok: false, reason: 'unreachable' }
  } finally {
    clearTimeout(timer)
  }
}

/** 连接失败时给用户看的明确提示：不暴露地址、堆栈等实现细节 */
export function runtimeFailureMessage(reason: RuntimeFailure): string {
  return reason === 'invalid'
    ? '助手服务返回异常，请检查 Runtime 地址配置后重试'
    : '无法连接助手服务，请确认 Runtime 已启动、网络可达后重试'
}
