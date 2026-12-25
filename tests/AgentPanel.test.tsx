import type { ReactNode } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const probeMock = vi.fn()

vi.mock('../src/agentRuntime', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/agentRuntime')>()
  return {
    ...actual,
    probeAgentRuntime: (...args: unknown[]) => probeMock(...args),
  }
})

vi.mock('@copilotkit/react-core/v2', () => ({
  CopilotKitProvider: ({ children }: { children: ReactNode }) => <div data-testid="provider">{children}</div>,
  useAgent: () => ({
    agent: {
      messages: [],
      isRunning: false,
      subscribe: () => ({ unsubscribe: () => {} }),
      addMessage: () => {},
      runAgent: async () => {},
      abortRun: () => {},
      setMessages: () => {},
    },
    isReady: true,
  }),
}))

import AgentPanel from '../src/AgentPanel'

const user = { id: 1, username: 'demo', display_name: '演示用户' }

afterEach(() => {
  cleanup()
  probeMock.mockReset()
})

describe('AgentPanel Runtime 连接状态', () => {
  it('Runtime 连不上时显示明确错误与重试，而不是停在加载中', async () => {
    probeMock.mockResolvedValueOnce({ ok: false, reason: 'unreachable' })
    render(<AgentPanel open onClose={() => {}} user={user} />)

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('无法连接助手服务')
    expect(screen.getByRole('button', { name: '重试连接' })).toBeTruthy()
    expect(screen.queryByTestId('provider')).toBeNull()
    expect(screen.queryByLabelText('问题输入')).toBeNull()
  })

  it('返回内容不是有效 Runtime 时提示地址配置问题', async () => {
    probeMock.mockResolvedValueOnce({ ok: false, reason: 'invalid' })
    render(<AgentPanel open onClose={() => {}} user={user} />)

    expect((await screen.findByRole('alert')).textContent).toContain('Runtime 地址')
  })

  it('点击重试连接成功后进入对话界面', async () => {
    probeMock.mockResolvedValueOnce({ ok: false, reason: 'unreachable' })
    probeMock.mockResolvedValueOnce({ ok: true })
    render(<AgentPanel open onClose={() => {}} user={user} />)

    const retry = await screen.findByRole('button', { name: '重试连接' })
    fireEvent.click(retry)

    await waitFor(() => expect(screen.queryByTestId('provider')).toBeTruthy())
    expect((screen.getByLabelText('问题输入') as HTMLTextAreaElement).placeholder).toBe('输入问题，回车发送')
  })
})
