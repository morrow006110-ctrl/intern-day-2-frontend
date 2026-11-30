/**
 * Agent 对话抽屉。
 *
 * 分层：
 * - CopilotKitProvider：连本仓库的 CopilotKit Runtime（/api/copilotkit），
 *   注册标识 sedentary_assistant，与后端 Agent 的 name 一致；
 * - useAgent：拿到 AG-UI Agent 实例，消息由本组件自己渲染，
 *   因此「发送中」「失败」这些状态是显式控制的，不依赖预置组件的默认文案。
 *
 * 认证：Provider 不接收固定令牌，而是每次请求时从 localStorage 读当前令牌，
 * 通过 headers 交给 Runtime，Runtime 再原样转发给后端 /agent。
 * 后端始终是唯一鉴权方，前端隐藏入口不承担任何安全职责。
 */

import { useCallback, useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { CopilotKitProvider, useAgent } from '@copilotkit/react-core/v2'
import { ApiError, appendMessage, createConversation, fetchMe, getToken, type User } from './api'

const AGENT_ID = 'sedentary_assistant'
const RUNTIME_URL = '/api/copilotkit'
const MAX_QUESTION_LENGTH = 200

/** 每次请求都取当前令牌，退出登录后不会继续带着旧凭证 */
function authHeaders(): Record<string, string> {
  const token = getToken()
  return token ? { Authorization: `Bearer ${token}` } : {}
}

/** AG-UI 的 content 可能是字符串，也可能是内容片段数组 */
function messageText(message: unknown): string {
  const content = (message as { content?: unknown } | null)?.content
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map((part) =>
        part && typeof part === 'object' && 'text' in part ? String((part as { text?: unknown }).text ?? '') : '',
      )
      .join('')
  }
  return ''
}

/** 取最后一条助手消息的文本，作为写回后端的回复内容 */
function lastAssistantText(messages: unknown[]): string {
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index] as { role?: string } | null
    if (message?.role === 'assistant') {
      const text = messageText(message).trim()
      if (text) return text
    }
  }
  return ''
}

/** 不向界面暴露堆栈、类名或服务端细节，只给用户可判断的一句话 */
const RUN_FAILED_MESSAGE = '助手暂时没能回复，请稍后重试'

function describeRunError(error: unknown): string {
  if (error instanceof ApiError) return error.message
  const message = error instanceof Error ? error.message : ''
  if (/401|未登录|登录已失效|Unauthorized/i.test(message)) {
    return '登录已失效，请重新登录'
  }
  return RUN_FAILED_MESSAGE
}

/** RUN_ERROR 是事件流里的一条事件，不会让 runAgent 抛错，必须单独监听 */
function describeAgentError(event: { message?: string; code?: string }): string {
  const detail = `${event?.message ?? ''} ${event?.code ?? ''}`
  if (/401|未登录|登录已失效|Unauthorized/i.test(detail)) {
    return '登录已失效，请重新登录'
  }
  // 原始信息只进控制台，便于排查；不含密钥，也不上屏
  console.warn('[agent] 运行失败：', event?.code ?? '-', event?.message ?? '-')
  return RUN_FAILED_MESSAGE
}

