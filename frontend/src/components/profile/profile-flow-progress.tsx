import { Check } from 'lucide-react'
import './profile-flow-progress.css'

type ProfileFlowProgressProps = {
  activeStep: 1 | 2 | 3
}

const steps = [
  { number: 1, label: 'Your taste' },
  { number: 2, label: 'Genie learns' },
  { number: 3, label: 'Let’s eat' },
] as const

export function ProfileFlowProgress({ activeStep }: ProfileFlowProgressProps) {
  return (
    <div className="profile-progress" aria-label="Profile setup progress">
      {steps.map((step, index) => {
        const isComplete = activeStep > step.number
        const isCurrent = activeStep === step.number

        return (
          <div className="progress-unit" key={step.number}>
            <div
              className={
                'progress-step' +
                (isCurrent ? ' is-current' : '') +
                (isComplete ? ' is-complete' : '')
              }
              aria-current={isCurrent ? 'step' : undefined}
            >
              <span className="progress-number">
                {isComplete
                  ? <Check size={13} strokeWidth={2.7} />
                  : String(step.number).padStart(2, '0')}
              </span>
              <span>{step.label}</span>
            </div>
            {index < steps.length - 1 && (
              <span className={'progress-connector' + (activeStep > step.number ? ' is-complete' : '')} />
            )}
          </div>
        )
      })}
    </div>
  )
}
