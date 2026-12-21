import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import ReportPage from '../src/ReportPage'

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response
}

describe('ReportPage 加载失败与恢复', () => {
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it('后端不可达时标记「加载失败」并给出重试入口，重试成功后恢复为正常状态', async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(jsonResponse({ date: '2026-12-20', status: 'not_generated' }))
    vi.stubGlobal('fetch', fetchMock)

    render(<ReportPage />)

    expect(await screen.findByText('网络异常，无法连接后端服务，请确认后端已启动')).toBeTruthy()
    expect(screen.getByText('加载失败')).toBeTruthy()
    expect(screen.queryByText('未生成')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: '重试' }))

    expect(await screen.findByText(/这一天还没有生成日报/)).toBeTruthy()
    expect(screen.getByText('未生成')).toBeTruthy()
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
})
