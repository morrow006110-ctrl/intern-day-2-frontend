/**
 * 「我的活动模板」区域，嵌在今日安排页里。
 *
 * 可查看、新增、编辑、归档当前登录用户自己的模板，并选日期/时间从模板
 * 复制出一条普通活动。所有校验以后端为准：保存失败时保留用户输入并展示后端原因。
 */

import { useCallback, useEffect, useState, type FormEvent } from 'react'
import {
  ApiError,
  archiveActivityTemplate,
  createActivityFromTemplate,
  createActivityTemplate,
  listActivityTemplates,
  updateActivityTemplate,
  type ActivityTemplate,
} from './api'
import { IconPlus } from './icons'

interface ActivityTemplatesProps {
  /** 当前查看的日期，从模板添加时作为默认日期 */
  date: string
  /** 当天安排里已存在的模板活动：对应模板置灰并显示「已使用」 */
  usedTemplateIds?: ReadonlySet<number>
  /** 创建成功后刷新父级今日安排与统计 */
  onCreated: () => Promise<void> | void
}

type FormState =
  | { mode: 'closed' }
  | { mode: 'create' }
  | { mode: 'edit'; template: ActivityTemplate }

/** 空字符串表示不设置时长；其余必须是 1-480 的整数分钟 */
function parseDuration(raw: string): { ok: true; value: number | null } | { ok: false } {
  const text = raw.trim()
  if (!text) return { ok: true, value: null }
  if (!/^\d+$/.test(text)) return { ok: false }
  const value = Number(text)
  if (value < 1 || value > 480) return { ok: false }
  return { ok: true, value }
}

const DURATION_ERROR = '建议时长请填 1 到 480 之间的分钟数，或留空'

