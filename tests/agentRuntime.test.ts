import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  isRuntimeInfo,
  probeAgentRuntime,
  resolveRuntimeUrl,
  runtimeFailureMessage,
} from '../src/agentRuntime'

function jsonResponse(body: unknown, status = 200, contentType = 'application/json'): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name: string) => (name.toLowerCase() === 'content-type' ? contentType : null) },
    json: async () => body,
  } as unknown as Response
}

const runtimeInfo = {
  version: '1.89.0',
  agents: { sedentary_assistant: { name: 'sedentary_assistant', description: '' } },
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('agentRuntime 地址解析', () => {
  it('未配置时回退到同源 /api/copilotkit', () => {
    expect(resolveRuntimeUrl(undefined)).toBe('/api/copilotkit')
    expect(resolveRuntimeUrl('   ')).toBe('/api/copilotkit')
  })

  it('去掉末尾斜杠，保留完整地址', () => {
    expect(resolveRuntimeUrl('http://192.168.1.10:3001/api/copilotkit/')).toBe(
      'http://192.168.1.10:3001/api/copilotkit',
    )
    expect(resolveRuntimeUrl('/api/copilotkit')).toBe('/api/copilotkit')
  })
})

describe('Runtime 连接探测', () => {
  it('返回带本项目 Agent 的 JSON 才算连接成功', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(runtimeInfo))
    await expect(probeAgentRuntime('http://host:3001/api/copilotkit', 1000, fetchMock)).resolves.toEqual({
      ok: true,
    })
    expect(fetchMock).toHaveBeenCalledWith(
      'http://host:3001/api/copilotkit/info',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    )
  })

  it('200 + text/html 不能当成功（代理或错误地址返回页面）', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse('<html></html>', 200, 'text/html'))
    await expect(probeAgentRuntime('/api/copilotkit', 1000, fetchMock)).resolves.toEqual({
      ok: false,
      reason: 'invalid',
    })
  })

  it('JSON 里没有目标 Agent 也算无效', async () => {
    expect(isRuntimeInfo({ version: '1.0.0', agents: { other: {} } })).toBe(false)
    expect(isRuntimeInfo({ agents: runtimeInfo.agents })).toBe(false)
    expect(isRuntimeInfo(null)).toBe(false)

    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ version: '1.0.0', agents: {} }))
    await expect(probeAgentRuntime('/api/copilotkit', 1000, fetchMock)).resolves.toEqual({
      ok: false,
      reason: 'invalid',
    })
  })

  it('非 2xx 或网络失败都算不可达', async () => {
    const notFound = vi.fn().mockResolvedValue(jsonResponse({ detail: 'Not Found' }, 404))
    await expect(probeAgentRuntime('/api/copilotkit', 1000, notFound)).resolves.toEqual({
      ok: false,
      reason: 'unreachable',
    })

    const networkError = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(probeAgentRuntime('/api/copilotkit', 1000, networkError)).resolves.toEqual({
      ok: false,
      reason: 'unreachable',
    })
  })

  it('超时未响应时主动中止并返回不可达', async () => {
    const slowFetch = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
        }),
    )
    await expect(probeAgentRuntime('/api/copilotkit', 20, slowFetch as unknown as typeof fetch)).resolves.toEqual({
      ok: false,
      reason: 'unreachable',
    })
  })

  it('失败提示区分不可达与返回异常', () => {
    expect(runtimeFailureMessage('unreachable')).toContain('无法连接助手服务')
    expect(runtimeFailureMessage('invalid')).toContain('Runtime 地址')
  })
})
