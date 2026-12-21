/**
 * 每日总结页面。
 *
 * 数据完全来自后端：日报由 ARQ worker 在后台生成并落库，这里只读结果。
 * 状态没有结束（排队 / 生成中）时用简单轮询刷新，超过一定次数就停下来，
 * 提示用户手动补跑，避免一个失败的 Redis 任务让页面永远转圈。
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import {
  ApiError,
  fetchDailyReport,
  generateDailyReport,
  lastFinishedDay,
  shiftDay,
  weekdayLabel,
  type DailyReport,
  type DailyReportStatus,
} from './api'
import { IconChevronLeft, IconChevronRight, IconClock, IconDone, IconPlan, IconSkip } from './icons'

const POLL_INTERVAL_MS = 3000
/** 3 秒一次、最多 40 次 ≈ 2 分钟，超过就认为任务卡住了 */
const POLL_LIMIT = 40

type LoadState = 'loading' | 'ready' | 'error'

const STATUS_LABEL: Record<DailyReportStatus, string> = {
  not_generated: '未生成',
  pending: '已排队',
  generating: '生成中',
  completed: '已生成',
  failed: '生成失败',
}

function isRunning(status: DailyReportStatus): boolean {
  return status === 'pending' || status === 'generating'
}

export default function ReportPage() {
  const [date, setDate] = useState<string>(lastFinishedDay)
  const [report, setReport] = useState<DailyReport | null>(null)
  const [state, setState] = useState<LoadState>('loading')
  const [error, setError] = useState<string | null>(null)
  const [triggering, setTriggering] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [pollCount, setPollCount] = useState(0)
  // 切换日期时丢弃旧请求的结果，避免慢响应把新日期的数据覆盖掉
  const requestRef = useRef(0)

  const load = useCallback(async (target: string, silent = false) => {
    const ticket = requestRef.current + 1
    requestRef.current = ticket
    if (!silent) {
      setState('loading')
      setError(null)
    }
    try {
      const next = await fetchDailyReport(target)
      if (requestRef.current !== ticket) return
      setReport(next)
      setState('ready')
    } catch (err) {
      if (requestRef.current !== ticket) return
      setError(err instanceof ApiError ? err.message : '加载失败，请稍后重试')
      setState('error')
    }
  }, [])

  useEffect(() => {
    void load(date)
  }, [date, load])

  // 排队中或生成中：定时补拉一次，形成轮询链。
  // 失败后也继续看一会儿——worker 会在 30 秒后自动重试，页面不该停在「失败」不动。
  useEffect(() => {
    if (!report) return
    if (!isRunning(report.status) && report.status !== 'failed') return
    if (pollCount >= POLL_LIMIT) return
    const timer = window.setTimeout(async () => {
      try {
        const next = await fetchDailyReport(date)
        setReport(next)
        // 任务已经落地或已失败，「已排入队列」这句话就过期了，留着会和状态徽章打架。
        if (next.status === 'completed' || next.status === 'failed') setNotice(null)
      } catch {
        // 单次失败不打断轮询，下一次继续；超过次数会自然停下
      }
      setPollCount((value) => value + 1)
    }, POLL_INTERVAL_MS)
    return () => window.clearTimeout(timer)
  }, [report, date, pollCount])

  const goDay = useCallback((offset: number) => {
    const next = shiftDay(date, offset)
    if (next > lastFinishedDay()) return
    setDate(next)
    setPollCount(0)
    setReport(null)
    setNotice(null)
  }, [date])

  const handleGenerate = useCallback(async () => {
    if (triggering) return
    setTriggering(true)
    setNotice(null)
    try {
      const result = await generateDailyReport(date)
      if (result.report) setReport(result.report)
      else await load(date, true)
      setPollCount(0)
      setNotice(
        result.status === 'exists'
          ? '这一天的日报已经生成过了，不会重复生成。'
          : result.deduped
            ? '队列里已经有这一天的任务了，稍等几秒。'
            : '已排入队列，后台马上开始生成。',
      )
    } catch (err) {
      setNotice(err instanceof ApiError ? err.message : '触发失败，请稍后再试')
    } finally {
      setTriggering(false)
    }
  }, [date, load, triggering])

  const stats = report?.stats ?? null
  const status = report?.status ?? 'not_generated'
  const running = isRunning(status)
  const stalled = running && pollCount >= POLL_LIMIT
  const canStepNext = shiftDay(date, 1) <= lastFinishedDay()

  // 按钮文案跟着状态走，用两三个字说明「按下会发生什么」。
  // 显示「已生成」或「生成中」时按钮不可点，避免出现「点了没反应」的错觉。
  const actionText = triggering
    ? '提交中'
    : stalled
      ? '刷新'
      : status === 'pending'
        ? '排队中'
        : running
          ? '生成中'
          : status === 'failed'
            ? '重试'
            : '生成'
  const actionDisabled = triggering || (running && !stalled)
  // 任务书要求把「无活动记录」和「已生成」分开：这一天没有任何记录时，
  // 徽章不写「已生成」，否则容易被读成「这一天有安排且都处理好了」。
  const noActivity = status === 'completed' && stats !== null && stats.planned_count === 0
  // 读取失败时不能继续显示「未生成」，否则会被读成这一天确实没有日报
  const badgeText =
    state === 'error' ? '加载失败' : noActivity ? '无活动记录' : STATUS_LABEL[status]
  const badgeModifier = state === 'error' ? 'failed' : noActivity ? 'empty' : status
  const onAction = stalled
    ? () => {
        setPollCount(0)
        void load(date, true)
      }
    : () => void handleGenerate()

  return (
    <div className="report">
      <section className="stats stats--four" aria-label="当日活动汇总">
        <div className="stat">
          <span className="stat__icon stat__icon--blue">
            <IconPlan size={17} />
          </span>
          <span className="stat__body">
            <span className="stat__value">{stats ? stats.planned_count : '—'}</span>
            <span className="stat__label">当天计划</span>
          </span>
        </div>
        <div className="stat">
          <span className="stat__icon stat__icon--sage">
            <IconDone size={17} />
          </span>
          <span className="stat__body">
            <span className="stat__value stat__value--income">
              {stats ? stats.completed_count : '—'}
            </span>
            <span className="stat__label">已完成</span>
          </span>
        </div>
        <div className="stat">
          <span className="stat__icon stat__icon--rose">
            <IconSkip size={17} />
          </span>
          <span className="stat__body">
            <span className="stat__value stat__value--expense">
              {stats ? stats.skipped_count : '—'}
            </span>
            <span className="stat__label">已跳过</span>
          </span>
        </div>
        <div className="stat">
          <span className="stat__icon stat__icon--tan">
            <IconClock size={17} />
          </span>
          <span className="stat__body">
            <span className="stat__value">{stats ? stats.unfinished_count : '—'}</span>
            <span className="stat__label">未处理</span>
          </span>
        </div>
      </section>

      <section className="card">
        <div className="card__header">
          <h2 className="card__title card__title--dot">活动日报</h2>
          <span className={`report__badge report__badge--${badgeModifier}`}>{badgeText}</span>
        </div>

        <div className="report__bar">
          <div className="report__days">
            <button
              className="report__step"
              type="button"
              onClick={() => goDay(-1)}
              aria-label="看前一天"
              title="看前一天"
            >
              <IconChevronLeft size={16} />
            </button>
            <span className="report__date">
              {date} · {weekdayLabel(date)}
            </span>
            <button
              className="report__step"
              type="button"
              onClick={() => goDay(1)}
              disabled={!canStepNext}
              aria-label="看后一天"
              title="看后一天"
            >
              <IconChevronRight size={16} />
            </button>
          </div>
          {state === 'error' || status === 'completed' ? null : (
            <button
              className="button button--small button--primary"
              type="button"
              onClick={onAction}
              disabled={actionDisabled}
            >
              {actionText}
            </button>
          )}
        </div>

        {notice ? <p className="report__notice">{notice}</p> : null}

        {state === 'loading' ? <p className="empty">正在读取这一天的日报…</p> : null}
        {state === 'error' ? (
          <p className="report__error">
            <span>{error ?? '加载失败'}</span>
            <button className="button button--small" type="button" onClick={() => void load(date)}>
              重试
            </button>
          </p>
        ) : null}

        {state === 'ready' && report ? (
          <>
            {status === 'not_generated' ? (
              <p className="empty">
                这一天还没有生成日报。系统每天 00:05 自动生成前一天的总结，也可以点右上角的
                「生成」现在就补出来。
              </p>
            ) : null}

            {running ? (
              <p className="empty">
                {stalled
                  ? '等了比较久还没完成，可能是后台任务卡住了。可以点「刷新」再看一眼，或者稍后回来。'
                  : '后台正在生成这一天的总结，页面会自动刷新，不用一直等在这里。'}
              </p>
            ) : null}

            {status === 'failed' ? (
              <p className="report__error">
                {report.error_hint ?? '后台生成失败'}。可以稍等一会儿刷新看看（系统会自动重试），
                或者点「重试」立刻再来一次。
              </p>
            ) : null}

            {stats ? (
              <p className="report__note">
                推迟操作 {stats.postpone_count} 次（单独计数，可能与完成数重叠）；久坐时长：
                {stats.sitting_note}
              </p>
            ) : null}
          </>
        ) : null}
      </section>

      {status === 'completed' ? (
        <section className="card">
          <h3 className="report__label">这一天怎么样</h3>
          <p className="report__text">{report?.summary}</p>
          <h3 className="report__label">下次可以试试</h3>
          <p className="report__text">{report?.suggestion}</p>
          {report?.generated_at ? (
            <p className="report__stamp">生成于 {report.generated_at}</p>
          ) : null}
        </section>
      ) : null}
    </div>
  )
}
