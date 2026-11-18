/**
 * 后端接口封装。
 *
 * - 登录凭证保存在 localStorage，请求时以 Authorization: Bearer <token> 发送（不保存密码）。
 * - 任何接口返回 401 都清空本地凭证并通知上层回登录页，后端仍独立鉴权。
 */

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000').replace(/\/$/, '')
const TOKEN_KEY = 'ledger.token'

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
  try {
    response = await fetch(`${API_BASE_URL}${path}`, { ...init, headers })
  } catch {
    throw new ApiError(0, '网络异常，无法连接后端服务，请确认后端已启动')
  }

  if (response.status === 401) {
    clearToken()
    unauthorizedHandler?.()
    throw new ApiError(401, '登录已失效，请重新登录')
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
