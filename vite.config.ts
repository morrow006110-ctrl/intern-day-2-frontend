import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')

  return {
    plugins: [react()],
    server: {
      // 容器内必须监听 0.0.0.0，宿主机映射端口才能访问到
      host: '0.0.0.0',
      port: 5173,
      strictPort: true,
      proxy: {
        // 浏览器只访问 5173；/api/copilotkit 由 Vite 转给 CopilotKit Runtime。
        // 同源访问，前端与 Runtime 之间不涉及跨域；令牌只在服务端之间转发。
        '/api/copilotkit': {
          target: env.COPILOT_RUNTIME_URL || 'http://localhost:3001',
          changeOrigin: true,
        },
      },
    },
  }
})
