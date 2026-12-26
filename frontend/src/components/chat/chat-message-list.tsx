import { useEffect, useRef } from 'react'
import { Sparkles, Wrench } from 'lucide-react'

export type ToolTrace = {
  id: string
  label: string
  detail: string
}

export type ChatMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  toolTrace: ToolTrace[]
}

type ChatMessageListProps = {
  messages: ChatMessage[]
  isStreaming: boolean
  onPrompt: (prompt: string) => void
}

const suggestedPrompts = [
  'Something spicy and vegetarian under ₹300',
  'Dinner with no peanuts, delivered quickly',
  'A popular Jain-friendly meal',
]

export function ChatMessageList({
  messages,
  isStreaming,
  onPrompt,
}: ChatMessageListProps) {
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' })
  }, [messages])

  if (messages.length === 0) {
    return (
      <div className="chat-welcome">
        <div className="chat-welcome-orb" aria-hidden="true"><Sparkles size={25} /></div>
        <p className="chat-welcome-kicker">YOUR FOOD, YOUR WAY</p>
        <h2>What sounds good?</h2>
        <p className="chat-welcome-copy">
          Tell Genie what you’re craving. Your diet and avoid list are already in mind.
        </p>
        <div className="suggested-prompts" aria-label="Try one of these">
          {suggestedPrompts.map((prompt) => (
            <button
              className="suggested-prompt"
              type="button"
              key={prompt}
              onClick={() => onPrompt(prompt)}
              disabled={isStreaming}
            >
              {prompt}
            </button>
          ))}
        </div>
      </div>
    )
  }

  return (
    <div className="chat-message-list" aria-live="polite" aria-relevant="additions text">
      {messages.map((message) => (
        <article className={'chat-message is-' + message.role} key={message.id}>
          {message.role === 'assistant' && (
            <div className="message-avatar" aria-hidden="true"><Sparkles size={16} /></div>
          )}
          <div className="message-content-wrap">
            <span className="message-author">{message.role === 'assistant' ? 'Genie' : 'You'}</span>
            <div className="message-bubble">
              {message.content || (isStreaming && message.role === 'assistant' ? (
                <span className="typing-indicator" aria-label="Genie is thinking">
                  <i />
                  <i />
                  <i />
                </span>
              ) : null)}
            </div>
            {message.toolTrace.length > 0 && (
              <div className="message-tool-trace">
                {message.toolTrace.map((trace) => (
                  <div className="tool-trace-row" key={trace.id}>
                    <Wrench size={13} aria-hidden="true" />
                    <div>
                      <strong>{trace.label}</strong>
                      <span>{trace.detail}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </article>
      ))}
      <div ref={bottomRef} />
    </div>
  )
}
