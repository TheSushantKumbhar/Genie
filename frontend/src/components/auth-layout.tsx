import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardContent } from '@/components/ui/card'

type AuthLayoutProps = {
  title: string
  children: ReactNode
}

export function AuthLayout({ title, children }: AuthLayoutProps) {
  return (
    <main className="auth-page">
      <div className="auth-frame">
        <aside className="auth-brand-panel">
          <Link className="auth-wordmark" to="/" aria-label="Twiggy Genie home">
            twiggy genie
          </Link>
          <h1 className="auth-brand-title">{title}</h1>
        </aside>

        <section className="auth-form-panel" aria-label={title}>
          <Card className="auth-card">
            <CardContent className="auth-card-content">{children}</CardContent>
          </Card>
        </section>
      </div>
    </main>
  )
}
