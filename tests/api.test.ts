import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  fetchMe,
  getToken,
  login,
  resolveApiBaseUrl,
  saveToken,
  setUnauthorizedHandler,
} from '../src/api'

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response
}

describe('resolveApiBaseUrl', () => {
  it('缺省回退到本机 8000', () => {
    expect(resolveApiBaseUrl(undefined)).toBe('http://localhost:8000')
  })

  it('去掉结尾斜杠，避免拼出双斜杠路径', () => {
    expect(resolveApiBaseUrl('http://192.168.50.182:8001/')).toBe('http://192.168.50.182:8001')
  })

  it('Android 联调地址原样生效', () => {
    expect(resolveApiBaseUrl('http://192.168.50.182:8001')).toBe('http://192.168.50.182:8001')
  })
})

describe('request 封装', () => {
  beforeEach(() => {
    localStorage.clear()
    setUnauthorizedHandler(null)
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
    setUnauthorizedHandler(null)
  })

  it('登录请求发往 /auth/login，JSON 提交账号密码', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ token: 't', user: { id: 1, username: 'demo', display_name: '温隅客' } }))
    vi.stubGlobal('fetch', fetchMock)

    const result = await login('demo', 'secret')

    expect(result.token).toBe('t')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).toMatch(/\/auth\/login$/)
    expect(init.method).toBe('POST')
    expect(init.body).toBe(JSON.stringify({ username: 'demo', password: 'secret' }))
  })

  it('有登录凭证时自动带 Authorization 头', async () => {
    saveToken('abc123')
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ id: 1, username: 'demo', display_name: '温隅客' }))
    vi.stubGlobal('fetch', fetchMock)

    await fetchMe()

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect((init.headers as Headers).get('Authorization')).toBe('Bearer abc123')
  })

  it('网络失败时抛出统一的网络异常提示', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))

    await expect(fetchMe()).rejects.toMatchObject({
      status: 0,
      message: '网络异常，无法连接后端服务，请确认后端已启动',
    })
  })

  it('请求 10 秒未完成会主动中断并提示网络异常', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn(
      (_url: string, init: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init.signal?.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')))
        }),
    )
    vi.stubGlobal('fetch', fetchMock)

    const pending = fetchMe()
    const assertion = expect(pending).rejects.toMatchObject({
      status: 0,
      message: '网络异常，无法连接后端服务，请确认后端已启动',
    })
    await vi.advanceTimersByTimeAsync(10_000)
    await assertion
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('401 时清空本地凭证并通知上层回登录页', async () => {
    saveToken('expired')
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse({ detail: '未登录' }, 401)))

    await expect(fetchMe()).rejects.toMatchObject({ status: 401 })

    expect(getToken()).toBeNull()
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('登录密码错误时保留后端的「账号或密码错误」，不按登录失效处理', async () => {
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse({ detail: '账号或密码错误' }, 401)),
    )

    await expect(login('demo', 'wrong')).rejects.toMatchObject({
      status: 401,
      message: '账号或密码错误',
    })
    expect(handler).not.toHaveBeenCalled()
  })

  it('服务端业务错误保留后端给出的原因', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(
        jsonResponse(
          { detail: [{ loc: ['body', 'username'], msg: 'String should have at least 3 characters' }] },
          400,
        ),
      ),
    )

    await expect(login('ab', 'secret')).rejects.toMatchObject({
      status: 400,
      message: 'username：String should have at least 3 characters',
    })
  })
})
