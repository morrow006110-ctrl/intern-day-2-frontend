import { afterEach, describe, expect, it } from 'vitest'
import { useState } from 'react'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import TimeWheelPicker from '../src/TimeWheelPicker'

afterEach(cleanup)

function Controlled({ initial = '09:30' }: { initial?: string }) {
  const [value, setValue] = useState(initial)
  return (
    <>
      <TimeWheelPicker label="工作开始" value={value} onChange={setValue} />
      <output data-testid="value">{value}</output>
    </>
  )
}

function openPicker() {
  fireEvent.click(screen.getByRole('button', { name: /工作开始/ }))
  return screen.getByRole('dialog', { name: '工作开始' })
}

describe('时间选择器', () => {
  it('平时只显示当前时间字段，点开后才出现弹层和时、分两列滚轮', () => {
    render(<Controlled />)

    expect(screen.getByRole('button', { name: /工作开始 09:30/ })).toBeTruthy()
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('listbox')).toBeNull()

    const dialog = openPicker()
    expect(within(dialog).getByText('09:30')).toBeTruthy()

    const hourCol = within(dialog).getByRole('listbox', { name: '工作开始 小时' })
    const minuteCol = within(dialog).getByRole('listbox', { name: '工作开始 分钟' })
    expect(within(hourCol).getAllByRole('option')).toHaveLength(24)
    expect(within(minuteCol).getAllByRole('option')).toHaveLength(60)

    const activeHour = within(hourCol)
      .getAllByRole('option')
      .find((option) => option.getAttribute('aria-selected') === 'true')
    const activeMinute = within(minuteCol)
      .getAllByRole('option')
      .find((option) => option.getAttribute('aria-selected') === 'true')
    expect(activeHour?.querySelector('.time-wheel__num')?.textContent).toBe('09')
    expect(activeMinute?.querySelector('.time-wheel__num')?.textContent).toBe('30')
  })

  it('滑动只改弹层预览，点确定才写回并关闭弹层', async () => {
    render(<Controlled />)
    openPicker()

    const hourCol = screen.getByRole('listbox', { name: '工作开始 小时' })
    hourCol.scrollTop = 10 * 48
    fireEvent.scroll(hourCol)
    await waitFor(() => expect(screen.getByText('10:30')).toBeTruthy())
    expect(screen.getByTestId('value').textContent).toBe('09:30')

    const minuteCol = screen.getByRole('listbox', { name: '工作开始 分钟' })
    minuteCol.scrollTop = 45 * 48
    fireEvent.scroll(minuteCol)
    await waitFor(() => expect(screen.getByText('10:45')).toBeTruthy())

    fireEvent.click(screen.getByRole('button', { name: '确定' }))
    expect(screen.getByTestId('value').textContent).toBe('10:45')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(screen.getByRole('button', { name: /工作开始 10:45/ })).toBeTruthy()
  })

  it('取消不改原值，再次打开会回到当前值', () => {
    render(<Controlled />)
    let dialog = openPicker()

    const hourCol = within(dialog).getByRole('listbox', { name: '工作开始 小时' })
    fireEvent.click(within(hourCol).getByRole('option', { name: '07' }))
    expect(within(dialog).getByText('07:30')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '取消' }))
    expect(screen.getByTestId('value').textContent).toBe('09:30')
    expect(screen.queryByRole('dialog')).toBeNull()

    dialog = openPicker()
    expect(within(dialog).getByText('09:30')).toBeTruthy()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('点击遮罩取消，方向键可以逐格微调后确定', () => {
    render(<Controlled initial="23:59" />)
    let dialog = openPicker()

    fireEvent.click(dialog.querySelector('.time-picker__backdrop') as HTMLElement)
    expect(screen.queryByRole('dialog')).toBeNull()

    dialog = openPicker()
    const hourCol = within(dialog).getByRole('listbox', { name: '工作开始 小时' })
    const minuteCol = within(dialog).getByRole('listbox', { name: '工作开始 分钟' })
    fireEvent.keyDown(hourCol, { key: 'ArrowUp' })
    fireEvent.keyDown(minuteCol, { key: 'ArrowUp' })
    expect(within(dialog).getByText('22:58')).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: '确定' }))
    expect(screen.getByTestId('value').textContent).toBe('22:58')
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})
