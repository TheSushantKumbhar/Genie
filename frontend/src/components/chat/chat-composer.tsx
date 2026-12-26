import { ArrowUp, LoaderCircle } from 'lucide-react'
import type { FormEvent } from 'react'

type ChatComposerProps = {
  value: string
  isSending: boolean
  onChange: (value: string) => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}

export function ChatComposer({
  value,
  isSending,
  onChange,
  onSubmit,
}: ChatComposerProps) {
  return (
    <form className="chat-composer" onSubmit={onSubmit}>
      <label className="sr-only" htmlFor="genie-message">Message Genie</label>
      <textarea
        id="genie-message"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Tell Genie what you’re craving…"
        rows={1}
        maxLength={4000}
        disabled={isSending}
        onKeyDown={(event) => {
          if (event.key === 'Enter' && !event.shiftKey) {
            event.preventDefault()
            event.currentTarget.form?.requestSubmit()
          }
        }}
      />
      <span className="composer-hint">Enter to send · Shift + Enter for a new line</span>
      <button
        className="send-message-button"
        type="submit"
        disabled={isSending || !value.trim()}
        aria-label="Send message to Genie"
      >
        {isSending ? <LoaderCircle size={17} className="sending-icon" /> : <ArrowUp size={18} />}
      </button>
    </form>
  )
}
