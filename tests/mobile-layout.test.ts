// @vitest-environment node
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const css = readFileSync(fileURLToPath(new URL('../src/index.css', import.meta.url)), 'utf8')
const html = readFileSync(fileURLToPath(new URL('../index.html', import.meta.url)), 'utf8')

/**
 * 移动端修复的样式守卫：
 * 真机 / 模拟器上的布局问题无法在 jsdom 里复现，这里锁定对应的关键规则，
 * 防止后续重构 CSS 时又把修复改没了。
 */
describe('移动端适配规则', () => {
  it('viewport 开启 viewport-fit=cover 并允许 WebView 使用安全区', () => {
    expect(html).toContain('viewport-fit=cover')
  })

  it('登录页矮视口下从顶部开始、整页可滚动，居中使用 margin-block:auto', () => {
    const page = css.match(/\.page--centered\s*\{[^}]*\}/)?.[0] ?? ''
    expect(page).toContain('min-height: 100dvh')
    const child = css.match(/\.page--centered > \*\s*\{[^}]*\}/)?.[0] ?? ''
    expect(child).toContain('margin-block: auto')
  })

  it('四边为刘海 / 手势条预留安全区', () => {
    expect(css).toContain('env(safe-area-inset-top)')
    expect(css).toContain('env(safe-area-inset-bottom)')
    expect(css).toContain('env(safe-area-inset-left)')
    expect(css).toContain('env(safe-area-inset-right)')
  })

  it('窄屏侧栏是两行网格：五项导航等分而不是横向滚动', () => {
    expect(css).toContain('@media (max-width: 900px)')
    expect(css).toContain('grid-template-columns: repeat(5, minmax(0, 1fr))')
    expect(css).toContain('height: 100dvh')
  })

  it('关闭 WebView 字体自动放大，避免系统字号放大后折行', () => {
    expect(css).toContain('text-size-adjust: 100%')
  })

  it('提示条里的重试按钮不折成竖排', () => {
    expect(css).toMatch(/\.alert > \.button\s*\{[^}]*white-space:\s*nowrap/)
    expect(css).toMatch(/\.report__error > \.button\s*\{[^}]*white-space:\s*nowrap/)
  })
})
