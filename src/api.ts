/**
 * 后端接口封装。
 *
 * - 登录凭证保存在 localStorage，请求时以 Authorization: Bearer <token> 发送（不保存密码）。
 * - 任何接口返回 401 都清空本地凭证并通知上层回登录页，后端仍独立鉴权。
 */

/** 地址在构建时由 VITE_API_BASE_URL 注入（.env / .env.android.local），缺省回退到本机 8000 */
export function resolveApiBaseUrl(raw: string | undefined): string {
  return (raw || 'http://localhost:8000').replace(/\/$/, '')
}

const API_BASE_URL = resolveApiBaseUrl(import.meta.env.VITE_API_BASE_URL)
const TOKEN_KEY = 'ledger.token'
// 后端停机或手机网络不通时，底层 TCP 可能拖到 30 秒以上才失败；统一 10 秒主动中断，
// 让页面尽早显示「网络异常」和重试入口，而不是一直停在加载中。
const REQUEST_TIMEOUT_MS = 10_000

export interface User {
  id: number
  username: string
  display_name: string
}

export type Kind = 'income' | 'expense'

export interface RecordItem {
  id: number
  kind: Kind
  amount: number
  category: string
  date: string
  note: string | null
  created_at: string
}

export interface RecordList {
  items: RecordItem[]
  total: number
}

export interface Summary {
  month: string
  income: number
  expense: number
  balance: number
}

export interface RecordInput {
  kind: Kind
  amount: number
  category: string
  date: string
  note: string | null
}

export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export function getToken(): string | null {
  return localStorage.getItem(TOKEN_KEY)
}

export function saveToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token)
}

export function clearToken(): void {
  localStorage.removeItem(TOKEN_KEY)
}

let unauthorizedHandler: (() => void) | null = null

/** 由 App 注册：凭证失效时统一清理登录态 */
export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler
}

function describeError(status: number, body: unknown): string {
  const detail = (body as { detail?: unknown } | null)?.detail
  if (typeof detail === 'string') return detail
  if (Array.isArray(detail)) {
    return detail
      .map((item) => {
        const field = Array.isArray((item as { loc?: unknown[] }).loc)
          ? (item as { loc: unknown[] }).loc.slice(-1)[0]
          : ''
        const msg = (item as { msg?: string }).msg ?? '格式不正确'
        return field ? `${String(field)}：${msg}` : msg
      })
      .join('；')
  }
  return `请求失败（${status}）`
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers)
  if (init.body) headers.set('Content-Type', 'application/json')

  const token = getToken()
  if (token) headers.set('Authorization', `Bearer ${token}`)

  let response: Response
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...init,
      headers,
      signal: controller.signal,
    })
  } catch {
    throw new ApiError(0, '网络异常，无法连接后端服务，请确认后端已启动')
  } finally {
    clearTimeout(timeout)
  }

  if (response.status === 401) {
    // 登录/注册接口本身就是校验账号密码，401 是「账号或密码错误」，
    // 不能让全局的「登录已失效」把它覆盖掉
    const isCredentialCheck = path === '/auth/login' || path === '/auth/register'
    if (!isCredentialCheck) {
      clearToken()
      unauthorizedHandler?.()
      throw new ApiError(401, '登录已失效，请重新登录')
    }
  }

  if (response.status === 204) {
    return undefined as T
  }

  const body: unknown = await response.json().catch(() => null)

  if (!response.ok) {
    throw new ApiError(response.status, describeError(response.status, body))
  }

  return body as T
}

export function login(username: string, password: string): Promise<{ token: string; user: User }> {
  return request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  })
}

/** 注册成功后端直接返回登录令牌，调用方存下即可进入工作台 */
export function register(
  username: string,
  password: string,
  displayName?: string,
): Promise<{ token: string; user: User }> {
  return request('/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      username,
      password,
      display_name: displayName?.trim() || null,
    }),
  })
}

export function fetchMe(): Promise<User> {
  return request('/auth/me')
}

export function logout(): Promise<void> {
  return request('/auth/logout', { method: 'POST' })
}

export function listRecords(month: string): Promise<RecordList> {
  return request(`/records?month=${encodeURIComponent(month)}`)
}

export function fetchSummary(month: string): Promise<Summary> {
  return request(`/records/summary?month=${encodeURIComponent(month)}`)
}

export function createRecord(input: RecordInput): Promise<RecordItem> {
  return request('/records', { method: 'POST', body: JSON.stringify(input) })
}

export function deleteRecord(id: number): Promise<void> {
  return request(`/records/${id}`, { method: 'DELETE' })
}

