/**
 * 温隅工作台的活动助手页面。
 *
 * 三个子视图共用同一份数据：今日安排、时段设置、本周统计。
 * 所有状态变更都以后端返回值为准，操作完重新拉一次列表和统计，
 * 避免前端自己猜状态导致刷新后不一致。
 */

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  ApiError,
  completeActivity,
  fetchActivitySettings,
  fetchWeeklyStats,
  formatDateLabel,
  generateActivities,
  listActivities,
  postponeActivity,
  saveActivitySettings,
  skipActivity,
  today,
  weekStartOf,
  weekdayLabel,
  type ActivityItem,
  type ActivitySettings,
  type ActivityStatus,
  type WeeklyStats,
} from './api'
import ActivityTemplates from './ActivityTemplates'
import TimeWheelPicker from './TimeWheelPicker'
import { IconClock, IconDone, IconPlan, IconSkip } from './icons'

/** 视图由侧栏控制，页面本身不再维护切换状态 */
type View = 'today' | 'settings' | 'stats'

interface ActivityPageProps {
  view: View
  /** 助手抽屉里保存了建议后由外层加一，这里静默补一次列表与统计 */
  reloadSignal?: number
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

export default function ActivityPage({ view, reloadSignal }: ActivityPageProps) {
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

  /**
   * 抽屉里保存助手建议后只补列表与统计。
   *
   * 不走整页 load：那条路会把 loadState 打回 loading，整页骨架闪一下；
   * 保存成功已经有提示，这里安静地换掉数据即可。
   */
  const reloadItems = useCallback(async () => {
    try {
      const [list, weekly] = await Promise.all([listActivities(date), fetchWeeklyStats(weekStartOf())])
      setItems(list.items)
      setStats(weekly)
    } catch {
      // 静默失败：抽屉已经告诉用户保存成功，下次切换视图会重新拉全量
    }
  }, [date])

  // 用 ref 转一手，Signal 变化时总能拿到当前日期对应的那份实现
  const reloadRef = useRef(reloadItems)
  useEffect(() => {
    reloadRef.current = reloadItems
  }, [reloadItems])

  useEffect(() => {
    if (!reloadSignal) return
    void reloadRef.current()
  }, [reloadSignal])

  // 操作成功提示只短暂出现，自动消失；错误提示仍常驻
  useEffect(() => {
    if (!actionMessage) return
    const timer = window.setTimeout(() => setActionMessage(null), 3000)
    return () => window.clearTimeout(timer)
  }, [actionMessage])

  // 保存成功提示只短暂出现，自动消失，错误提示仍常驻
  useEffect(() => {
    if (!settingsSaved) return
    const timer = window.setTimeout(() => setSettingsSaved(null), 3000)
    return () => window.clearTimeout(timer)
  }, [settingsSaved])

  const summary = useMemo(() => {
    const done = items.filter((item) => item.status === 'completed').length
    const skipped = items.filter((item) => item.status === 'skipped').length
    const pending = items.filter(
      (item) => item.status === 'planned' || item.status === 'postponed',
    ).length
    return { total: items.length, done, skipped, pending }
  }, [items])

  // 当天仍待处理（待处理/已推迟）的模板活动，对应的模板标记为「已使用」并变暗
  const usedTemplateIds = useMemo(
    () =>
      new Set(
        items
          .filter(
            (item) =>
              item.template_id !== null &&
              (item.status === 'planned' || item.status === 'postponed'),
          )
          .map((item) => item.template_id as number),
      ),
    [items],
  )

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

  // 双柱按本周单项最大数量缩放：最高的一根贴顶，其余按比例，0 值只留一条细线
  const barMax = useMemo(
    () => Math.max(1, ...weekDays.map((day) => Math.max(day.completed, day.skipped))),
    [weekDays],
  )

  async function refresh() {
    const [list, weekly] = await Promise.all([listActivities(date), fetchWeeklyStats(weekStartOf())])
    setItems(list.items)
    setStats(weekly)
  }

  async function handleGenerate() {
    if (generating) return
    setGenerating(true)
    setActionError(null)
    setActionMessage(null)
    try {
      // 始终按当前设置重排今日安排：未处理的自动活动重新生成，手动使用模板加入的活动保留
      await generateActivities(date, true)
      await refresh()
      setActionMessage('已生成今天的安排。')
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
      setSettingsSaved('设置成功')
    } catch (err) {
      setSettingsError(err instanceof ApiError ? err.message : '保存失败，请稍后重试')
    } finally {
      setSavingSettings(false)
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
                  onClick={() => void handleGenerate()}
                  disabled={generating}
                >
                  {generating ? '生成中…' : '生成今日安排'}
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
                今天还没有安排。在下方「我的活动」里点「使用」，把活动添加到今天。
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
                        {item.description ? (
                          <p className="activity__desc">{item.description}</p>
                        ) : null}
                        {item.duration_minutes !== null ? (
                          <p className="activity__meta">预计约 {item.duration_minutes} 分钟</p>
                        ) : null}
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

          <ActivityTemplates
            date={date}
            usedTemplateIds={usedTemplateIds}
            onCreated={refresh}
          />
        </>
      ) : null}

      {loadState === 'ready' && view === 'settings' ? (
        <form className="card" onSubmit={handleSaveSettings} noValidate>
          <div className="card__header">
            <h2 className="card__title">时段设置</h2>
            <span className="hint">{settings?.updated_at ? `上次保存：${settings.updated_at}` : '尚未保存过'}</span>
          </div>

          <div className="form-grid">
            <TimeWheelPicker
              label="工作开始"
              value={draft.work_start}
              onChange={(value) => setDraft({ ...draft, work_start: value })}
            />
            <TimeWheelPicker
              label="工作结束"
              value={draft.work_end}
              onChange={(value) => setDraft({ ...draft, work_end: value })}
            />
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

            <TimeWheelPicker
              label="上午可活动（开始）"
              value={draft.morning_start}
              onChange={(value) => setDraft({ ...draft, morning_start: value })}
            />
            <TimeWheelPicker
              label="上午可活动（结束）"
              value={draft.morning_end}
              onChange={(value) => setDraft({ ...draft, morning_end: value })}
            />
            <div className="field" />

            <TimeWheelPicker
              label="下午可活动（开始）"
              value={draft.afternoon_start}
              onChange={(value) => setDraft({ ...draft, afternoon_start: value })}
            />
            <TimeWheelPicker
              label="下午可活动（结束）"
              value={draft.afternoon_end}
              onChange={(value) => setDraft({ ...draft, afternoon_end: value })}
            />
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
                <TimeWheelPicker
                  label="免打扰开始"
                  value={draft.quiet_start}
                  onChange={(value) => setDraft({ ...draft, quiet_start: value })}
                />
                <TimeWheelPicker
                  label="免打扰结束"
                  value={draft.quiet_end ?? '14:00'}
                  onChange={(value) => setDraft({ ...draft, quiet_end: value })}
                />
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
              {savingSettings ? '保存中…' : '保存'}
            </button>
            <button
              className="button"
              type="button"
              onClick={() => {
                setDraft(EMPTY_SETTINGS)
                setSettingsError(null)
                setSettingsSaved(null)
              }}
              disabled={savingSettings}
            >
              恢复默认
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
              <h2 className="card__title card__title--dot">每日完成情况</h2>
              <span className="hint">
                {stats ? `${stats.week_start} 至 ${stats.week_end}` : '本周'}
              </span>
            </div>

            {!stats ? (
              <p className="empty">本周还没有活动记录，生成安排并完成几次之后这里就会有数字。</p>
            ) : (
              <>
                <p className="chart__summary">
                  本周共 {stats.planned} 项安排，已完成 {stats.completed} 项
                </p>

                <div
                  className="chart"
                  role="img"
                  aria-label="本周每天的并排双柱：左柱为跳过数，右柱为完成数"
                >
                  {weekDays.map((day) => {
                    const done = day.completed
                    const skipped = day.skipped
                    // 最高的一根只到 88%，给上方数字留出空隙；最小值兜到 9%，免得 1 和 4 看起来一样
                    const heightOf = (n: number) =>
                      n > 0 ? Math.max(9, Math.round((n / barMax) * 88)) : 0
                    const detail = `${weekdayLabel(day.date)} ${formatDateLabel(day.date)}：计划 ${day.planned} · 完成 ${done} · 推迟 ${day.postponed} · 跳过 ${skipped}`
                    return (
                      <div className="chart__col" key={day.date} title={detail}>
                        <span className="chart__value">{done}</span>
                        <span className="chart__bars">
                          <i
                            className={`chart__bar chart__bar--skip${skipped > 0 ? '' : ' chart__bar--zero'}`}
                            style={skipped > 0 ? { height: `${heightOf(skipped)}%` } : undefined}
                          />
                          <i
                            className={`chart__bar chart__bar--done${done > 0 ? '' : ' chart__bar--zero'}`}
                            style={done > 0 ? { height: `${heightOf(done)}%` } : undefined}
                          />
                        </span>
                        <span className="chart__label">{weekdayLabel(day.date)}</span>
                      </div>
                    )
                  })}
                </div>

                <p className="chart__legend">
                  <span>
                    <i className="chart__dot chart__dot--skip" />
                    跳过
                  </span>
                  <span>
                    <i className="chart__dot chart__dot--done" />
                    完成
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
