import { useState, type FormEvent } from 'react'
import { ApiError, login, register, saveToken, type User } from './api'
import Logo from './Logo'

interface LoginPageProps {
  onSuccess: (user: User) => void
}

type Mode = 'login' | 'register'

export default function LoginPage({ onSuccess }: LoginPageProps) {
  const [mode, setMode] = useState<Mode>('login')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const isRegister = mode === 'register'

  function switchMode(next: Mode) {
    if (submitting || next === mode) return
    setMode(next)
    // 切换时清掉上一轮的密码与提示，避免注册密码被带进登录框
    setPassword('')
    setConfirm('')
    setError(null)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return

    const trimmedUsername = username.trim()
    if (!trimmedUsername || !password) {
      setError('请输入账号和密码')
      return
    }

    if (isRegister) {
      // 与后端校验保持一致，先在本地拦一次，省掉一次往返
      if (trimmedUsername.length < 3) {
        setError('账号至少 3 个字符')
        return
      }
      if (/\s/.test(trimmedUsername)) {
        setError('账号不能包含空格')
        return
      }
      if (password.length < 6) {
        setError('密码至少 6 位')
        return
      }
      if (password !== confirm) {
        setError('两次输入的密码不一致')
        return
      }
    }

    setError(null)
    setSubmitting(true)
    try {
      const result = isRegister
        ? await register(trimmedUsername, password)
        : await login(trimmedUsername, password)
      saveToken(result.token)
      onSuccess(result.user)
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message)
      } else {
        setError(isRegister ? '注册失败，请稍后重试' : '登录失败，请稍后重试')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="page page--centered">
      <form className="card login-card" onSubmit={handleSubmit} noValidate>
        <Logo size={84} className="login-logo" />
        <h1 className="login-title">{isRegister ? '创建账号' : '温隅工作台'}</h1>
        <p className="hint">{isRegister ? '先留一处安静的角落给自己' : '栖于温隅，静赏日常'}</p>

        <label className="field">
          <span className="field__label">账号</span>
          <input
            className="input"
            type="text"
            name="username"
            value={username}
            autoComplete="username"
            placeholder={isRegister ? '3-32 个字符，不含空格' : '请输入账号'}
            onChange={(event) => setUsername(event.target.value)}
            disabled={submitting}
          />
        </label>

        <label className="field">
          <span className="field__label">密码</span>
          <input
            className="input"
            type="password"
            name="password"
            value={password}
            autoComplete={isRegister ? 'new-password' : 'current-password'}
            placeholder={isRegister ? '至少 6 位' : '请输入密码'}
            onChange={(event) => setPassword(event.target.value)}
            disabled={submitting}
          />
        </label>

        {isRegister ? (
          <label className="field">
            <span className="field__label">确认密码</span>
            <input
              className="input"
              type="password"
              name="confirm"
              value={confirm}
              autoComplete="new-password"
              placeholder="再输入一次密码"
              onChange={(event) => setConfirm(event.target.value)}
              disabled={submitting}
            />
          </label>
        ) : null}

        {error ? (
          <p className="alert alert--error" role="alert">
            {error}
          </p>
        ) : null}

        <button className="button button--primary button--block" type="submit" disabled={submitting}>
          {isRegister ? (submitting ? '注册中…' : '注册并进入') : submitting ? '登录中…' : '登录'}
        </button>

        <p className="login-switch">
          {isRegister ? '已经有账号了？' : '还没有账号？'}
          <button
            className="login-switch__link"
            type="button"
            onClick={() => switchMode(isRegister ? 'login' : 'register')}
            disabled={submitting}
          >
            {isRegister ? '直接登录' : '注册一个'}
          </button>
        </p>
      </form>
    </div>
  )
}
