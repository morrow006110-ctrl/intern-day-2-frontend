import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

// 前端单元测试：jsdom 下跑组件与接口封装，CSS 规则用 ?raw 文本断言，不启动浏览器
export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.{ts,tsx}'],
    restoreMocks: true,
  },
})
