import { useCallback, useEffect, useState } from 'react'
import ActivityPage from './ActivityPage'
import { clearToken, fetchMe, getToken, setUnauthorizedHandler, type User } from './api'
import LedgerPage from './LedgerPage'
import LoginPage from './LoginPage'

type Status = 'checking' | 'anonymous' | 'authenticated'
type Tab = 'activity' | 'ledger'

const TAB_LABEL: Record<Tab, string> = {
  activity: '活动助手',
  ledger: '记账本',
}

export default function App() {
  const [status, setStatus] = useState<Status>('checking')
  const [user, setUser] = useState<User | null>(null)
  // 默认进入今天要交付的活动助手，记账本保留为第二个入口
  const [tab, setTab] = useState<Tab>('activity')

  // 任意接口返回 401 时的统一处理：清理本地状态并回登录页
  const handleUnauthorized = useCallback(() => {
    clearToken()
    setUser(null)
    setStatus('anonymous')
  }, [])

  const handleLogout = useCallback(() => {
    clearToken()
    setUser(null)
    setStatus('anonymous')
    setTab('activity')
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
    <div className="app-shell">
      <nav className="app-tabs" aria-label="功能切换">
        {(Object.keys(TAB_LABEL) as Tab[]).map((key) => (
          <button
            key={key}
            type="button"
            className={`app-tabs__item ${tab === key ? 'is-active' : ''}`}
            onClick={() => setTab(key)}
            aria-current={tab === key ? 'page' : undefined}
          >
            {TAB_LABEL[key]}
          </button>
        ))}
      </nav>

      {tab === 'activity' ? (
        <ActivityPage user={user} onLogout={handleLogout} />
      ) : (
        <LedgerPage user={user} onLogout={handleLogout} />
      )}
    </div>
  )
}
