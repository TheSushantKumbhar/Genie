import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '@clerk/react'
import { LogoutButton } from '@/components/account/logout-button'
import { Sparkles } from 'lucide-react'
import { Navigate, useNavigate } from 'react-router-dom'
import { GenieLearnsStep } from '@/components/profile/genie-learns-step'
import { GeniePreferencePreview } from '@/components/profile/genie-preference-preview'
import { ProfileFlowProgress } from '@/components/profile/profile-flow-progress'
import { ProfilePreferencesForm } from '@/components/profile/profile-preferences-form'
import { ProfileStoryPanel } from '@/components/profile/profile-story-panel'
import {
  getSavedProfile,
  saveProfile,
  type ProfileFormValues,
} from '@/lib/profile-api'
import './profile-setup-page.css'

const startingValues: ProfileFormValues = {
  city: '',
  address: '',
  diet: 'veg',
  allergens: [],
  default_budget: 500,
}

type ProfileWorkspaceHeaderProps = {
  activeStep: 1 | 2
}

function ProfileWorkspaceHeader({ activeStep }: ProfileWorkspaceHeaderProps) {
  return (
    <header className="profile-topbar">
      <div className="mobile-wordmark">
        twiggy genie<span className="wordmark-spark">✳</span>
      </div>
      <div className="profile-topbar-actions">
        <ProfileFlowProgress activeStep={activeStep} />
        <LogoutButton />
      </div>
    </header>
  )
}

export function ProfileSetupPage() {
  const { getToken, isLoaded, isSignedIn } = useAuth()
  const navigate = useNavigate()
  const [profile, setProfile] = useState(startingValues)
  const [isLoadingProfile, setIsLoadingProfile] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [isSaved, setIsSaved] = useState(false)
  const [currentStep, setCurrentStep] = useState<1 | 2>(1)
  const [errorMessage, setErrorMessage] = useState('')

  useEffect(() => {
    if (!isLoaded) return

    if (!isSignedIn) {
      setIsLoadingProfile(false)
      return
    }

    let ignoreResult = false

    async function loadProfile() {
      try {
        const token = await getToken({ skipCache: true })
        if (!token) throw new Error('Your sign-in session has expired. Please sign in again.')
        const savedProfile = await getSavedProfile(token)

        if (savedProfile && !ignoreResult) {
          setProfile({
            city: savedProfile.city,
            address: savedProfile.address ?? '',
            diet: savedProfile.diet,
            allergens: savedProfile.allergens,
            default_budget: savedProfile.default_budget,
          })
        }
      } catch {
        if (!ignoreResult) {
          setErrorMessage('We could not reach Genie right now. You can still fill this in and try saving.')
        }
      } finally {
        if (!ignoreResult) setIsLoadingProfile(false)
      }
    }

    void loadProfile()

    return () => {
      ignoreResult = true
    }
  }, [getToken, isLoaded, isSignedIn])

  if (!isLoaded || isLoadingProfile) {
    return (
      <main className="profile-loading">
        <div className="profile-loading-orbit" aria-hidden="true">
          <Sparkles size={23} />
        </div>
        <p>Genie is getting your table ready…</p>
      </main>
    )
  }

  if (!isSignedIn) return <Navigate to="/sign-in" replace />

  function updateProfile<Key extends keyof ProfileFormValues>(
    key: Key,
    value: ProfileFormValues[Key],
  ) {
    setProfile((current) => ({ ...current, [key]: value }))
    setIsSaved(false)
    setErrorMessage('')
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setErrorMessage('')

    if (!profile.city) {
      setErrorMessage('Choose your city so Genie can find restaurants near you.')
      return
    }

    if (profile.address.trim().length < 5) {
      setErrorMessage('Add a little more detail to your delivery address.')
      return
    }

    setIsSaving(true)

    try {
      const token = await getToken({ skipCache: true })
      if (!token) throw new Error('Your sign-in session has expired. Please sign in again.')

      const savedProfile = await saveProfile(token, {
        ...profile,
        address: profile.address.trim(),
      })

      setProfile({
        city: savedProfile.city,
        address: savedProfile.address ?? '',
        diet: savedProfile.diet,
        allergens: savedProfile.allergens,
        default_budget: savedProfile.default_budget,
      })
      setIsSaved(true)
      setCurrentStep(2)
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Genie could not save your profile. Please try again.',
      )
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <main className="profile-page">
      <div className="profile-shell">
        <ProfileStoryPanel />

        <section className="profile-workspace" aria-labelledby={currentStep === 1 ? 'profile-heading' : 'learning-heading'}>
          <ProfileWorkspaceHeader activeStep={currentStep} />

          {currentStep === 1 ? (
            <>
              <div className="profile-heading-block">
                <div className="profile-heading-title">
                  <h1 id="profile-heading">Teach Genie your taste.</h1>
                  <span className="heading-spark" aria-hidden="true">
                    <Sparkles size={20} />
                  </span>
                </div>
                <p>Where should we deliver, and what should we keep in mind?</p>
              </div>

              <div className="profile-body">
                <ProfilePreferencesForm
                  profile={profile}
                  isSaving={isSaving}
                  isSaved={isSaved}
                  errorMessage={errorMessage}
                  onProfileChange={updateProfile}
                  onSubmit={handleSubmit}
                />
                <GeniePreferencePreview profile={profile} isSaved={false} />
              </div>
            </>
          ) : (
            <GenieLearnsStep
              profile={profile}
              onEditPreferences={() => setCurrentStep(1)}
              onContinue={() => navigate('/genie')}
            />
          )}
        </section>
      </div>
    </main>
  )
}
