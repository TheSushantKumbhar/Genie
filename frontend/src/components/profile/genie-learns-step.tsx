import { ArrowLeft, ArrowRight, Check, Leaf, MapPin, ShieldCheck, Sparkles } from 'lucide-react'
import type { ProfileFormValues } from '@/lib/profile-api'
import { ALLERGEN_OPTIONS, DIET_OPTIONS } from '@/lib/profile-options'

type GenieLearnsStepProps = {
  profile: ProfileFormValues
  onEditPreferences: () => void
  onContinue: () => void
}

export function GenieLearnsStep({
  profile,
  onEditPreferences,
  onContinue,
}: GenieLearnsStepProps) {
  const diet = DIET_OPTIONS.find((option) => option.value === profile.diet)
  const allergens = ALLERGEN_OPTIONS
    .filter((option) => profile.allergens.includes(option.value))
    .map((option) => option.label)

  return (
    <section className="learning-step" aria-labelledby="learning-heading">
      <div className="learning-intro">
        <span className="learning-orbit" aria-hidden="true"><Sparkles size={22} /></span>
        <div>
          <p className="learning-kicker">PROFILE SAVED · GENIE UPDATED</p>
          <h1 id="learning-heading">Genie has you.</h1>
          <p className="learning-description">
            I’ll use these details to find meals that fit your taste and delivery spot.
          </p>
        </div>
      </div>

      <div className="learning-summary">
        <div className="learning-summary-heading">
          <div>
            <span className="learning-summary-label">YOUR GENIE PROFILE</span>
            <h2>Here’s what I’ll keep in mind.</h2>
          </div>
          <span className="learning-saved-mark"><Check size={16} /> Saved</span>
        </div>

        <div className="learning-summary-grid">
          <div className="learning-summary-item">
            <span className="learning-item-icon"><MapPin size={19} /></span>
            <div>
              <span>DELIVER TO</span>
              <strong>{profile.city}</strong>
              <small>{profile.address}</small>
            </div>
          </div>
          <div className="learning-summary-item">
            <span className="learning-item-icon"><Leaf size={19} /></span>
            <div>
              <span>YOUR DIET</span>
              <strong>{diet?.label}</strong>
              <small>{diet?.detail}</small>
            </div>
          </div>
          <div className="learning-summary-item">
            <span className="learning-item-icon"><ShieldCheck size={19} /></span>
            <div>
              <span>INGREDIENTS TO AVOID</span>
              <strong>{allergens.length ? allergens.join(', ') : 'Nothing added'}</strong>
              <small>Genie checks dishes against this list.</small>
            </div>
          </div>
          <div className="learning-summary-item">
            <span className="learning-item-icon"><span className="learning-rupee">₹</span></span>
            <div>
              <span>USUAL BUDGET</span>
              <strong>₹{profile.default_budget.toLocaleString('en-IN')}</strong>
              <small>Genie uses this as your starting point.</small>
            </div>
          </div>
        </div>

        <div className="learning-safety-note">
          <Sparkles size={17} />
          <p>
            Your diet and avoid list are checked in code while Genie searches and builds your cart.
          </p>
        </div>
      </div>

      <div className="learning-actions">
        <button className="learning-edit-button" type="button" onClick={onEditPreferences}>
          <ArrowLeft size={16} />
          Edit preferences
        </button>
        <button className="learning-continue-button" type="button" onClick={onContinue}>
          Let’s eat
          <ArrowRight size={17} />
        </button>
      </div>
    </section>
  )
}
