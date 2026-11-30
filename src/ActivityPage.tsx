/**
 * 温隅工作台的活动助手页面。
 *
 * 三个子视图共用同一份数据：今日安排、时段设置、本周统计。
 * 所有状态变更都以后端返回值为准，操作完重新拉一次列表和统计，
 * 避免前端自己猜状态导致刷新后不一致。
 */

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  ApiError,
  completeActivity,
  confirmSuggestions,
  fetchActivitySettings,
  fetchWeeklyStats,
  formatDateLabel,
  generateActivities,
  listActivities,
  postponeActivity,
  saveActivitySettings,
  skipActivity,
  suggestActivities,
  today,
  weekStartOf,
  weekdayLabel,
  type ActivityItem,
  type ActivitySettings,
  type ActivityStatus,
  type SuggestResult,
  type WeeklyStats,
} from './api'
import { IconClock, IconDone, IconPlan, IconSkip } from './icons'

/** 视图由侧栏控制，页面本身不再维护切换状态 */
type View = 'today' | 'settings' | 'stats'

interface ActivityPageProps {
  view: View
}

type LoadState = 'loading' | 'ready' | 'error'

const STATUS_LABEL: Record<ActivityStatus, string> = {
  planned: '待处理',
  completed: '已完成',
  postponed: '已推迟',
  skipped: '已跳过',
}

const EMPTY_SETTINGS: ActivitySettings = {
  work_start: '09:00',
  work_end: '18:00',
  morning_start: '10:00',
  morning_end: '12:00',
  afternoon_start: '14:00',
  afternoon_end: '17:30',
  quiet_start: null,
  quiet_end: null,
  daily_target: 4,
  remind_enabled: true,
  remind_in_work_hours: true,
  postpone_default: 'next_slot',
}