function AgentChat() {
  const { agent, isReady } = useAgent()
  const [input, setInput] = useState('')
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  // 主动新建对话时中断当前运行，被中断的那次运行不应把错误写回界面
  const clearingRef = useRef(false)
  // 同步提交锁：sending 是 state，同一 tick 内连点两次或「回车 + 点发送」
  // 都会读到旧的 false，第二次会与正在进行的 run 撞车，回复成功了也照样弹红字。
  const inFlightRef = useRef(false)
  // 会话 id：首轮提问时向后端建一条会话，之后每轮问答写回同一条
  const conversationIdRef = useRef<number | null>(null)
  // 流式回复正文，跑完整体写回后端；不依赖 agent.messages 的刷新时机
  const replyRef = useRef('')

  const messages = agent.messages.filter((item) => item.role === 'user' || item.role === 'assistant')
  const last = messages[messages.length - 1]
  const streaming = sending || agent.isRunning
  const lastText = last ? messageText(last).trim() : ''
  const showPending = streaming && (!last || last.role === 'user' || !lastText)

  useEffect(() => {
    const node = scrollRef.current
    if (node) node.scrollTop = node.scrollHeight
  }, [messages.length, lastText, showPending])

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  // RUN_ERROR 是事件流里的一条普通事件：runAgent 不会因此抛错，
  // catch 分支拿不到，不订阅的话界面只留下用户那句提问，看起来像「发了没反应」。
  useEffect(() => {
    const { unsubscribe } = agent.subscribe({
      onRunErrorEvent({ event }) {
        if (clearingRef.current) return
        setError(describeAgentError(event))
      },
      onTextMessageContentEvent({ event }) {
        const delta = (event as { delta?: string }).delta
        if (delta) replyRef.current += delta
      },
    })
    return unsubscribe
  }, [agent])

  /**
   * 把一轮问答写进后端会话。
   *
   * 记不上不影响对话本身：网络抖动、服务端 500 都只留在控制台，
   * 界面上照常显示回复，不会因为「存历史失败」打断用户。
   */
  const remember = useCallback(async (role: 'user' | 'assistant', content: string) => {
    const text = content.trim()
    if (!text) return
    try {
      if (conversationIdRef.current === null) {
        // 会话以首条提问开张；没有提问就先不建，避免留下空会话
        if (role !== 'user') return
        const conversation = await createConversation()
        conversationIdRef.current = conversation.id
      }
      await appendMessage(conversationIdRef.current, role, text.slice(0, 2000))
    } catch (err) {
      console.warn('[agent] 会话记录未写入后端：', err)
    }
  }, [])

  const run = useCallback(async () => {
    if (inFlightRef.current) return
    inFlightRef.current = true
    replyRef.current = ''
    setError(null)
    setSending(true)
    try {
      // 事件流开始前先确认凭证有效：401 由 api.ts 统一清凭证并回登录页
      await fetchMe()
      await agent.runAgent({ runId: crypto.randomUUID() })
      await remember('assistant', replyRef.current || lastAssistantText(agent.messages))
    } catch (err) {
      if (!clearingRef.current) setError(describeRunError(err))
    } finally {
      inFlightRef.current = false
      setSending(false)
      clearingRef.current = false
    }
  }, [agent, remember])

  const send = useCallback(
    async (question: string) => {
      if (inFlightRef.current) return
      inFlightRef.current = true
      replyRef.current = ''
      setError(null)
      setSending(true)
      try {
        await fetchMe()
        agent.addMessage({ id: crypto.randomUUID(), role: 'user', content: question })
        // 先把提问记进后端，再跑模型：即使模型失败，历史里也能看到用户问了什么
        await remember('user', question)
        await agent.runAgent({ runId: crypto.randomUUID() })
        await remember('assistant', replyRef.current || lastAssistantText(agent.messages))
      } catch (err) {
        if (!clearingRef.current) setError(describeRunError(err))
      } finally {
        inFlightRef.current = false
        setSending(false)
        clearingRef.current = false
      }
    },
    [agent, remember],
  )

  /** 新建对话：中断正在进行的运行并清空本轮消息，历史只存在页面内存里，服务端不保存 */
  const startNewChat = useCallback(() => {
    if (agent.isRunning || sending) {
      clearingRef.current = true
      agent.abortRun()
    }
    agent.setMessages([])
    // 换成新会话：下一轮提问会重新建一条，旧会话在服务端留着
    conversationIdRef.current = null
    replyRef.current = ''
    setError(null)
    setSending(false)
    setInput('')
    inputRef.current?.focus()
  }, [agent, sending])

  const canClear = messages.length > 0 || error !== null

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const question = input.trim()

    if (!question) return
    if (question.length > MAX_QUESTION_LENGTH) {
      setError(`问题不能超过 ${MAX_QUESTION_LENGTH} 个字`)
      return
    }
    if (!isReady) {
      setError('助手还没连接上，请稍后重试')
      return
    }
    // 上一次运行还没收尾时直接忽略：连点、回车与点击同时触发都走这里
    if (inFlightRef.current || sending || agent.isRunning) return

    setInput('')
    void send(question)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault()
      event.currentTarget.form?.requestSubmit()
    }
  }

  return (
    <div className="agent-chat">
      <div className="agent-chat__bar">
        <span className="agent-chat__bar-hint">仅保留本次对话</span>
        <button
          className="button button--ghost button--small"
          type="button"
          onClick={startNewChat}
          disabled={!canClear}
          title="清空当前对话，不保留历史"
        >
          新建对话
        </button>
      </div>

      <div className="agent-chat__scroll" ref={scrollRef} role="log" aria-live="polite" aria-label="对话记录">
        {messages.length === 0 && !showPending ? (
          <div className="agent-chat__empty">
            <p>可以问我今天的安排或本周完成情况，例如：</p>
            <p className="agent-chat__example">「今天还有哪些活动没做？」</p>
            <p className="agent-chat__example">「本周完成了几次？」</p>
            <p className="agent-chat__example">「下午比较忙，帮我看看能不能少排一次」</p>
          </div>
        ) : null}

        {messages.map((message) => {
          const text = messageText(message)
          const mine = message.role === 'user'
          // 助手消息可能先到空壳再逐步填字，空的时候不占版面
          if (!mine && !text.trim()) return null
          return (
            <div className={`agent-msg ${mine ? 'agent-msg--user' : 'agent-msg--assistant'}`} key={message.id}>
              <span className="agent-msg__role">{mine ? '我' : '助手'}</span>
              <div className="agent-msg__bubble">{text}</div>
            </div>
          )
        })}

        {showPending ? (
          <div className="agent-msg agent-msg--assistant agent-msg--pending">
            <span className="agent-msg__role">助手</span>
            <div className="agent-msg__bubble">{sending ? '正在回复…' : '正在接收…'}</div>
          </div>
        ) : null}
      </div>

      {error ? (
        <div className="agent-chat__error" role="alert">
          <span>{error}</span>
          <button className="button button--ghost button--small" type="button" onClick={() => void run()} disabled={sending || !isReady}>
            重试
          </button>
        </div>
      ) : null}

      <form className="agent-chat__form" onSubmit={handleSubmit}>
        <textarea
          className="agent-chat__input"
          ref={inputRef}
          rows={1}
          maxLength={MAX_QUESTION_LENGTH}
          placeholder={isReady ? '输入问题，回车发送' : '正在连接助手…'}
          value={input}
          onChange={(event) => setInput(event.target.value)}
          onKeyDown={handleKeyDown}
          disabled={!isReady}
          aria-label="问题输入"
        />
        <button className="button button--primary button--small" type="submit" disabled={!isReady || sending || !input.trim()}>
          {sending ? '回复中…' : '发送'}
        </button>
      </form>
    </div>
  )
}

