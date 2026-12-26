import type { FormEvent } from 'react'
import {
  Check,
  CircleCheck,
  House,
  MapPin,
  ShieldCheck,
  Sparkles,
} from 'lucide-react'
import type { ProfileFormValues } from '@/lib/profile-api'
import { ALLERGEN_OPTIONS, CITY_OPTIONS, DIET_OPTIONS } from '@/lib/profile-options'

const budgetMinimum = 200
const budgetMaximum = 5000

type ProfilePreferencesFormProps = {
  profile: ProfileFormValues
  isSaving: boolean
  isSaved: boolean
  errorMessage: string
  onProfileChange: <Key extends keyof ProfileFormValues>(
    key: Key,
    value: ProfileFormValues[Key],
  ) => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}

export function ProfilePreferencesForm({
  profile,
  isSaving,
  isSaved,
  errorMessage,
  onProfileChange,
  onSubmit,
}: ProfilePreferencesFormProps) {
  const budgetProgress =
    ((profile.default_budget - budgetMinimum) / (budgetMaximum - budgetMinimum)) * 100

  function toggleAllergen(value: string) {
    const nextAllergens = profile.allergens.includes(value)
      ? profile.allergens.filter((allergen) => allergen !== value)
      : [...profile.allergens, value]

    onProfileChange('allergens', nextAllergens)
  }

  return (
    <form className="profile-form" onSubmit={onSubmit}>
      <section className="form-section location-section">
        <div className="section-heading">
          <span className="section-index">01</span>
          <div>
            <h2>Your delivery spot</h2>
            <p>So Genie only suggests places that can reach you.</p>
          </div>
        </div>

        <label className="field-label" htmlFor="profile-city">City</label>
        <div className="select-wrap">
          <MapPin size={18} aria-hidden="true" />
          <select
            id="profile-city"
            value={profile.city}
            onChange={(event) => onProfileChange('city', event.target.value)}
            required
          >
            <option value="" disabled>Select your city</option>
            {CITY_OPTIONS.map((city) => (
              <option key={city} value={city}>{city}</option>
            ))}
          </select>
        </div>

        <label className="field-label address-label" htmlFor="profile-address">
          Delivery address
        </label>
        <div className="input-wrap">
          <House size={18} aria-hidden="true" />
          <input
            id="profile-address"
            autoComplete="street-address"
            maxLength={500}
            placeholder="Flat, street, and a nearby landmark"
            value={profile.address}
            onChange={(event) => onProfileChange('address', event.target.value)}
            required
          />
        </div>
      </section>

      <section className="form-section taste-section">
        <div className="section-heading">
          <span className="section-index">02</span>
          <div>
            <h2>What feels like you?</h2>
            <p>Genie will use this to keep every suggestion on track.</p>
          </div>
        </div>

        <div className="diet-options" role="radiogroup" aria-label="Diet preference">
          {DIET_OPTIONS.map(({ value, label, detail, icon: DietIcon }) => {
            const selected = profile.diet === value

            return (
              <button
                className={'diet-option' + (selected ? ' is-selected' : '')}
                type="button"
                role="radio"
                aria-checked={selected}
                key={value}
                onClick={() => onProfileChange('diet', value)}
              >
                <span className="diet-icon"><DietIcon size={20} strokeWidth={1.8} /></span>
                <span className="diet-label">{label}</span>
                <span className="diet-detail">{detail}</span>
                {selected && <Check className="diet-check" size={15} aria-hidden="true" />}
              </button>
            )
          })}
        </div>

        <div className="allergen-heading">
          <div>
            <label className="field-label" id="allergen-label">Ingredients to avoid</label>
            <p>We’ll filter out dishes that contain these.</p>
          </div>
          <span className="optional-label">OPTIONAL</span>
        </div>

        <div className="allergen-options" role="group" aria-labelledby="allergen-label">
          {ALLERGEN_OPTIONS.map(({ value, label }) => {
            const selected = profile.allergens.includes(value)

            return (
              <button
                className={'allergen-option' + (selected ? ' is-selected' : '')}
                type="button"
                aria-pressed={selected}
                key={value}
                onClick={() => toggleAllergen(value)}
              >
                {selected && <Check size={13} strokeWidth={2.6} aria-hidden="true" />}
                {label}
              </button>
            )
          })}
        </div>
      </section>

      <section className="form-section budget-section">
        <div className="budget-heading">
          <div className="section-heading">
            <span className="section-index">03</span>
            <div>
              <h2>Set your usual spend</h2>
              <p>A starting point Genie can tune to your request.</p>
            </div>
          </div>
          <output className="budget-value" htmlFor="profile-budget">
            ₹{profile.default_budget.toLocaleString('en-IN')}
          </output>
        </div>

        <input
          className="budget-range"
          id="profile-budget"
          type="range"
          min={budgetMinimum}
          max={budgetMaximum}
          step="100"
          value={profile.default_budget}
          style={{
            background:
              'linear-gradient(to right, #183d32 0%, #183d32 ' +
              budgetProgress +
              '%, #dfe8df ' +
              budgetProgress +
              '%, #dfe8df 100%)',
          }}
          onChange={(event) =>
            onProfileChange('default_budget', Number(event.target.value))
          }
          aria-label="Default food budget in rupees"
        />
        <div className="budget-range-labels">
          <span>₹{budgetMinimum}</span>
          <span>₹{budgetMaximum.toLocaleString('en-IN')}+</span>
        </div>
      </section>

      {errorMessage && (
        <p className="profile-error" role="alert">{errorMessage}</p>
      )}

      {isSaved && (
        <div className="profile-success" role="status">
          <CircleCheck size={19} />
          <div>
            <strong>Your taste is saved.</strong>
            <span>Genie will keep these preferences in mind as you explore.</span>
          </div>
        </div>
      )}

      <div className="profile-submit-row">
        <button className="save-profile-button" type="submit" disabled={isSaving}>
          <span>
            {isSaving
              ? 'Saving your taste…'
              : isSaved
                ? 'Preferences saved'
                : 'Save preferences'}
          </span>
          {isSaving ? (
            <span className="button-spinner" aria-hidden="true" />
          ) : (
            <Sparkles size={18} aria-hidden="true" />
          )}
        </button>
        <div className="privacy-note">
          <ShieldCheck size={18} aria-hidden="true" />
          <span>Your preferences stay yours.<br />Change them whenever you like.</span>
        </div>
      </div>
    </form>
  )
}