export default function ActivityPage({ view }: ActivityPageProps) {
  const [date, setDate] = useState(today)

  const [settings, setSettings] = useState<ActivitySettings | null>(null)
  const [draft, setDraft] = useState<ActivitySettings>(EMPTY_SETTINGS)
  const [items, setItems] = useState<ActivityItem[]>([])
  const [stats, setStats] = useState<WeeklyStats | null>(null)

  const [loadState, setLoadState] = useState<LoadState>('loading')
  const [loadError, setLoadError] = useState<string | null>(null)

  const [busyId, setBusyId] = useState<number | null>(null)
  const [generating, setGenerating] = useState(false)
  const [actionMessage, setActionMessage] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const [savingSettings, setSavingSettings] = useState(false)
  const [settingsError, setSettingsError] = useState<string | null>(null)
  const [settingsSaved, setSettingsSaved] = useState<string | null>(null)

  const [suggesting, setSuggesting] = useState(false)
  const [suggest, setSuggest] = useState<SuggestResult | null>(null)
  const [hint, setHint] = useState('')

  const load = useCallback(async () => {
    setLoadState('loading')
    setLoadError(null)
    try {
      const [nextSettings, list, weekly] = await Promise.all([
        fetchActivitySettings(),
        listActivities(date),
        fetchWeeklyStats(weekStartOf()),
      ])
      setSettings(nextSettings)
      setDraft(nextSettings)
      setItems(list.items)
      setStats(weekly)
      setLoadState('ready')
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : '活动安排加载失败，请稍后重试')
      setLoadState('error')
    }
  }, [date])

  useEffect(() => {
    void load()
  }, [load])

  const summary = useMemo(() => {
    const done = items.filter((item) => item.status === 'completed').length
    const skipped = items.filter((item) => item.status === 'skipped').length
    const pending = items.filter(
      (item) => item.status === 'planned' || item.status === 'postponed',
    ).length
    return { total: items.length, done, skipped, pending }
  }, [items])

  // 补满周一到周日：没有记录的日期显示 0，比只列出有数据的天更直观
  const weekDays = useMemo(() => {
    if (!stats) return []
    const known = new Map(stats.daily.map((day) => [day.date, day]))
    const start = new Date(`${stats.week_start}T00:00:00`)
    return Array.from({ length: 7 }, (_, index) => {
      const current = new Date(start)
      current.setDate(start.getDate() + index)
      const key = `${current.getFullYear()}-${String(current.getMonth() + 1).padStart(2, '0')}-${String(
        current.getDate(),
      ).padStart(2, '0')}`
      return known.get(key) ?? { date: key, planned: 0, completed: 0, postponed: 0, skipped: 0 }
    })
  }, [stats])

  // 柱状图统一按本周计划最多的一天缩放，否则每天各自满格就看不出差别
  const chartMax = useMemo(
    () => Math.max(1, ...weekDays.map((day) => day.planned)),
    [weekDays],
  )

  async function refresh() {
    const [list, weekly] = await Promise.all([listActivities(date), fetchWeeklyStats(weekStartOf())])
    setItems(list.items)
    setStats(weekly)
  }

  async function handleGenerate(overwrite: boolean) {
    if (generating) return
    setGenerating(true)
    setActionError(null)
    setActionMessage(null)
    try {
      await generateActivities(date, overwrite)
      await refresh()
      setActionMessage(overwrite ? '已按当前设置重新生成今天的安排。' : '已生成今天的安排。')
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : '生成失败，请稍后重试')
    } finally {
      setGenerating(false)
    }
  }

  async function handleAction(item: ActivityItem, action: 'complete' | 'postpone' | 'skip') {
    if (busyId !== null) return
    setBusyId(item.id)
    setActionError(null)
    setActionMessage(null)
    try {
      if (action === 'complete') {
        await completeActivity(item.id)
        setActionMessage(`「${item.title}」已完成。`)
      } else if (action === 'postpone') {
        const updated = await postponeActivity(item.id)
        setActionMessage(`「${item.title}」已推迟到 ${updated.scheduled_at}。`)
      } else {
        await skipActivity(item.id, null)
        setActionMessage(`「${item.title}」今天不再安排。`)
      }
      await refresh()
    } catch (err) {
      // 推迟时没有空档会返回 409，这里的文案直接来自后端，包含具体原因
      setActionError(err instanceof ApiError ? err.message : '操作失败，请稍后重试')
    } finally {
      setBusyId(null)
    }
  }

  async function handleSaveSettings(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (savingSettings) return

    if ((draft.quiet_start && !draft.quiet_end) || (!draft.quiet_start && draft.quiet_end)) {
      setSettingsError('免打扰时段需要同时填写开始和结束时间')
      return
    }
    if (draft.daily_target < 1 || draft.daily_target > 8) {
      setSettingsError('每日次数需要在 1 到 8 之间')
      return
    }

    setSettingsError(null)
    setSettingsSaved(null)
    setSavingSettings(true)
    try {
      const saved = await saveActivitySettings(draft)
      setSettings(saved)
      setDraft(saved)
      setSettingsSaved('设置已保存，可以回到「今日安排」重新生成。')
    } catch (err) {
      setSettingsError(err instanceof ApiError ? err.message : '保存失败，请稍后重试')
    } finally {
      setSavingSettings(false)
    }
  }

  async function handleSuggest() {
    if (suggesting) return
    setSuggesting(true)
    setActionError(null)
    try {
      const result = await suggestActivities(date, hint.trim() || null)
      setSuggest(result)
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : '生成建议失败，请稍后重试')
    } finally {
      setSuggesting(false)
    }
  }

  async function handleConfirmSuggest() {
    if (!suggest) return
    setActionError(null)
    try {
      await confirmSuggestions(date, suggest.items)
      setSuggest(null)
      setHint('')
      await refresh()
      setActionMessage('建议已保存到今天的安排。')
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : '保存建议失败，请稍后重试')
    }
  }

  return (
    <div className="page">
      {loadState === 'loading' ? <p className="hint">正在读取活动安排…</p> : null}

      {loadState === 'error' ? (
        <div className="alert alert--error" role="alert">
          <span>{loadError ?? '加载失败'}</span>
          <button className="button button--ghost" type="button" onClick={() => void load()}>
            重试
          </button>
        </div>
      ) : null}

      {loadState === 'ready' && view === 'today' ? (
        <>
          <section className="stats" aria-label="今日概览">
            <div className="stat">
              <span className="stat__icon stat__icon--blue">
                <IconPlan size={17} />
              </span>
              <span className="stat__body">
                <span className="stat__value">{summary.total}</span>
                <span className="stat__label">当日计划</span>
              </span>
            </div>
            <div className="stat">
              <span className="stat__icon stat__icon--sage">
                <IconDone size={17} />
              </span>
              <span className="stat__body">
                <span className="stat__value stat__value--income">{summary.done}</span>
                <span className="stat__label">已完成</span>
              </span>
            </div>
            <div className="stat">
              <span className="stat__icon stat__icon--rose">
                <IconClock size={17} />
              </span>
              <span className="stat__body">
                <span className="stat__value stat__value--expense">{summary.pending}</span>
                <span className="stat__label">待处理</span>
              </span>
            </div>
          </section>

          {settings && !settings.remind_enabled ? (
            <p className="hint notice-line">提醒已关闭：页面不会主动弹出任何提示，只显示待处理的活动。</p>
          ) : null}

          <section className="card">
            <div className="card__header">
              <h2 className="card__title">{formatDateLabel(date)} 的安排</h2>
              <div className="inline-actions">
                <input
                  className="input input--date"
                  type="date"
                  value={date}
                  aria-label="查看日期"
                  onChange={(event) => setDate(event.target.value || today())}
                />
                <button
                  className="button button--small"
                  type="button"
                  onClick={() => void handleGenerate(false)}
                  disabled={generating}
                >
                  {generating ? '生成中…' : '生成今日安排'}
                </button>
                <button
                  className="button button--small"
                  type="button"
                  onClick={() => void handleGenerate(true)}
                  disabled={generating}
                >
                  重新生成
                </button>
              </div>
            </div>

            {actionMessage ? (
              <p className="alert alert--ok" role="status">
                {actionMessage}
              </p>
            ) : null}

            {actionError ? (
              <p className="alert alert--error" role="alert">
                {actionError}
              </p>
            ) : null}

            {items.length === 0 ? (
              <p className="empty">
                今天还没有安排。先点「生成今日安排」，系统会按你在设置里的时段自动排几次活动。
              </p>
            ) : (
              <ul className="activity-list">
                {items.map((item) => {
                  const done = item.status === 'completed' || item.status === 'skipped'
                  return (
                    <li className={`activity activity--${item.status}`} key={item.id}>
                      <div className="activity__time">{item.scheduled_at}</div>
                      <div className="activity__body">
                        <div className="activity__title-row">
                          <span className="activity__title">{item.title}</span>
                          <span className={`status status--${item.status}`}>
                            {STATUS_LABEL[item.status]}
                          </span>
                          {item.source === 'agent' ? <span className="tag tag--agent">建议</span> : null}
                        </div>
                        <p className="activity__desc">{item.description}</p>
                        {item.postponed_from ? (
                          <p className="activity__meta">
                            原计划 {item.postponed_from}，已改到 {item.scheduled_at}
                          </p>
                        ) : null}
                        {item.skip_reason ? (
                          <p className="activity__meta">跳过原因：{item.skip_reason}</p>
                        ) : null}
                      </div>
                      <div className="activity__actions">
                        <button
                          className="button button--small button--primary"
                          type="button"
                          onClick={() => void handleAction(item, 'complete')}
                          disabled={done || busyId !== null}
                        >
                          完成
                        </button>
                        <button
                          className="button button--small"
                          type="button"
                          onClick={() => void handleAction(item, 'postpone')}
                          disabled={done || busyId !== null}
                        >
                          推迟
                        </button>
                        <button
                          className="button button--small button--ghost"
                          type="button"
                          onClick={() => void handleAction(item, 'skip')}
                          disabled={done || busyId !== null}
                        >
                          今天不方便
                        </button>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>

          <section className="card">
            <div className="card__header">
              <h2 className="card__title">生成安排建议</h2>
              <span className="hint">建议只展示，确认后才保存</span>
            </div>
            <div className="suggest-row">
              <input
                className="input"
                type="text"
                maxLength={100}
                placeholder="补充说明，例如：下午比较忙 / 今天只想安排两次"
                value={hint}
                onChange={(event) => setHint(event.target.value)}
              />
              <button
                className="button"
                type="button"
                onClick={() => void handleSuggest()}
                disabled={suggesting}
              >
                {suggesting ? '计算中…' : '给出建议'}
              </button>
            </div>

            {suggest ? (
              <div className="suggest-box">
                <p className="hint">{suggest.note}</p>
                <ul className="suggest-list">
                  {suggest.items.map((item) => (
                    <li key={`${item.scheduled_at}-${item.activity_type}`}>
                      <span className="activity__time">{item.scheduled_at}</span>
                      <span className="activity__title">{item.title}</span>
                      <span className="activity__meta">{item.description}</span>
                    </li>
                  ))}
                </ul>
                <div className="inline-actions">
                  <button className="button button--primary" type="button" onClick={() => void handleConfirmSuggest()}>
                    确认保存
                  </button>
                  <button className="button" type="button" onClick={() => setSuggest(null)}>
                    取消
                  </button>
                </div>
              </div>
            ) : null}
          </section>
        </>
      ) : null}

      {loadState === 'ready' && view === 'settings' ? (
        <form className="card" onSubmit={handleSaveSettings} noValidate>
          <div className="card__header">
            <h2 className="card__title">时段设置</h2>
            <span className="hint">{settings?.updated_at ? `上次保存：${settings.updated_at}` : '尚未保存过'}</span>
          </div>

          <div className="form-grid">
            <label className="field">
              <span className="field__label">工作开始</span>
              <input
                className="input"
                type="time"
                value={draft.work_start}
                onChange={(event) => setDraft({ ...draft, work_start: event.target.value })}
              />
            </label>
            <label className="field">
              <span className="field__label">工作结束</span>
              <input
                className="input"
                type="time"
                value={draft.work_end}
                onChange={(event) => setDraft({ ...draft, work_end: event.target.value })}
              />
            </label>
            <label className="field">
              <span className="field__label">每日次数</span>
              <input
                className="input"
                type="number"
                min="1"
                max="8"
                value={draft.daily_target}
                onChange={(event) =>
                  setDraft({ ...draft, daily_target: Number(event.target.value) || 1 })
                }
              />
            </label>

            <label className="field">
              <span className="field__label">上午可活动（开始）</span>
              <input
                className="input"
                type="time"
                value={draft.morning_start}
                onChange={(event) => setDraft({ ...draft, morning_start: event.target.value })}
              />
            </label>
            <label className="field">
              <span className="field__label">上午可活动（结束）</span>
              <input
                className="input"
                type="time"
                value={draft.morning_end}
                onChange={(event) => setDraft({ ...draft, morning_end: event.target.value })}
              />
            </label>
            <div className="field" />

            <label className="field">
              <span className="field__label">下午可活动（开始）</span>
              <input
                className="input"
                type="time"
                value={draft.afternoon_start}
                onChange={(event) => setDraft({ ...draft, afternoon_start: event.target.value })}
              />
            </label>
            <label className="field">
              <span className="field__label">下午可活动（结束）</span>
              <input
                className="input"
                type="time"
                value={draft.afternoon_end}
                onChange={(event) => setDraft({ ...draft, afternoon_end: event.target.value })}
              />
            </label>
            <div className="field" />

            <label className="field field--checkbox">
              <input
                type="checkbox"
                checked={draft.quiet_start !== null}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    quiet_start: event.target.checked ? '12:00' : null,
                    quiet_end: event.target.checked ? '14:00' : null,
                  })
                }
              />
              <span className="field__label">启用免打扰时段</span>
            </label>
            {/* 只有勾选后才展开具体时间，未启用时不留两个读不了的空输入框 */}
            {draft.quiet_start !== null ? (
              <>
                <label className="field">
                  <span className="field__label">免打扰开始</span>
                  <input
                    className="input"
                    type="time"
                    value={draft.quiet_start ?? ''}
                    onChange={(event) => setDraft({ ...draft, quiet_start: event.target.value })}
                  />
                </label>
                <label className="field">
                  <span className="field__label">免打扰结束</span>
                  <input
                    className="input"
                    type="time"
                    value={draft.quiet_end ?? ''}
                    onChange={(event) => setDraft({ ...draft, quiet_end: event.target.value })}
                  />
                </label>
              </>
            ) : null}
          </div>

          <div className="form-grid">
            <label className="field field--checkbox">
              <input
                type="checkbox"
                checked={draft.remind_enabled}
                onChange={(event) => setDraft({ ...draft, remind_enabled: event.target.checked })}
              />
              <span className="field__label">开启提醒</span>
            </label>
            <label className="field field--checkbox">
              <input
                type="checkbox"
                checked={draft.remind_in_work_hours}
                onChange={(event) =>
                  setDraft({ ...draft, remind_in_work_hours: event.target.checked })
                }
              />
              <span className="field__label">工作时段内也提醒</span>
            </label>
            <label className="field">
              <span className="field__label">推迟后默认处理</span>
              <select
                className="input"
                value={draft.postpone_default}
                onChange={(event) =>
                  setDraft({
                    ...draft,
                    postpone_default: event.target.value as ActivitySettings['postpone_default'],
                  })
                }
              >
                <option value="next_slot">自动安排到下一可用时段</option>
                <option value="ask">先问我，再安排</option>
              </select>
            </label>
          </div>

          {settingsError ? (
            <p className="alert alert--error" role="alert">
              {settingsError}
            </p>
          ) : null}
          {settingsSaved ? (
            <p className="alert alert--ok" role="status">
              {settingsSaved}
            </p>
          ) : null}

          <div className="inline-actions">
            <button className="button button--primary" type="submit" disabled={savingSettings}>
              {savingSettings ? '保存中…' : '保存设置'}
            </button>
            <button
              className="button"
              type="button"
              onClick={() => setDraft(settings ?? EMPTY_SETTINGS)}
              disabled={savingSettings}
            >
              还原
            </button>
          </div>
        </form>
      ) : null}

      {loadState === 'ready' && view === 'stats' ? (
        <>
          <section className="stats stats--four" aria-label="本周汇总">
            <div className="stat">
              <span className="stat__icon stat__icon--blue">
                <IconPlan size={17} />
              </span>
              <span className="stat__body">
                <span className="stat__value">{stats?.planned ?? 0}</span>
                <span className="stat__label">本周计划</span>
              </span>
            </div>
            <div className="stat">
              <span className="stat__icon stat__icon--sage">
                <IconDone size={17} />
              </span>
              <span className="stat__body">
                <span className="stat__value stat__value--income">{stats?.completed ?? 0}</span>
                <span className="stat__label">完成</span>
              </span>
            </div>
            <div className="stat">
              <span className="stat__icon stat__icon--tan">
                <IconClock size={17} />
              </span>
              <span className="stat__body">
                <span className="stat__value">{stats?.postponed ?? 0}</span>
                <span className="stat__label">推迟次数</span>
              </span>
            </div>
            <div className="stat">
              <span className="stat__icon stat__icon--rose">
                <IconSkip size={17} />
              </span>
              <span className="stat__body">
                <span className="stat__value stat__value--expense">{stats?.skipped ?? 0}</span>
                <span className="stat__label">今天不方便</span>
              </span>
            </div>
          </section>

          <section className="card">
            <div className="card__header">
              <h2 className="card__title">每日完成情况</h2>
              <span className="hint">
                {stats ? `${stats.week_start} 至 ${stats.week_end}` : '本周'}
              </span>
            </div>

            {!stats ? (
              <p className="empty">本周还没有活动记录，生成安排并完成几次之后这里就会有数字。</p>
            ) : (
              <>
                <div
                  className="chart"
                  role="img"
                  aria-label="本周每天的计划数量柱状图，柱内按完成、跳过、待完成分色"
                >
                  {weekDays.map((day) => {
                    const plannedHeight = Math.round((day.planned / chartMax) * 100)
                    const done = day.completed
                    const skipped = day.skipped
                    const rest = Math.max(0, day.planned - done - skipped)
                    const detail = `计划 ${day.planned} · 完成 ${done} · 推迟 ${day.postponed} · 跳过 ${skipped}`
                    return (
                      <div className="chart__col" key={day.date}>
                        <span className="chart__value">{done}</span>
                        <span className="chart__track" title={detail}>
                          {day.planned > 0 ? (
                            <i className="chart__stack" style={{ height: `${plannedHeight}%` }}>
                              {done > 0 ? (
                                <i
                                  className="chart__seg chart__seg--done"
                                  style={{ flexGrow: done }}
                                />
                              ) : null}
                              {skipped > 0 ? (
                                <i
                                  className="chart__seg chart__seg--skipped"
                                  style={{ flexGrow: skipped }}
                                />
                              ) : null}
                              {rest > 0 ? (
                                <i
                                  className="chart__seg chart__seg--rest"
                                  style={{ flexGrow: rest }}
                                />
                              ) : null}
                            </i>
                          ) : null}
                        </span>
                        <span className="chart__label">{weekdayLabel(day.date)}</span>
                        <span className="chart__date">{day.date.slice(5).replace('-', '/')}</span>
                      </div>
                    )
                  })}
                </div>

                <p className="chart__legend">
                  <span>
                    <i className="chart__dot chart__dot--done" />
                    完成
                  </span>
                  <span>
                    <i className="chart__dot chart__dot--skipped" />
                    跳过
                  </span>
                  <span>
                    <i className="chart__dot chart__dot--rest" />
                    待完成
                  </span>
                </p>
              </>
            )}
          </section>
        </>
      ) : null}
    </div>
  )
}
