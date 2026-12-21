import { useCallback, useEffect, useState, type FormEvent } from 'react'
import AgentPanel from './AgentPanel'
import {
  ApiError,
  createRecord,
  currentMonth,
  deleteRecord,
  fetchSummary,
  formatAmount,
  listRecords,
  logout,
  today,
  type Kind,
  type RecordItem,
  type Summary,
  type User,
} from './api'

interface LedgerPageProps {
  user: User
  onLogout: () => void
}

type LoadState = 'loading' | 'ready' | 'error'

const KIND_LABEL: Record<Kind, string> = {
  income: '收入',
  expense: '支出',
}

export default function LedgerPage({ user, onLogout }: LedgerPageProps) {
  const [month, setMonth] = useState(currentMonth())
  const [records, setRecords] = useState<RecordItem[]>([])
  const [summary, setSummary] = useState<Summary | null>(null)
  const [loadState, setLoadState] = useState<LoadState>('loading')
  const [loadError, setLoadError] = useState<string | null>(null)

  const [kind, setKind] = useState<Kind>('expense')
  const [amount, setAmount] = useState('')
  const [category, setCategory] = useState('')
  const [date, setDate] = useState(today())
  const [note, setNote] = useState('')
  const [formError, setFormError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const [deletingId, setDeletingId] = useState<number | null>(null)
  const [loggingOut, setLoggingOut] = useState(false)
  // Agent 入口：只在登录后的本页面渲染，退出登录时随组件卸载一同消失
  const [agentOpen, setAgentOpen] = useState(false)

  const load = useCallback(async () => {
    setLoadState('loading')
    setLoadError(null)
    try {
      const [list, monthSummary] = await Promise.all([listRecords(month), fetchSummary(month)])
      setRecords(list.items)
      setSummary(monthSummary)
      setLoadState('ready')
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : '账目加载失败，请稍后重试')
      setLoadState('error')
    }
  }, [month])

  useEffect(() => {
    void load()
  }, [load])

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return

    const trimmedCategory = category.trim()
    if (!trimmedCategory) {
      setFormError('请填写分类')
      return
    }
    if (trimmedCategory.length > 20) {
      setFormError('分类不能超过 20 个字')
      return
    }
    const parsedAmount = Number(amount)
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setFormError('金额需为大于 0 的数字')
      return
    }
    if (Number(parsedAmount.toFixed(2)) !== parsedAmount) {
      setFormError('金额最多两位小数')
      return
    }
    if (!date) {
      setFormError('请选择日期')
      return
    }
    if (note.trim().length > 100) {
      setFormError('备注不能超过 100 个字')
      return
    }

    setFormError(null)
    setSubmitting(true)
    try {
      await createRecord({
        kind,
        amount: parsedAmount,
        category: trimmedCategory,
        date,
        note: note.trim() || null,
      })
      setAmount('')
      setCategory('')
      setNote('')

      const targetMonth = date.slice(0, 7)
      if (targetMonth !== month) {
        setMonth(targetMonth)
      } else {
        await load()
      }
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : '保存失败，请稍后重试')
    } finally {
      setSubmitting(false)
    }
  }

  async function handleDelete(record: RecordItem) {
    if (deletingId !== null) return
    if (!window.confirm(`确定删除「${record.category}」这笔记录吗？`)) return

    setDeletingId(record.id)
    try {
      await deleteRecord(record.id)
      await load()
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : '删除失败，请稍后重试')
      setLoadState('error')
    } finally {
      setDeletingId(null)
    }
  }

  async function handleLogout() {
    if (loggingOut) return
    setLoggingOut(true)
    try {
      await logout()
    } catch {
      // 凭证已失效也视为退出成功，交给上层清理本地状态
    } finally {
      setLoggingOut(false)
      onLogout()
    }
  }

  return (
    <div className="page">
      <header className="topbar">
        <div>
          <h1 className="topbar__title">记账本</h1>
          <p className="hint">当前用户：{user.display_name}（{user.username}）</p>
        </div>
        <div className="topbar__actions">
          <button
            className="button button--agent"
            type="button"
            onClick={() => setAgentOpen(true)}
            aria-haspopup="dialog"
            aria-expanded={agentOpen}
          >
            AI 助手
          </button>
          <button className="button" type="button" onClick={handleLogout} disabled={loggingOut}>
            {loggingOut ? '退出中…' : '退出登录'}
          </button>
        </div>
      </header>

      <AgentPanel open={agentOpen} onClose={() => setAgentOpen(false)} user={user} />

      <section className="stats" aria-label="本月汇总">
        <div className="stat">
          <span className="stat__label">本月收入</span>
          <span className="stat__value stat__value--income">
            ¥{formatAmount(summary?.income ?? 0)}
          </span>
        </div>
        <div className="stat">
          <span className="stat__label">本月支出</span>
          <span className="stat__value stat__value--expense">
            ¥{formatAmount(summary?.expense ?? 0)}
          </span>
        </div>
        <div className="stat">
          <span className="stat__label">本月结余</span>
          <span className="stat__value">¥{formatAmount(summary?.balance ?? 0)}</span>
        </div>
      </section>

      <section className="card">
        <div className="card__header">
          <h2 className="card__title">记一笔</h2>
          <div className="kind-switch" role="group" aria-label="收支类型">
            <button
              type="button"
              className={`kind-switch__item ${kind === 'expense' ? 'is-active' : ''}`}
              onClick={() => setKind('expense')}
              disabled={submitting}
            >
              支出
            </button>
            <button
              type="button"
              className={`kind-switch__item ${kind === 'income' ? 'is-active' : ''}`}
              onClick={() => setKind('income')}
              disabled={submitting}
            >
              收入
            </button>
          </div>
        </div>

        <form className="form-grid" onSubmit={handleCreate} noValidate>
          <label className="field">
            <span className="field__label">金额</span>
            <input
              className="input"
              type="number"
              inputMode="decimal"
              min="0.01"
              step="0.01"
              placeholder="0.00"
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
              disabled={submitting}
            />
          </label>

          <label className="field">
            <span className="field__label">分类</span>
            <input
              className="input"
              type="text"
              maxLength={20}
              placeholder="餐饮 / 工资 / 交通"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              disabled={submitting}
            />
          </label>

          <label className="field">
            <span className="field__label">日期</span>
            <input
              className="input"
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              disabled={submitting}
            />
          </label>

          <label className="field field--wide">
            <span className="field__label">备注（可空）</span>
            <input
              className="input"
              type="text"
              maxLength={100}
              placeholder="选填"
              value={note}
              onChange={(event) => setNote(event.target.value)}
              disabled={submitting}
            />
          </label>

          {formError ? (
            <p className="alert alert--error field--wide" role="alert">
              {formError}
            </p>
          ) : null}

          <div className="field field--wide">
            <button className="button button--primary" type="submit" disabled={submitting}>
              {submitting ? '保存中…' : `保存${KIND_LABEL[kind]}`}
            </button>
          </div>
        </form>
      </section>

      <section className="card">
        <div className="card__header">
          <h2 className="card__title">我的账目</h2>
          <label className="month-picker">
            <span className="field__label">月份</span>
            <input
              className="input"
              type="month"
              value={month}
              onChange={(event) => setMonth(event.target.value || currentMonth())}
            />
          </label>
        </div>

        {loadState === 'loading' ? <p className="hint">加载中…</p> : null}

        {loadState === 'error' ? (
          <div className="alert alert--error" role="alert">
            <span>{loadError ?? '加载失败'}</span>
            <button className="button button--ghost" type="button" onClick={() => void load()}>
              重试
            </button>
          </div>
        ) : null}

        {loadState === 'ready' && records.length === 0 ? (
          <p className="empty">本月还没有记录，先记一笔吧。</p>
        ) : null}

        {loadState === 'ready' && records.length > 0 ? (
          <ul className="record-list">
            {records.map((record) => (
              <li className="record" key={record.id}>
                <div className="record__main">
                  <span className={`tag tag--${record.kind}`}>{KIND_LABEL[record.kind]}</span>
                  <span className="record__category">{record.category}</span>
                  {record.note ? <span className="record__note">{record.note}</span> : null}
                </div>
                <div className="record__side">
                  <span className={`record__amount record__amount--${record.kind}`}>
                    {record.kind === 'expense' ? '-' : '+'}¥{formatAmount(record.amount)}
                  </span>
                  <span className="record__date">{record.date}</span>
                  <button
                    className="button button--danger button--small"
                    type="button"
                    onClick={() => void handleDelete(record)}
                    disabled={deletingId === record.id}
                  >
                    {deletingId === record.id ? '删除中…' : '删除'}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <footer className="footer">
        <span>共 {records.length} 条记录</span>
        <span>后端接口：{import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8000'}</span>
      </footer>
    </div>
  )
}
