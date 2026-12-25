import { SignIn, SignUp, useAuth } from '@clerk/react'
import { Navigate, Route, Routes } from 'react-router-dom'
import { AuthLayout } from '@/components/auth-layout'

const authAppearance = {
  theme: 'simple' as const,
  variables: {
    colorPrimary: '#183D32',
    colorPrimaryForeground: '#FFFFFF',
    colorNeutral: '#183D32',
    colorForeground: '#183D32',
    colorMutedForeground: '#68756B',
    colorBackground: '#FFFFFF',
    colorInput: '#FFFFFF',
    colorInputForeground: '#183D32',
    colorBorder: '#D9E2D9',
    colorRing: '#A5C49A',
    colorSuccess: '#6F9B74',
    colorDanger: '#B85045',
    fontFamily: 'Geist Variable, sans-serif',
    borderRadius: '0.75rem',
    spacing: '1rem',
  },
  options: {
    elevation: 'flush' as const,
    socialButtonsVariant: 'blockButton' as const,
    socialButtonsPlacement: 'bottom' as const,
  },
}

function SignInPage() {
  return (
    <AuthLayout title="Welcome back">
      <SignIn
        path="/sign-in"
        routing="path"
        signUpUrl="/sign-up"
        fallbackRedirectUrl="/profile-setup"
        appearance={authAppearance}
      />
    </AuthLayout>
  )
}

function SignUpPage() {
  return (
    <AuthLayout title="Create your account">
      <SignUp
        path="/sign-up"
        routing="path"
        signInUrl="/sign-in"
        fallbackRedirectUrl="/profile-setup"
        appearance={authAppearance}
      />
    </AuthLayout>
  )
}

function EntryRedirect() {
  const { isLoaded, isSignedIn } = useAuth()

  if (!isLoaded) {
    return <div className="auth-loading" role="status">Loading your account…</div>
  }

  return <Navigate to={isSignedIn ? '/profile-setup' : '/sign-in'} replace />
}

function ProfileSetupNextStep() {
  const { isLoaded, isSignedIn } = useAuth()

  if (!isLoaded) {
    return <div className="auth-loading" role="status">Loading your account…</div>
  }

  if (!isSignedIn) {
    return <Navigate to="/sign-in" replace />
  }

  return (
    <AuthLayout title="You're signed in">
      <h2 className="next-step-title">Your account is ready.</h2>
      <p className="next-step-copy">
        Next, we’ll set up your delivery details and food preferences.
      </p>
    </AuthLayout>
  )
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<EntryRedirect />} />
      <Route path="/sign-in/*" element={<SignInPage />} />
      <Route path="/sign-up/*" element={<SignUpPage />} />
      <Route path="/profile-setup" element={<ProfileSetupNextStep />} />
      <Route path="*" element={<EntryRedirect />} />
    </Routes>
  )
}