export function currentMonth(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

export function today(): string {
  const now = new Date()
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`
}

export function formatAmount(value: number): string {
  return value.toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

// ---------------------------------------------------------------------------
// 温隅工作台 · 活动助手
// ---------------------------------------------------------------------------

export type ActivityType = 'walk' | 'water' | 'stretch' | 'stand' | 'custom'
export type ActivityStatus = 'planned' | 'completed' | 'postponed' | 'skipped'
export type ActivitySource = 'auto' | 'agent' | 'template'

export interface ActivitySettings {
  work_start: string
  work_end: string
  morning_start: string
  morning_end: string
  afternoon_start: string
  afternoon_end: string
  quiet_start: string | null
  quiet_end: string | null
  daily_target: number
  remind_enabled: boolean
  remind_in_work_hours: boolean
  postpone_default: 'next_slot' | 'ask'
  updated_at?: string | null
}

export interface ActivityItem {
  id: number
  plan_date: string
  activity_type: ActivityType
  title: string
  description: string
  scheduled_at: string
  status: ActivityStatus
  source: ActivitySource
  template_id: number | null
  duration_minutes: number | null
  postponed_from: string | null
  skip_reason: string | null
}

export interface ActivityList {
  date: string
  items: ActivityItem[]
  total: number
}

/** 一条待确认的建议：时间只有 HH:MM，日期在外层带上 */
export interface SuggestionItem {
  activity_type: ActivityType
  title: string
  description: string
  scheduled_at: string
}

export interface DailyStat {
  date: string
  planned: number
  completed: number
  postponed: number
  skipped: number
}

export interface WeeklyStats {
  week_start: string
  week_end: string
  planned: number
  completed: number
  postponed: number
  skipped: number
  daily: DailyStat[]
}

export function fetchActivitySettings(): Promise<ActivitySettings> {
  return request('/activities/settings')
}

export function saveActivitySettings(input: ActivitySettings): Promise<ActivitySettings> {
  return request('/activities/settings', { method: 'PUT', body: JSON.stringify(input) })
}

export function listActivities(date: string): Promise<ActivityList> {
  return request(`/activities?date=${encodeURIComponent(date)}`)
}

export function generateActivities(date: string, overwrite = false): Promise<ActivityList> {
  const query = new URLSearchParams({ date, overwrite: String(overwrite) })
  return request(`/activities/generate?${query.toString()}`, { method: 'POST' })
}

export function completeActivity(id: number): Promise<ActivityItem> {
  return request(`/activities/${id}/complete`, { method: 'POST' })
}

export function postponeActivity(id: number): Promise<ActivityItem> {
  return request(`/activities/${id}/postpone`, { method: 'POST' })
}

export function skipActivity(id: number, reason: string | null): Promise<ActivityItem> {
  return request(`/activities/${id}/skip`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  })
}

/**
 * 确认保存助手给出的建议。
 *
 * 后端会逐条重新校验免打扰、可用时段和间隔，不通过时返回 422，
 * 所以这里不做任何「前端认为合法」的假设。
 */
export function confirmSuggestions(date: string, items: SuggestionItem[]): Promise<ActivityList> {
  return request('/activities/confirm', {
    method: 'POST',
    body: JSON.stringify({ date, items }),
  })
}

/** 自定义活动模板：用户自己的常用活动快捷方式；archived_at 非空表示已归档 */
export interface ActivityTemplate {
  id: number
  title: string
  description: string
  suggested_duration_minutes: number | null
  archived_at: string | null
  created_at: string
  updated_at: string
}

export interface ActivityTemplateInput {
  title: string
  description: string
  suggested_duration_minutes: number | null
}

export interface ActivityTemplateList {
  items: ActivityTemplate[]
  total: number
}

export interface ActivityFromTemplateInput {
  template_id: number
  /** 目标日期，不传由后端按今天处理 */
  date?: string
  /** 计划时间，不传时由后端自动选当天最近的可用时间点 */
  scheduled_at?: string
  /** 不传沿用模板建议时长；传 null 表示不设置时长 */
  duration_minutes?: number | null
}

export function listActivityTemplates(): Promise<ActivityTemplateList> {
  return request('/activity-templates')
}

export function createActivityTemplate(input: ActivityTemplateInput): Promise<ActivityTemplate> {
  return request('/activity-templates', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function updateActivityTemplate(
  id: number,
  input: ActivityTemplateInput,
): Promise<ActivityTemplate> {
  return request(`/activity-templates/${id}`, {
    method: 'PUT',
    body: JSON.stringify(input),
  })
}

export function archiveActivityTemplate(id: number): Promise<ActivityTemplate> {
  return request(`/activity-templates/${id}/archive`, { method: 'POST' })
}

/** 把模板复制成一条普通活动，写库前由后端重新校验模板归属与时间 */
export function createActivityFromTemplate(input: ActivityFromTemplateInput): Promise<ActivityItem> {
  return request('/activities/from-template', {
    method: 'POST',
    body: JSON.stringify(input),
  })
}

export function fetchWeeklyStats(weekStart?: string): Promise<WeeklyStats> {
  const query = weekStart ? `?week_start=${encodeURIComponent(weekStart)}` : ''
  return request(`/activities/stats/weekly${query}`)
}

/** 本周周一，格式 YYYY-MM-DD */
export function weekStartOf(date = new Date()): string {
  const day = new Date(date)
  const weekday = (day.getDay() + 6) % 7 // 周一为 0
  day.setDate(day.getDate() - weekday)
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(
    day.getDate(),
  ).padStart(2, '0')}`
}

export function formatDateLabel(date: string): string {
  const [, month, day] = date.split('-')
  return `${Number(month)} 月 ${Number(day)} 日`
}

export function weekdayLabel(date: string): string {
  const names = ['周日', '周一', '周二', '周三', '周四', '周五', '周六']
  const parsed = new Date(`${date}T00:00:00`)
  return Number.isNaN(parsed.getTime()) ? date : names[parsed.getDay()]
}

// ---------------------------------------------------------------------------
// 助手对话记录（后端持久化）
// ---------------------------------------------------------------------------

export interface ConversationSummary {
  id: number
  title: string
  message_count: number
  last_message: string | null
  created_at: string
  updated_at: string
}

export interface ChatMessage {
  id: number
  role: 'user' | 'assistant'
  content: string
  created_at: string
}

export interface ConversationDetail extends ConversationSummary {
  messages: ChatMessage[]
}

export function createConversation(title?: string): Promise<ConversationSummary> {
  return request('/conversations', {
    method: 'POST',
    body: JSON.stringify({ title: title ?? null }),
  })
}

export function listConversations(limit = 30): Promise<{ items: ConversationSummary[]; total: number }> {
  return request(`/conversations?limit=${limit}`)
}

export function fetchConversation(id: number): Promise<ConversationDetail> {
  return request(`/conversations/${id}`)
}

export function appendMessage(
  conversationId: number,
  role: 'user' | 'assistant',
  content: string,
): Promise<ChatMessage> {
  return request(`/conversations/${conversationId}/messages`, {
    method: 'POST',
    body: JSON.stringify({ role, content }),
  })
}

export function deleteConversation(id: number): Promise<void> {
  return request(`/conversations/${id}`, { method: 'DELETE' })
}

// ---------------------------------------------------------------------------
// 每日活动总结（后台由 ARQ worker 生成，页面只读结果）
// ---------------------------------------------------------------------------

export type DailyReportStatus =
  | 'not_generated'
  | 'pending'
  | 'generating'
  | 'completed'
  | 'failed'

export interface DailyReportStats {
  planned_count: number
  completed_count: number
  skipped_count: number
  unfinished_count: number
  /** 推迟操作次数，可能与完成数重叠 */
  postpone_count: number
  /** 用户自报的久坐情况，没有记录时为「未记录」 */
  sitting_note: string
}

export interface DailyReport {
  date: string
  status: DailyReportStatus
  stats: DailyReportStats | null
  summary: string
  suggestion: string
  /** 排查用的原始错误，页面不直接展示 */
  error_message: string | null
  /** 给页面看的概括提示，例如「模型响应超时」 */
  error_hint: string | null
  generated_at: string | null
}

export interface DailyReportQueued {
  date: string
  status: 'queued' | 'exists'
  deduped: boolean
  report: DailyReport | null
}

export function fetchDailyReport(date?: string): Promise<DailyReport> {
  const query = date ? `?date=${encodeURIComponent(date)}` : ''
  return request(`/reports/daily${query}`)
}

/** 手动排队补跑某天；接口只确认入队，结果要靠轮询 */
export function generateDailyReport(date: string): Promise<DailyReportQueued> {
  return request('/reports/daily/generate', {
    method: 'POST',
    body: JSON.stringify({ date }),
  })
}

/** 本地时区的「昨天」，即最近一个已结束的自然日 */
export function lastFinishedDay(): string {
  const day = new Date()
  day.setDate(day.getDate() - 1)
  return `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(
    day.getDate(),
  ).padStart(2, '0')}`
}

/** 按 YYYY-MM-DD 前后挪动若干天，用于日报页切换日期 */
export function shiftDay(date: string, offset: number): string {
  const parsed = new Date(`${date}T00:00:00`)
  parsed.setDate(parsed.getDate() + offset)
  return `${parsed.getFullYear()}-${String(parsed.getMonth() + 1).padStart(2, '0')}-${String(
    parsed.getDate(),
  ).padStart(2, '0')}`
}
