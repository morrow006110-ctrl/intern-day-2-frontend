import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import LoginPage from '../src/LoginPage'

function typeInto(name: string, value: string) {
  const input = document.querySelector(`input[name="${name}"]`) as HTMLInputElement
  fireEvent.change(input, { target: { value } })
}

function submitForm() {
  fireEvent.submit(document.querySelector('form') as HTMLFormElement)
}

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response
}

describe('LoginPage 表单', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('账号或密码为空时本地提示，不发起请求', () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    render(<LoginPage onSuccess={() => {}} />)

    submitForm()

    expect(screen.getByRole('alert').textContent).toBe('请输入账号和密码')
    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('注册模式依次校验账号长度、空格、密码长度和两次密码一致', () => {
    vi.stubGlobal('fetch', vi.fn())
    render(<LoginPage onSuccess={() => {}} />)
    fireEvent.click(screen.getByRole('button', { name: '注册一个' }))
    expect(screen.getByText('创建账号')).toBeTruthy()

    typeInto('username', 'ab')
    typeInto('password', '123456')
    typeInto('confirm', '123456')
    submitForm()
    expect(screen.getByRole('alert').textContent).toBe('账号至少 3 个字符')

    typeInto('username', 'de mo')
    submitForm()
    expect(screen.getByRole('alert').textContent).toBe('账号不能包含空格')

    typeInto('username', 'demo1')
    typeInto('password', '123')
    typeInto('confirm', '123')
    submitForm()
    expect(screen.getByRole('alert').textContent).toBe('密码至少 6 位')

    typeInto('password', '123456')
    typeInto('confirm', '654321')
    submitForm()
    expect(screen.getByRole('alert').textContent).toBe('两次输入的密码不一致')
  })

  it('登录成功后保存令牌并进入应用', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(jsonResponse({ token: 'tok-1', user: { id: 1, username: 'demo', display_name: '温隅客' } }))
    vi.stubGlobal('fetch', fetchMock)
    const onSuccess = vi.fn()
    render(<LoginPage onSuccess={onSuccess} />)

    typeInto('username', 'demo')
    typeInto('password', 'secret')
    submitForm()

    await waitFor(() => expect(onSuccess).toHaveBeenCalledTimes(1))
    expect(localStorage.getItem('ledger.token')).toBe('tok-1')
    expect(onSuccess.mock.calls[0][0]).toMatchObject({ username: 'demo' })
  })

  it('密码错误时显示服务端返回的原因，而不是「登录已失效」', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse({ detail: '账号或密码错误' }, 401)),
    )
    const onSuccess = vi.fn()
    render(<LoginPage onSuccess={onSuccess} />)

    typeInto('username', 'demo')
    typeInto('password', 'wrong')
    submitForm()

    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('账号或密码错误'))
    expect(onSuccess).not.toHaveBeenCalled()
    expect(localStorage.getItem('ledger.token')).toBeNull()
  })

  it('网络异常时提示检查后端，登录按钮恢复可用', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    render(<LoginPage onSuccess={() => {}} />)

    typeInto('username', 'demo')
    typeInto('password', 'secret')
    submitForm()

    await waitFor(() =>
      expect(screen.getByRole('alert').textContent).toBe('网络异常，无法连接后端服务，请确认后端已启动'),
    )
    const submit = screen.getByRole('button', { name: '登录' }) as HTMLButtonElement
    expect(submit.disabled).toBe(false)
  })
})