export default function ActivityTemplates({
  date,
  usedTemplateIds,
  onCreated,
}: ActivityTemplatesProps) {
  const [templates, setTemplates] = useState<ActivityTemplate[]>([])
  const [loadState, setLoadState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [loadError, setLoadError] = useState<string | null>(null)

  const [form, setForm] = useState<FormState>({ mode: 'closed' })
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [durationText, setDurationText] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState<string | null>(null)

  const [usingId, setUsingId] = useState<number | null>(null)
  const [archiveTarget, setArchiveTarget] = useState<ActivityTemplate | null>(null)
  const [busyId, setBusyId] = useState<number | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const loadTemplates = useCallback(async () => {
    try {
      const data = await listActivityTemplates()
      setTemplates(data.items)
      setLoadState('ready')
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : '加载失败，请稍后重试')
      setLoadState('error')
    }
  }, [])

  useEffect(() => {
    void loadTemplates()
  }, [loadTemplates])

  // 操作成功提示只短暂出现，避免长期占据卡片顶部
  useEffect(() => {
    if (!message) return
    const timer = window.setTimeout(() => setMessage(null), 3000)
    return () => window.clearTimeout(timer)
  }, [message])

  function retryTemplates() {
    setLoadError(null)
    setLoadState('loading')
    void loadTemplates()
  }

  function openCreate() {
    setMessage(null)
    setActionError(null)
    setFormError(null)
    setTitle('')
    setDescription('')
    setDurationText('')
    setArchiveTarget(null)
    setForm({ mode: 'create' })
  }

  function openEdit(template: ActivityTemplate) {
    setMessage(null)
    setActionError(null)
    setFormError(null)
    setTitle(template.title)
    setDescription(template.description)
    setDurationText(
      template.suggested_duration_minutes === null
        ? ''
        : String(template.suggested_duration_minutes),
    )
    setArchiveTarget(null)
    setForm({ mode: 'edit', template })
  }

  function closeForm() {
    setForm({ mode: 'closed' })
    setFormError(null)
  }

  async function submitTemplateForm(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (form.mode === 'closed' || submitting) return

    const cleanTitle = title.trim()
    const cleanDescription = description.trim()
    if (!cleanTitle) {
      setFormError('请填写活动名称')
      return
    }
    const duration = parseDuration(durationText)
    if (!duration.ok) {
      setFormError(DURATION_ERROR)
      return
    }

    const payload = {
      title: cleanTitle,
      description: cleanDescription,
      suggested_duration_minutes: duration.value,
    }
    setFormError(null)
    setSubmitting(true)
    try {
      if (form.mode === 'create') {
        const saved = await createActivityTemplate(payload)
        setTemplates((current) => [saved, ...current])
        setMessage(`已保存「${saved.title}」。`)
      } else {
        const saved = await updateActivityTemplate(form.template.id, payload)
        setTemplates((current) =>
          current.map((item) => (item.id === saved.id ? saved : item)),
        )
        setMessage(`已更新「${saved.title}」。`)
      }
      setForm({ mode: 'closed' })
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : '保存失败，请稍后重试')
    } finally {
      setSubmitting(false)
    }
  }

  async function applyTemplate(template: ActivityTemplate) {
    if (usingId !== null) return
    setMessage(null)
    setActionError(null)
    setArchiveTarget(null)
    setForm({ mode: 'closed' })
    setUsingId(template.id)
    try {
      const created = await createActivityFromTemplate({
        template_id: template.id,
        date,
      })
      await onCreated()
      setMessage(`已添加「${template.title}」到 ${created.scheduled_at}。`)
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : '添加失败，请稍后重试')
    } finally {
      setUsingId(null)
    }
  }

  async function confirmArchive(template: ActivityTemplate) {
    if (busyId !== null) return
    setBusyId(template.id)
    setActionError(null)
    try {
      await archiveActivityTemplate(template.id)
      setTemplates((current) => current.filter((item) => item.id !== template.id))
      setArchiveTarget(null)
      setMessage(`已删除「${template.title}」。`)
    } catch (err) {
      setActionError(err instanceof ApiError ? err.message : '删除失败，请稍后重试')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section className="card" aria-label="我的活动">
      <div className="card__header">
        <h2 className="card__title card__title--dot">我的活动</h2>
        <button
          className="icon-button"
          type="button"
          aria-label="新增活动"
          title="新增活动"
          onClick={openCreate}
          disabled={form.mode !== 'closed'}
        >
          <IconPlus size={18} />
        </button>
      </div>

      {message ? (
        <p className="alert alert--ok" role="status">
          {message}
        </p>
      ) : null}
      {actionError ? (
        <p className="alert alert--error" role="alert">
          {actionError}
        </p>
      ) : null}

      {form.mode !== 'closed' ? (
        <form className="template-form" onSubmit={submitTemplateForm} noValidate>
          <p className="template-form__title">
            {form.mode === 'create' ? '新增活动' : `编辑「${form.template.title}」`}
          </p>
          <div className="form-grid">
            <label className="field">
              <span className="field__label">活动名称</span>
              <input
                className="input"
                value={title}
                maxLength={40}
                placeholder="例如：接水休息"
                onChange={(event) => setTitle(event.target.value)}
              />
            </label>
            <label className="field">
              <span className="field__label">简短说明（可留空）</span>
              <input
                className="input"
                value={description}
                maxLength={120}
                placeholder="一句话说明做什么"
                onChange={(event) => setDescription(event.target.value)}
              />
            </label>
            <label className="field">
              <span className="field__label">建议时长（分钟，可留空）</span>
              <input
                className="input"
                type="number"
                inputMode="numeric"
                min="1"
                max="480"
                value={durationText}
                placeholder="例如：5"
                onChange={(event) => setDurationText(event.target.value)}
              />
            </label>
          </div>
          {formError ? (
            <p className="alert alert--error" role="alert">
              {formError}
            </p>
          ) : null}
          <div className="inline-actions">
            <button className="button button--primary" type="submit" disabled={submitting}>
              {submitting ? '保存中…' : form.mode === 'create' ? '保存' : '保存修改'}
            </button>
            <button className="button" type="button" onClick={closeForm} disabled={submitting}>
              取消编辑
            </button>
          </div>
        </form>
      ) : null}


      {loadState === 'loading' ? <p className="hint">正在读取…</p> : null}

      {loadState === 'error' ? (
        <div className="alert alert--error" role="alert">
          <span>{loadError ?? '加载失败'}</span>
          <button className="button button--ghost" type="button" onClick={retryTemplates}>
            重试
          </button>
        </div>
      ) : null}

      {loadState === 'ready' && templates.length === 0 ? (
        <p className="empty">还没有常用活动。把常用活动保存下来，下次安排时可直接选用。</p>
      ) : null}

      {loadState === 'ready' && templates.length > 0 ? (
        <ul className="template-list">
          {templates.map((template) => {
            const used = usedTemplateIds?.has(template.id) ?? false
            return (
            <li
              className={`template-item${used ? ' template-item--used' : ''}`}
              key={template.id}
            >
              <div className="template-item__body">
                <div className="template-item__head">
                  <span className="template-item__title">{template.title}</span>
                  {template.suggested_duration_minutes !== null ? (
                    <span className="template-item__meta">
                      建议约 {template.suggested_duration_minutes} 分钟
                    </span>
                  ) : null}
                  {used ? <span className="tag tag--used">已使用</span> : null}
                </div>
                {template.description ? (
                  <p className="template-item__desc">{template.description}</p>
                ) : null}
              </div>

              {archiveTarget?.id === template.id ? (
                <div className="template-item__confirm">
                  <span className="hint">删除后不再可选，已创建的活动不受影响。</span>
                  <div className="inline-actions">
                    <button
                      className="button button--small button--primary"
                      type="button"
                      onClick={() => void confirmArchive(template)}
                      disabled={busyId !== null}
                    >
                      {busyId === template.id ? '删除中…' : '确认删除'}
                    </button>
                    <button
                      className="button button--small"
                      type="button"
                      onClick={() => setArchiveTarget(null)}
                      disabled={busyId !== null}
                    >
                      先不删除
                    </button>
                  </div>
                </div>
              ) : (
                <div className="template-item__actions">
                  <button
                    className={`button button--small${used ? '' : ' button--primary'}`}
                    type="button"
                    onClick={() => void applyTemplate(template)}
                    disabled={busyId !== null || usingId !== null || used}
                  >
                    {usingId === template.id ? '添加中…' : used ? '已使用' : '使用'}
                  </button>
                  <button
                    className="button button--small"
                    type="button"
                    onClick={() => openEdit(template)}
                    disabled={busyId !== null}
                  >
                    编辑
                  </button>
                  <button
                    className="button button--small button--ghost"
                    type="button"
                    onClick={() => {
                      setActionError(null)
                      setArchiveTarget(template)
                    }}
                    disabled={busyId !== null}
                  >
                    删除
                  </button>
                </div>
              )}
            </li>
            )
          })}
        </ul>
      ) : null}
    </section>
  )
}
