/**
 * 点击弹出滑动选择「时 / 分」的时间选择器。
 *
 * 设置页只显示当前时间的紧凑字段；点开后在弹层里用两列数字滚轮选时、分，
 * 点「确定」才写回并关闭弹层，点「取消」或遮罩则不改变原值。
 * 滚动停下后自动吸附到中间高亮行，不使用原生 type=time 的钟表盘。
 */

import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { IconChevronRight, IconClock } from './icons'

// 必须与 index.css 里 .time-wheel__item 的高度一致，滚动位置才能算出正确下标
const ITEM_HEIGHT = 48
const HOURS = Array.from({ length: 24 }, (_, index) => String(index).padStart(2, '0'))
const MINUTES = Array.from({ length: 60 }, (_, index) => String(index).padStart(2, '0'))

interface WheelColumnProps {
  ariaLabel: string
  items: string[]
  unit: string
  index: number
  onIndexChange: (index: number) => void
}

function WheelColumn({ ariaLabel, items, unit, index, onIndexChange }: WheelColumnProps) {
  const ref = useRef<HTMLDivElement>(null)
  const timer = useRef<number | null>(null)
  const indexRef = useRef(index)

  useEffect(() => {
    indexRef.current = index
  }, [index])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    if (Math.round(el.scrollTop / ITEM_HEIGHT) !== index) {
      el.scrollTop = index * ITEM_HEIGHT
    }
  }, [index])

  useEffect(
    () => () => {
      if (timer.current !== null) window.clearTimeout(timer.current)
    },
    [],
  )

  function handleScroll() {
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(() => {
      timer.current = null
      const el = ref.current
      if (!el) return
      const next = Math.max(
        0,
        Math.min(items.length - 1, Math.round(el.scrollTop / ITEM_HEIGHT)),
      )
      if (next !== indexRef.current) onIndexChange(next)
    }, 90)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
    event.preventDefault()
    const delta = event.key === 'ArrowDown' ? 1 : -1
    const next = Math.max(0, Math.min(items.length - 1, index + delta))
    if (next !== index) onIndexChange(next)
  }

  return (
    <div
      className="time-wheel__col"
      ref={ref}
      role="listbox"
      aria-label={ariaLabel}
      tabIndex={0}
      onScroll={handleScroll}
      onKeyDown={handleKeyDown}
    >
      {items.map((item, itemIndex) => (
        <button
          key={item}
          className={`time-wheel__item${itemIndex === index ? ' time-wheel__item--active' : ''}`}
          type="button"
          role="option"
          aria-selected={itemIndex === index}
          tabIndex={-1}
          onClick={() => onIndexChange(itemIndex)}
        >
          <span className="time-wheel__num">{item}</span>
          <span className="time-wheel__unit" aria-hidden="true">
            {unit}
          </span>
        </button>
      ))}
    </div>
  )
}

export interface TimeWheelPickerProps {
  label: string
  /** HH:MM */
  value: string
  onChange: (value: string) => void
}

function parseTime(value: string): { hour: number; minute: number } {
  const [rawHour = '0', rawMinute = '0'] = value.split(':')
  const hour = Number(rawHour)
  const minute = Number(rawMinute)
  return {
    hour: Number.isFinite(hour) ? Math.max(0, Math.min(23, hour)) : 0,
    minute: Number.isFinite(minute) ? Math.max(0, Math.min(59, minute)) : 0,
  }
}

function formatTime(hour: number, minute: number): string {
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

export default function TimeWheelPicker({ label, value, onChange }: TimeWheelPickerProps) {
  const { hour, minute } = parseTime(value)
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState({ hour, minute })

  function openPicker() {
    setDraft({ hour, minute })
    setOpen(true)
  }

  function cancel() {
    setOpen(false)
  }

  function confirm() {
    onChange(formatTime(draft.hour, draft.minute))
    setOpen(false)
  }

  useEffect(() => {
    if (!open) return
    function handleKey(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [open])

  const draftText = formatTime(draft.hour, draft.minute)

  return (
    <div className="field">
      <span className="field__label">{label}</span>
      <button
        className="time-field"
        type="button"
        aria-label={`${label} ${value}，点击选择时间`}
        aria-haspopup="dialog"
        onClick={openPicker}
      >
        <IconClock size={15} />
        <span className="time-field__value">{value}</span>
        <IconChevronRight size={14} className="time-field__arrow" />
      </button>

      {open
        ? createPortal(
            <div className="time-picker" role="dialog" aria-modal="true" aria-label={label}>
              <div className="time-picker__backdrop" onClick={cancel} />
              <div className="time-picker__panel">
                <p className="time-picker__title">{label}</p>
                <p className="time-picker__summary" aria-live="polite">
                  {draftText}
                </p>

                <div className="time-wheel" role="group" aria-label={`${label} 时和分`}>
                  <div className="time-wheel__body">
                    <span className="time-wheel__band" aria-hidden="true" />
                    <WheelColumn
                      ariaLabel={`${label} 小时`}
                      items={HOURS}
                      unit="时"
                      index={draft.hour}
                      onIndexChange={(next) =>
                        setDraft((current) => ({ ...current, hour: next }))
                      }
                    />
                    <WheelColumn
                      ariaLabel={`${label} 分钟`}
                      items={MINUTES}
                      unit="分"
                      index={draft.minute}
                      onIndexChange={(next) =>
                        setDraft((current) => ({ ...current, minute: next }))
                      }
                    />
                  </div>
                </div>

                <div className="time-picker__actions">
                  <button className="button time-picker__cancel" type="button" onClick={cancel}>
                    取消
                  </button>
                  <button
                    className="button button--primary time-picker__confirm"
                    type="button"
                    onClick={confirm}
                  >
                    确定
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  )
}
