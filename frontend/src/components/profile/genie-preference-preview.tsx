import { Leaf, MapPin, ShieldCheck, Sparkles } from 'lucide-react'
import type { ProfileFormValues } from '@/lib/profile-api'
import { ALLERGEN_OPTIONS, DIET_OPTIONS } from '@/lib/profile-options'

type GeniePreferencePreviewProps = {
  profile: ProfileFormValues
  isSaved: boolean
}

export function GeniePreferencePreview({
  profile,
  isSaved,
}: GeniePreferencePreviewProps) {
  const selectedDiet = DIET_OPTIONS.find((option) => option.value === profile.diet)
  const allergenLabels = ALLERGEN_OPTIONS
    .filter((option) => profile.allergens.includes(option.value))
    .map((option) => option.label)

  return (
    <aside className="genie-preview" aria-live="polite">
      <div className="preview-topline">
        <div className="genie-orb"><Sparkles size={17} /></div>
        <span>{isSaved ? 'PROFILE UPDATED' : 'GENIE IS LISTENING'}</span>
        <span className={'listening-indicator' + (isSaved ? ' is-saved' : '')} />
      </div>
      <h2>{isSaved ? 'Got it.' : 'Here’s what I’m hearing'}</h2>
      <p className="preview-intro">
        {isSaved
          ? 'Your preferences are ready for the next craving.'
          : 'Your choices shape every recommendation.'}
      </p>

      <div className="preview-details">
        <div className="preview-detail">
          <span className="preview-detail-icon"><MapPin size={17} /></span>
          <div>
            <span className="preview-label">DELIVER TO</span>
            <strong>{profile.city || 'Choose your city'}</strong>
          </div>
        </div>
        <div className="preview-detail">
          <span className="preview-detail-icon"><Leaf size={17} /></span>
          <div>
            <span className="preview-label">YOUR TABLE</span>
            <strong>{selectedDiet?.label ?? 'Choose a preference'}</strong>
          </div>
        </div>
        <div className="preview-detail">
          <span className="preview-detail-icon"><ShieldCheck size={17} /></span>
          <div>
            <span className="preview-label">WATCH OUT FOR</span>
            <strong>{allergenLabels.length ? allergenLabels.join(', ') : 'No ingredients added'}</strong>
          </div>
        </div>
        <div className="preview-detail">
          <span className="preview-detail-icon"><span className="rupee-icon">₹</span></span>
          <div>
            <span className="preview-label">USUAL BUDGET</span>
            <strong>About ₹{profile.default_budget.toLocaleString('en-IN')}</strong>
          </div>
        </div>
      </div>

      <div className="preview-footnote">
        <span className="preview-footnote-mark"><Sparkles size={14} /></span>
        <p>Genie checks your diet and avoid list before a dish reaches your cart.</p>
      </div>
    </aside>
  )
}
