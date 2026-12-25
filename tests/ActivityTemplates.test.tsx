import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import ActivityTemplates from '../src/ActivityTemplates'
import type { ActivityTemplate } from '../src/api'

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response
}

const TEMPLATE: ActivityTemplate = {
  id: 7,
  title: '接水休息',
  description: '起身去接一杯水，顺便活动肩背。',
  suggested_duration_minutes: 5,
  archived_at: null,
  created_at: '2026-12-25 10:00:00',
  updated_at: '2026-12-25 10:00:00',
}

type Call = { url: string; method: string; body: Record<string, unknown> | null }

function stubFetch(routes: Record<string, (call: Call) => Response>) {
  const calls: Call[] = []
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input)
    const method = (init?.method ?? 'GET').toUpperCase()
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : null
    const call = { url, method, body }
    calls.push(call)
    const key = `${method} ${new URL(url).pathname}`
    const handler = routes[key]
    if (!handler) throw new Error(`unexpected request: ${key}`)
    return handler(call)
  })
  vi.stubGlobal('fetch', fetchMock)
  return { fetchMock, calls }
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('我的活动', () => {
  it('加载并展示自己的模板与建议时长', async () => {
    stubFetch({
      'GET /activity-templates': () => jsonResponse({ items: [TEMPLATE], total: 1 }),
    })

    render(<ActivityTemplates date="2026-12-25" onCreated={vi.fn()} />)

    expect(await screen.findByText('接水休息')).toBeTruthy()
    expect(screen.getByText('起身去接一杯水，顺便活动肩背。')).toBeTruthy()
    expect(screen.getByText('建议约 5 分钟')).toBeTruthy()
  })

  it('新增模板：空值与非法时长被拦截，合法内容提交给后端并插入列表', async () => {
    const created: ActivityTemplate = {
      ...TEMPLATE,
      id: 8,
      title: '午间走动',
      description: '吃完午饭走一圈。',
      suggested_duration_minutes: 8,
    }
    const { calls } = stubFetch({
      'GET /activity-templates': () => jsonResponse({ items: [], total: 0 }),
      'POST /activity-templates': () => jsonResponse(created, 201),
    })

    render(<ActivityTemplates date="2026-12-25" onCreated={vi.fn()} />)
    await screen.findByText(/还没有常用活动/)

    fireEvent.click(screen.getByRole('button', { name: '新增活动' }))
    fireEvent.click(screen.getByRole('button', { name: '保存' }))
    expect(screen.getByText('请填写活动名称')).toBeTruthy()

    fireEvent.change(screen.getByLabelText('活动名称'), { target: { value: '  午间走动  ' } })
    fireEvent.change(screen.getByLabelText('简短说明（可留空）'), { target: { value: '吃完午饭走一圈。' } })
    fireEvent.change(screen.getByLabelText('建议时长（分钟，可留空）'), { target: { value: '0' } })
    fireEvent.click(screen.getByRole('button', { name: '保存' }))
    expect(screen.getByText('建议时长请填 1 到 480 之间的分钟数，或留空')).toBeTruthy()

    fireEvent.change(screen.getByLabelText('建议时长（分钟，可留空）'), { target: { value: '8' } })
    fireEvent.click(screen.getByRole('button', { name: '保存' }))

    expect(await screen.findByText('已保存「午间走动」。')).toBeTruthy()
    expect(screen.getByText('午间走动')).toBeTruthy()
    const post = calls.find((call) => call.method === 'POST')
    expect(post?.url).toContain('/activity-templates')
    expect(post?.body).toEqual({
      title: '午间走动',
      description: '吃完午饭走一圈。',
      suggested_duration_minutes: 8,
    })
  })

  it('简短说明留空也能保存，列表不显示空说明', async () => {
    const created: ActivityTemplate = {
      ...TEMPLATE,
      id: 10,
      title: '起身喝水',
      description: '',
      suggested_duration_minutes: null,
    }
    const { calls } = stubFetch({
      'GET /activity-templates': () => jsonResponse({ items: [], total: 0 }),
      'POST /activity-templates': () => jsonResponse(created, 201),
    })

    render(<ActivityTemplates date="2026-12-25" onCreated={vi.fn()} />)
    await screen.findByText(/还没有常用活动/)

    fireEvent.click(screen.getByRole('button', { name: '新增活动' }))
    fireEvent.change(screen.getByLabelText('活动名称'), { target: { value: '  起身喝水  ' } })
    fireEvent.click(screen.getByRole('button', { name: '保存' }))

    expect(await screen.findByText('已保存「起身喝水」。')).toBeTruthy()
    const post = calls.find((call) => call.method === 'POST')
    expect(post?.body).toEqual({
      title: '起身喝水',
      description: '',
      suggested_duration_minutes: null,
    })
    expect(document.querySelector('.template-item__desc')).toBeNull()
  })

  it('编辑模板后列表更新，归档需要确认并在确认后从列表移除', async () => {
    const updated: ActivityTemplate = {
      ...TEMPLATE,
      title: '接水走动',
      suggested_duration_minutes: null,
      updated_at: '2026-12-25 11:00:00',
    }
    const archived: ActivityTemplate = {
      ...updated,
      archived_at: '2026-12-25 12:00:00',
    }
    const { calls } = stubFetch({
      'GET /activity-templates': () => jsonResponse({ items: [TEMPLATE], total: 1 }),
      'PUT /activity-templates/7': () => jsonResponse(updated),
      'POST /activity-templates/7/archive': () => jsonResponse(archived),
    })

    render(<ActivityTemplates date="2026-12-25" onCreated={vi.fn()} />)
    await screen.findByText('接水休息')

    fireEvent.click(screen.getByRole('button', { name: '编辑' }))
    expect((screen.getByLabelText('活动名称') as HTMLInputElement).value).toBe('接水休息')
    expect(
      (screen.getByLabelText('建议时长（分钟，可留空）') as HTMLInputElement).value,
    ).toBe('5')
    fireEvent.change(screen.getByLabelText('活动名称'), { target: { value: '接水走动' } })
    fireEvent.change(screen.getByLabelText('建议时长（分钟，可留空）'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: '保存修改' }))

    expect(await screen.findByText('已更新「接水走动」。')).toBeTruthy()
    expect(screen.getByText('接水走动')).toBeTruthy()
    expect(screen.queryByText('建议约 5 分钟')).toBeNull()
    const put = calls.find((call) => call.method === 'PUT')
    expect(put?.body).toEqual({
      title: '接水走动',
      description: TEMPLATE.description,
      suggested_duration_minutes: null,
    })

    fireEvent.click(screen.getByRole('button', { name: '删除' }))
    // 先出现二次确认，此时还没有发归档请求
    expect(screen.getByText(/删除后不再可选/)).toBeTruthy()
    expect(calls.some((call) => call.url.endsWith('/archive'))).toBe(false)

    fireEvent.click(screen.getByRole('button', { name: '确认删除' }))
    expect(await screen.findByText(/已删除「接水走动」/)).toBeTruthy()
    await waitFor(() => expect(screen.queryByText('接水走动')).toBeNull())
    expect(calls.some((call) => call.method === 'POST' && call.url.endsWith('/archive'))).toBe(true)
  })

  it('点击使用直接把模板加入当天安排，不再弹出时间表单', async () => {
    const onCreated = vi.fn()
    const { calls } = stubFetch({
      'GET /activity-templates': () => jsonResponse({ items: [TEMPLATE], total: 1 }),
      'POST /activities/from-template': () =>
        jsonResponse(
          {
            id: 101,
            plan_date: '2026-12-25',
            activity_type: 'custom',
            title: TEMPLATE.title,
            description: TEMPLATE.description,
            scheduled_at: '16:55',
            status: 'planned',
            source: 'template',
            template_id: 7,
            duration_minutes: 5,
            postponed_from: null,
            skip_reason: null,
          },
          201,
        ),
    })

    render(<ActivityTemplates date="2026-12-25" onCreated={onCreated} />)
    await screen.findByText('接水休息')

    fireEvent.click(screen.getByRole('button', { name: '使用' }))
    expect(await screen.findByText('已添加「接水休息」到 16:55。')).toBeTruthy()
    expect(onCreated).toHaveBeenCalledTimes(1)
    expect(screen.queryByText('用「接水休息」添加活动')).toBeNull()
    const post = calls.find((call) => call.url.includes('/activities/from-template'))
    expect(post?.body).toEqual({ template_id: 7, date: '2026-12-25' })
  })

  it('点击使用失败时显示后端原因', async () => {
    stubFetch({
      'GET /activity-templates': () => jsonResponse({ items: [TEMPLATE], total: 1 }),
      'POST /activities/from-template': () =>
        jsonResponse(
          { detail: '今天剩下的可活动时段排不下新活动了，可以调整时段设置，或换一天再添加' },
          409,
        ),
    })

    render(<ActivityTemplates date="2026-12-25" onCreated={vi.fn()} />)
    await screen.findByText('接水休息')

    fireEvent.click(screen.getByRole('button', { name: '使用' }))
    expect(
      await screen.findByText('今天剩下的可活动时段排不下新活动了，可以调整时段设置，或换一天再添加'),
    ).toBeTruthy()
    expect(screen.getByText('接水休息')).toBeTruthy()
  })

  it('当天已加入安排的模板变暗并显示已使用，不能重复点击', async () => {
    stubFetch({
      'GET /activity-templates': () => jsonResponse({ items: [TEMPLATE], total: 1 }),
    })

    render(
      <ActivityTemplates
        date="2026-12-25"
        usedTemplateIds={new Set([TEMPLATE.id])}
        onCreated={vi.fn()}
      />,
    )
    await screen.findByText('接水休息')

    const usedButton = screen.getByRole('button', { name: '已使用' }) as HTMLButtonElement
    expect(usedButton.disabled).toBe(true)
    expect(screen.getByText('已使用', { selector: '.tag--used' })).toBeTruthy()
    expect(usedButton.closest('li')?.className).toContain('template-item--used')
  })

  it('加载失败时显示重试，重试成功后恢复列表', async () => {
    let attempts = 0
    stubFetch({
      'GET /activity-templates': () => {
        attempts += 1
        if (attempts === 1) throw new TypeError('Failed to fetch')
        return jsonResponse({ items: [TEMPLATE], total: 1 })
      },
    })

    render(<ActivityTemplates date="2026-12-25" onCreated={vi.fn()} />)
    expect(await screen.findByText('网络异常，无法连接后端服务，请确认后端已启动')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '重试' }))
    expect(await screen.findByText('接水休息')).toBeTruthy()
  })
})
