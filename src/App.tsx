import { useCallback, useEffect, useState } from 'react'
import { clearToken, fetchMe, getToken, setUnauthorizedHandler, type User } from './api'
import LedgerPage from './LedgerPage'
import LoginPage from './LoginPage'

type Status = 'checking' | 'anonymous' | 'authenticated'

export default function App() {
  const [status, setStatus] = useState<Status>('checking')
  const [user, setUser] = useState<User | null>(null)

  // 任意接口返回 401 时的统一处理：清理本地状态并回登录页
  const handleUnauthorized = useCallback(() => {
    clearToken()
    setUser(null)
    setStatus('anonymous')
  }, [])

  useEffect(() => {
    setUnauthorizedHandler(handleUnauthorized)
    return () => setUnauthorizedHandler(null)
  }, [handleUnauthorized])

  // 刷新页面时先向后端重新校验，不能只靠前端标志认定已登录
  useEffect(() => {
    let cancelled = false

    async function verifySession() {
      if (!getToken()) {
        setStatus('anonymous')
        return
      }
      try {
        const me = await fetchMe()
        if (cancelled) return
        setUser(me)
        setStatus('authenticated')
      } catch {
        if (cancelled) return
        clearToken()
        setUser(null)
        setStatus('anonymous')
      }
    }

    void verifySession()
    return () => {
      cancelled = true
    }
  }, [])

  if (status === 'checking') {
    return (
      <div className="page page--centered">
        <p className="hint">正在校验登录状态…</p>
      </div>
    )
  }

  if (status === 'anonymous' || !user) {
    return (
      <LoginPage
        onSuccess={(nextUser) => {
          setUser(nextUser)
          setStatus('authenticated')
        }}
      />
    )
  }

  return (
    <LedgerPage
      user={user}
      onLogout={() => {
        clearToken()
        setUser(null)
        setStatus('anonymous')
      }}
    />
  )
}
