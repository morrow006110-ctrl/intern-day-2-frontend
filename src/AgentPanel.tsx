/**
 * Agent 入口抽屉。
 *
 * 本组件只负责「入口 + 容器」两件事：
 * - 只在登录后的页面渲染，退出登录时随 LedgerPage 一并卸载；
 * - 提供一个固定尺寸的容器，供后续接入对话内容使用。
 *
 * 这里刻意不放输入框：Agent 服务还没接入，放一个按了没反应的输入框属于假界面。
 * 等后端 /agent 跑通后，把 CopilotKit 的对话组件挂到 __body 内即可。
 */

import { useEffect, useRef } from 'react'
import type { User } from './api'

interface AgentPanelProps {
  open: boolean
  onClose: () => void
  user: User
}

export default function AgentPanel({ open, onClose, user }: AgentPanelProps) {
  const closeRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!open) return
    closeRef.current?.focus()

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  if (!open) return null

  return (
    <div className="agent-drawer" role="dialog" aria-modal="true" aria-label="AI 助手">
      <div className="agent-drawer__backdrop" onClick={onClose} />

      <aside className="agent-drawer__panel">
        <header className="agent-drawer__header">
          <div>
            <h2 className="agent-drawer__title">AI 助手</h2>
            <p className="agent-drawer__subtitle">{user.display_name}（{user.username}）</p>
          </div>
          <button
            className="button button--small"
            type="button"
            onClick={onClose}
            ref={closeRef}
          >
            关闭
          </button>
        </header>

        <div className="agent-drawer__body">
          <span className="agent-drawer__badge">待接入</span>
          <p className="agent-drawer__text">
            入口已就位。Agent 服务接入后，可在这里用对话查询和记录账目。
          </p>
          <p className="agent-drawer__contract">
            接口约定 <code>POST /agent</code>，凭证与 <code>/auth/me</code> 相同
          </p>
        </div>
      </aside>
    </div>
  )
}
