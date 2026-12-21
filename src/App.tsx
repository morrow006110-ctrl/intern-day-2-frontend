import { useCallback, useEffect, useRef, useState } from 'react'
import { App as CapacitorApp } from '@capacitor/app'
import { Capacitor } from '@capacitor/core'
import ActivityPage from './ActivityPage'
import AgentPanel from './AgentPanel'
import { clearToken, fetchMe, getToken, logout, setUnauthorizedHandler, type User } from './api'
import LedgerPage from './LedgerPage'
import LoginPage from './LoginPage'
import Logo from './Logo'
import ReportPage from './ReportPage'
import {
  IconChart,
  IconLogout,
  IconReport,
  IconRobot,
  IconSliders,
  IconToday,
  IconWallet,
} from './icons'

type Status = 'checking' | 'anonymous' | 'authenticated'

/** 侧栏入口：三个活动助手视图 + 每日总结 + 保留的记账本 */
type NavKey = 'today' | 'settings' | 'stats' | 'report' | 'ledger'

const NAV_ITEMS: { key: NavKey; label: string; hint: string; icon: typeof IconToday }[] = [
  { key: 'today', label: '今日安排', hint: '今天要做的事', icon: IconToday },
  { key: 'settings', label: '时段设置', hint: '什么时候可以起来走走', icon: IconSliders },
  { key: 'stats', label: '本周统计', hint: '这一周完成得怎么样', icon: IconChart },
  { key: 'report', label: '每日总结', hint: '后台自动生成的当天回顾', icon: IconReport },
  { key: 'ledger', label: '记账本', hint: '原来的收支记录', icon: IconWallet },
]

/** 标题下的一句鼓励，四个页面共用，不随分区变化 */
const ENCOURAGE = '慢一点也没关系，做了就算数'

function greetingOf(hour: number): string {
  if (hour < 6) return '夜深了'
  if (hour < 11) return '早上好'
  if (hour < 14) return '中午好'
  if (hour < 18) return '下午好'
  return '晚上好'
}

function todayLabel(): string {
  const now = new Date()
  const week = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'][now.getDay()]
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()} 年 ${month} 月 ${day} 日 · ${week}`
}

export default function App() {
  const [status, setStatus] = useState<Status>('checking')
  const [user, setUser] = useState<User | null>(null)
  // 默认进入今天要交付的活动助手，记账本保留为第四个入口
  const [nav, setNav] = useState<NavKey>('today')
  const [agentOpen, setAgentOpen] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)
  // 助手抽屉保存了建议后加一，让活动页补拉一次列表与统计
  const [activityRev, setActivityRev] = useState(0)
  // 手机上内容区自己滚动，切页时把它放回顶部，别带着上一页的滚动位置
  const mainRef = useRef<HTMLElement>(null)

  useEffect(() => {
    if (mainRef.current) mainRef.current.scrollTop = 0
  }, [nav])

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

  // Android 返回键：抽屉开着先关抽屉，二级页面先回今日安排，只有首页才退出应用
  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return
    let handle: { remove: () => Promise<void> } | null = null
    void CapacitorApp.addListener('backButton', () => {
      if (agentOpen) {
        setAgentOpen(false)
        return
      }
      if (nav !== 'today') {
        setNav('today')
        return
      }
      void CapacitorApp.exitApp()
    }).then((listener) => {
      handle = listener
    })
    return () => {
      void handle?.remove()
    }
  }, [agentOpen, nav])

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

  const handleLogout = useCallback(async () => {
    if (loggingOut) return
    setLoggingOut(true)
    try {
      await logout()
    } catch {
      // 凭证已失效也视为退出成功
    } finally {
      setLoggingOut(false)
      setAgentOpen(false)
      clearToken()
      setUser(null)
      setStatus('anonymous')
      setNav('today')
    }
  }, [loggingOut])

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
    <div className="shell">
      <div className="shell__window">
        <div className="shell__bar">
          <span className="shell__dots" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
          {/* 顶栏只放日期，所有页面都一样 */}
          <span className="shell__pill">{todayLabel()}</span>
        </div>

        <aside className="sidebar">
          <div className="sidebar__brand">
            <span className="sidebar__mark">
              <Logo size={42} />
            </span>
            <span className="sidebar__name">
              温隅工作台
              <em>WENYU WORKSPACE</em>
            </span>
          </div>

          <nav className="sidebar__nav" aria-label="功能切换">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon
              return (
                <button
                  key={item.key}
                  type="button"
                  className={`sidebar__item ${nav === item.key ? 'is-active' : ''}`}
                  onClick={() => setNav(item.key)}
                  aria-current={nav === item.key ? 'page' : undefined}
                  title={item.hint}
                >
                  <Icon size={17} />
                  <span>{item.label}</span>
                </button>
              )
            })}
          </nav>

          <div className="sidebar__foot">
            <div className="sidebar__user">
              <span className="sidebar__avatar" aria-hidden="true">
                {user.username.slice(0, 1).toUpperCase()}
              </span>
              {/* 只显示登录账号，不再显示用户自己填的昵称 */}
              <span className="sidebar__who">{user.username}</span>
            </div>
            <button
              className="sidebar__ghost"
              type="button"
              onClick={() => setAgentOpen(true)}
              aria-haspopup="dialog"
              aria-expanded={agentOpen}
            >
              <IconRobot size={16} />
              <span>AI 助手</span>
            </button>
            <button
              className="sidebar__ghost"
              type="button"
              onClick={() => void handleLogout()}
              disabled={loggingOut}
            >
              <IconLogout size={16} />
              <span>{loggingOut ? '退出中…' : '退出登录'}</span>
            </button>
          </div>
        </aside>

        <main className="main" ref={mainRef}>
          <header className="main__head">
            <h1 className="greeting">
              {greetingOf(new Date().getHours())}，{user.display_name}
            </h1>
            {/* 日期已移到顶栏，这里放一句鼓励，避免同一处出现两次日期 */}
            <p className="greeting__sub">{ENCOURAGE}</p>
          </header>

          {nav === 'ledger' ? (
            <LedgerPage />
          ) : nav === 'report' ? (
            <ReportPage />
          ) : (
            <ActivityPage view={nav} reloadSignal={activityRev} />
          )}
        </main>
      </div>

      <AgentPanel
        open={agentOpen}
        onClose={() => setAgentOpen(false)}
        user={user}
        onActivitiesSaved={() => setActivityRev((value) => value + 1)}
      />
    </div>
  )
}