interface AgentPanelProps {
  open: boolean
  onClose: () => void
  user: User
}

export default function AgentPanel({ open, onClose, user }: AgentPanelProps) {
  const closeRef = useRef<HTMLButtonElement>(null)
  // 首次打开才挂载 Provider：没用到助手时不去请求 Runtime；
  // 关掉抽屉后保持挂载，本轮对话的上下文不会丢
  const [mounted, setMounted] = useState(false)

  useEffect(() => {
    if (open) setMounted(true)
  }, [open])

  useEffect(() => {
    if (!open) return
    closeRef.current?.focus()

    function handleKeyDown(event: globalThis.KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }

    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [open, onClose])

  if (!mounted) return null

  return (
    <div className="agent-drawer" role="dialog" aria-modal="true" aria-label="AI 助手" hidden={!open}>
      <div className="agent-drawer__backdrop" onClick={onClose} />

      <aside className="agent-drawer__panel">
        <header className="agent-drawer__header">
          <div>
            <h2 className="agent-drawer__title">AI 助手</h2>
            <p className="agent-drawer__subtitle">
              {user.display_name}（{user.username}）
            </p>
          </div>
          <button className="button button--small" type="button" onClick={onClose} ref={closeRef}>
            关闭
          </button>
        </header>

        <div className="agent-drawer__body">
          <CopilotKitProvider
            runtimeUrl={RUNTIME_URL}
            agentId={AGENT_ID}
            headers={authHeaders}
            showDevConsole={false}
            enableInspector={false}
          >
            <AgentChat />
          </CopilotKitProvider>
        </div>
      </aside>
    </div>
  )
}
