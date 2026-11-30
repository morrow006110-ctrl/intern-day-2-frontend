import { useState, type FormEvent } from 'react'
import { ApiError, login, saveToken, type User } from './api'
import Logo from './Logo'

interface LoginPageProps {
  onSuccess: (user: User) => void
}

export default function LoginPage({ onSuccess }: LoginPageProps) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submitting) return

    const trimmedUsername = username.trim()
    if (!trimmedUsername || !password) {
      setError('请输入账号和密码')
      return
    }

    setError(null)
    setSubmitting(true)
    try {
      const result = await login(trimmedUsername, password)
      saveToken(result.token)
      onSuccess(result.user)
    } catch (err) {
      setError(err instanceof ApiError ? err.message : '登录失败，请稍后重试')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="page page--centered">
      <form className="card login-card" onSubmit={handleSubmit} noValidate>
        <Logo size={84} className="login-logo" />
        <h1 className="login-title">温隅工作台</h1>
        <p className="hint">按你设定的时段安排起身活动，每天该做几次一目了然</p>

        <label className="field">
          <span className="field__label">账号</span>
          <input
            className="input"
            type="text"
            name="username"
            value={username}
            autoComplete="username"
            placeholder="请输入账号"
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
            autoComplete="current-password"
            placeholder="请输入密码"
            onChange={(event) => setPassword(event.target.value)}
            disabled={submitting}
          />
        </label>

        {error ? (
          <p className="alert alert--error" role="alert">
            {error}
          </p>
        ) : null}

        <button className="button button--primary button--block" type="submit" disabled={submitting}>
          {submitting ? '登录中…' : '登录'}
        </button>
      </form>
    </div>
  )
}
