import { useClerk } from '@clerk/react'
import { LogOut } from 'lucide-react'
import './logout-button.css'

export function LogoutButton() {
  const { signOut } = useClerk()

  return (
    <button
      className="app-logout-button"
      type="button"
      onClick={() => void signOut({ redirectUrl: '/sign-in' })}
    >
      <LogOut size={15} aria-hidden="true" />
      <span>Log out</span>
    </button>
  )
}
