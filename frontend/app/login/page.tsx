"use client"

import { useState } from "react"
import { Loader2 } from "lucide-react"
import { useAuth } from "@/contexts/auth-context"
import Link from "next/link"

export default function LoginPage() {
  const { login, isLoading: authLoading } = useAuth()
  const [username, setUsername] = useState("")
  const [password, setPassword] = useState("")
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)

    try {
      await login(username, password)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Login failed")
    } finally {
      setLoading(false)
    }
  }

  if (authLoading) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-neutral-500" />
      </div>
    )
  }

  return (
    <div className="relative min-h-screen w-full bg-black text-white overflow-hidden">
      {/* SVG filters for grain effects */}
      <svg className="hidden">
        <defs>
          <filter id="textGrain">
            <feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves="3" result="noise" />
            <feDisplacementMap in="SourceGraphic" in2="noise" scale="2" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </defs>
      </svg>
      <style jsx global>{`
        @keyframes grain {
          0%, 100% { opacity: 0.08; }
          50% { opacity: 0.06; }
        }
        @keyframes textGrain {
          0%, 100% { filter: url(#textGrain) brightness(1); }
          25% { filter: url(#textGrain) brightness(1.02); }
          50% { filter: url(#textGrain) brightness(0.98); }
          75% { filter: url(#textGrain) brightness(1.01); }
        }
        .grainy-text {
          animation: textGrain 0.75s steps(4) infinite;
        }
      `}</style>

      {/* Animated grain texture overlay */}
      <div
        className="pointer-events-none fixed inset-0 z-50"
        style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg viewBox='0 0 512 512' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='noise'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.65' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23noise)'/%3E%3C/svg%3E")`,
          animation: "grain 3s ease-in-out infinite",
        }}
      />

      {/* Main content */}
      <div className="relative z-10 flex flex-col items-center justify-center min-h-screen px-4">
        {/* Logo */}
        <Link href="/" className="mb-12">
          <h1 className="grainy-text text-5xl md:text-6xl font-bold tracking-tighter text-white hover:opacity-80 transition-opacity">
            rosctl
          </h1>
        </Link>

        {/* Login form */}
        <div className="w-full max-w-sm">
          <form onSubmit={handleSubmit} className="space-y-6">
            <div className="space-y-2">
              <label htmlFor="username" className="block font-mono text-xs tracking-wider text-neutral-500 uppercase">
                Username
              </label>
              <input
                id="username"
                type="text"
                placeholder="admin"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                className="w-full px-4 py-3 bg-transparent border border-neutral-700 text-white placeholder-neutral-600 font-mono text-sm focus:outline-none focus:border-neutral-500 transition-colors"
                disabled={loading}
                autoFocus
              />
            </div>

            <div className="space-y-2">
              <label htmlFor="password" className="block font-mono text-xs tracking-wider text-neutral-500 uppercase">
                Password
              </label>
              <input
                id="password"
                type="password"
                placeholder="Enter password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-4 py-3 bg-transparent border border-neutral-700 text-white placeholder-neutral-600 font-mono text-sm focus:outline-none focus:border-neutral-500 transition-colors"
                disabled={loading}
              />
            </div>

            {error && (
              <div className="font-mono text-sm text-red-400 border border-red-400/30 bg-red-400/10 px-4 py-3">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || !username || !password}
              className="w-full px-8 py-4 border border-neutral-700 hover:border-neutral-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors duration-300"
            >
              <span className="font-mono text-sm tracking-widest text-neutral-300 group-hover:text-white transition-colors">
                {loading ? (
                  <span className="flex items-center justify-center gap-2">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    AUTHENTICATING...
                  </span>
                ) : (
                  "SIGN IN"
                )}
              </span>
            </button>
          </form>
        </div>

        {/* Technical specs */}
        <div className="mt-12 font-mono text-xs text-neutral-600 tracking-wider">
          SECURE ACCESS POINT
        </div>
      </div>
    </div>
  )
}
