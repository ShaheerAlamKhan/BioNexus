import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import { Loader2, LogIn, Sparkles } from 'lucide-react'
import { authAPI, IS_DEMO } from '../services/api.service'
import { useNavigate } from 'react-router-dom'

export default function Login() {
  const navigate = useNavigate()
  const [email, setEmail] = useState(IS_DEMO ? 'demo@bionexus.dev' : '')
  const [password, setPassword] = useState(IS_DEMO ? 'demo' : '')

  const loginMutation = useMutation({
    mutationFn: (data) => authAPI.login(data),
    onSuccess: (res) => {
      const { token } = res.data
      localStorage.setItem('token', token)
      toast.success('Logged in successfully')
      navigate('/dashboard')
    },
    onError: (err) => {
      const message = err.response?.data?.error || 'Login failed'
      toast.error(message)
    },
  })

  const handleSubmit = (e) => {
    e.preventDefault()
    loginMutation.mutate({ email, password })
  }

  return (
    <div className="mx-auto mt-8 max-w-md">
      <div className="mb-6 flex flex-col items-center text-center">
        <div className="grid h-14 w-14 place-items-center rounded-2xl bg-secondary-900 shadow-glow">
          <img src="/bio-icon.svg" alt="" className="h-8 w-8" />
        </div>
        <h1 className="mt-4 text-2xl font-bold text-secondary-900">Welcome back</h1>
        <p className="mt-1 text-sm text-secondary-500">Sign in to your BioNexus workspace</p>
      </div>

      <div className="card">
        {IS_DEMO && (
          <div className="mb-5 flex items-start gap-2.5 rounded-lg border border-accent-200 bg-accent-50 px-3.5 py-3 text-sm text-accent-700">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              <strong className="font-semibold">Demo mode.</strong> Credentials are pre-filled — just
              press Sign in to explore with sample data.
            </span>
          </div>
        )}
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="label">Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="input"
              placeholder="you@lab.org"
              required
            />
          </div>
          <div>
            <label className="label">Password</label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="input"
              placeholder="••••••••"
              required
            />
          </div>
          <button
            type="submit"
            disabled={loginMutation.isLoading}
            className="btn btn-primary w-full px-6 py-3 text-base"
          >
            {loginMutation.isLoading ? (
              <>
                <Loader2 className="h-5 w-5 animate-spin" /> Signing in...
              </>
            ) : (
              <>
                <LogIn className="h-5 w-5" /> Sign in
              </>
            )}
          </button>
        </form>
      </div>

      <p className="mt-4 text-center text-xs text-secondary-400">
        Protected by JWT authentication and per-IP rate limiting.
      </p>
    </div>
  )
}
