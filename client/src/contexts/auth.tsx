import React, { createContext, useContext, useEffect, useMemo, useState } from 'react'

type User = { uid: string; name: string; role: string | null } | null
type AuthContextType = {
  user: User
  authChecked: boolean
  refresh: () => Promise<void>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User>(null)
  const [authChecked, setAuthChecked] = useState(false)

  const refresh = async () => {
    try {
      const r = await fetch('/api/session_info', { credentials: 'include' })
      if (!r.ok) { setUser(null); return }
      const j = await r.json().catch(() => null)
      if (j && j.ok && j.user_uid) setUser({ uid: j.user_uid, name: j.user_name || '', role: j.user_role || null })
      else setUser(null)
    } catch {
      setUser(null)
    }
  }

  const logout = async () => {
    try { await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' }) } catch {}
    try { localStorage.clear() } catch {}
    try { sessionStorage.clear() } catch {}
    setUser(null)
    try {
      //forzar navegación limpia y reinicio de estado de la app
      window.location.replace('/app/');
      window.location.reload();
    } catch {}
  }

  useEffect(() => { (async () => { await refresh(); setAuthChecked(true) })() }, [])

  const value = useMemo<AuthContextType>(() => ({ user, authChecked, refresh, logout }), [user, authChecked])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextType {
  const ctx = useContext(AuthContext)
  if (!ctx) throw new Error('useAuth must be used within AuthProvider')
  return ctx
}

export function PrivateRoute({ children, role }: { children: React.ReactNode; role?: 'educador' | 'apoderado' | 'administrador' }) {
  const { user, authChecked } = useAuth()
  if (!authChecked) return <div style={{ padding: 24 }}>Verificando sesión…</div>
  if (!user) { window.location.href = '/app/'; return null }
  if (role) {
    const userRole = (user.role || '').toLowerCase()
    const required = role.toLowerCase()
    //admin puede ver paginas de educador; apoderado solo las suyas
    const allowed = userRole === required || (required === 'educador' && userRole === 'administrador')
    if (!allowed) { window.location.href = '/app/'; return null }
  }
  return <>{children}</>
}
