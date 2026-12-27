import { useEffect, useRef, type ReactNode } from 'react'
import { ChevronDown, CloudRain, CloudSun, Sparkles, Thermometer, Wrench } from 'lucide-react'
import { RestaurantMenuTable } from '@/components/chat/restaurant-menu-table'
import type { MenuDish, MenuSection } from '@/lib/genie-chat-api'
import type { WeatherSuggestion } from '@/lib/weather-suggestion'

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
  menus?: MenuSection[]
  userQuery?: string
}

type ChatMessageListProps = {
  messages: ChatMessage[]
  isStreaming: boolean
  onPrompt: (prompt: string) => void
  onAddDish: (dish: MenuDish) => void
  addingDishId: string | null
  cartRestaurantId: string | null
  cartRestaurantName: string | null
  menuError: string
  weather: WeatherSuggestion | null
}

function WeatherIcon({ kind }: { kind: WeatherSuggestion['kind'] }) {
  if (kind === 'rainy') return <CloudRain size={15} aria-hidden="true" />
  if (kind === 'cold' || kind === 'hot') return <Thermometer size={15} aria-hidden="true" />
  return <CloudSun size={15} aria-hidden="true" />
}

const hinglishPrompt = 'Mujhe spicy veg khana chahiye'

function greetingForNow() {
  const hour = new Date().getHours()
  if (hour >= 5 && hour < 12) return 'Good morning'
  if (hour >= 12 && hour < 17) return 'Good afternoon'
  if (hour >= 17 && hour < 21) return 'Good evening'
  return 'Late-night cravings?'
}

function suggestedPromptsForNow() {
  const hour = new Date().getHours()
  if (hour >= 5 && hour < 11) {
    return ['A light breakfast under ₹200', 'Something warm and quick', hinglishPrompt]
  }
  if (hour >= 11 && hour < 16) {
    return ['A quick lunch under ₹300', 'Something spicy and vegetarian under ₹300', hinglishPrompt]
  }
  if (hour >= 16 && hour < 19) {
    return ['Evening snacks under ₹150', 'Something light and Jain-friendly', hinglishPrompt]
  }
  return ['Dinner with no peanuts, delivered quickly', 'A popular Jain-friendly meal', hinglishPrompt]
}

function renderInlineFormatting(line: string) {
  const pieces = line.split(/(\*\*[^*]+\*\*|`[^`]+`)/g)
  return pieces.map((piece, index) => {
    if (piece.startsWith('**') && piece.endsWith('**')) {
      return <strong key={index}>{piece.slice(2, -2)}</strong>
    }
    if (piece.startsWith('`') && piece.endsWith('`')) {
      return <code key={index}>{piece.slice(1, -1)}</code>
    }
    return piece
  })
}

function parseTableRow(line: string) {
  return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((cell) => cell.trim())
}

function isTableDivider(line: string) {
  return /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(line)
}

function MessageContent({ content }: { content: string }) {
  const lines = content.split('\n')
  const blocks: ReactNode[] = []

  for (let index = 0; index < lines.length;) {
    const line = lines[index].trim()
    if (!line) {
      index += 1
      continue
    }

    if (line.startsWith('|') && line.includes('|', 1)) {
      const tableLines: string[] = []
      while (index < lines.length && lines[index].trim().startsWith('|')) {
        tableLines.push(lines[index].trim())
        index += 1
      }
      const rows = tableLines.filter((row) => !isTableDivider(row)).map(parseTableRow)
      if (rows.length > 0) {
        const [headers, ...bodyRows] = rows
        blocks.push(
          <div className="message-table-wrap" key={`table-${index}`}>
            <table className="message-table">
              <thead><tr>{headers.map((cell, cellIndex) => <th key={cellIndex}>{renderInlineFormatting(cell)}</th>)}</tr></thead>
              <tbody>
                {bodyRows.map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    {headers.map((_, cellIndex) => <td key={cellIndex}>{renderInlineFormatting(row[cellIndex] ?? '')}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>,
        )
      }
      continue
    }

    const heading = line.match(/^#{1,3}\s+(.+)$/)
    if (heading) {
      blocks.push(<h3 className="message-heading" key={`heading-${index}`}>{renderInlineFormatting(heading[1])}</h3>)
      index += 1
      continue
    }

    const listItem = line.match(/^(?:[-*]\s+|\d+[.)]\s+)(.+)$/)
    if (listItem) {
      blocks.push(<p className="message-list-line" key={`list-${index}`}>{renderInlineFormatting(listItem[1])}</p>)
      index += 1
      continue
    }

    blocks.push(<p className="message-paragraph" key={`line-${index}`}>{renderInlineFormatting(line)}</p>)
    index += 1
  }

  return <div className="message-rich-content">{blocks}</div>
}

export function ChatMessageList({
  messages,
  isStreaming,
  onPrompt,
  onAddDish,
  addingDishId,
  cartRestaurantId,
  cartRestaurantName,
  menuError,
  weather,
}: ChatMessageListProps) {
  const bottomRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: 'end' })
  }, [messages])

  if (messages.length === 0) {
    const timePrompts = suggestedPromptsForNow()
    const suggestedPrompts = weather?.prompt
      ? [
          weather.prompt,
          ...timePrompts.filter((prompt) => prompt !== hinglishPrompt).slice(0, 1),
          hinglishPrompt,
        ]
      : timePrompts
    return (
      <div className="chat-welcome">
        <div className="chat-welcome-orb" aria-hidden="true"><Sparkles size={25} /></div>
        <p className="chat-welcome-kicker">{greetingForNow().toUpperCase()} · YOUR FOOD, YOUR WAY</p>
        <h2>What sounds good?</h2>
        <p className="chat-welcome-copy">
          Tell Genie what you’re craving — in English or Hinglish. Your diet and avoid list are already in mind.
        </p>
        {weather && (
          <div className={'weather-suggestion is-' + weather.kind} role="status">
            <span className="weather-suggestion-icon">
              <WeatherIcon kind={weather.kind} />
            </span>
            <span className="weather-suggestion-copy">
              <strong>{weather.headline}</strong>
              <span>{weather.detail}</span>
            </span>
          </div>
        )}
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
              {message.content ? <MessageContent content={message.content} /> : (isStreaming && message.role === 'assistant' ? (
                <span className="typing-indicator" aria-label="Genie is thinking">
                  <i />
                  <i />
                  <i />
                </span>
              ) : null)}
            </div>
            {message.role === 'assistant' && message.menus && message.menus.length > 0 && (
              <RestaurantMenuTable
                sections={message.menus}
                userQuery={message.userQuery}
                replyText={message.content}
                cartRestaurantId={cartRestaurantId}
                cartRestaurantName={cartRestaurantName}
                addingDishId={addingDishId}
                isBusy={isStreaming}
                errorMessage={menuError}
                onAddDish={onAddDish}
              />
            )}
            {message.toolTrace.length > 0 && (
              <details className="message-tool-trace">
                <summary><Wrench size={13} aria-hidden="true" /> Tool activity <span>{message.toolTrace.length}</span><ChevronDown size={13} aria-hidden="true" /></summary>
                <div className="tool-trace-rows">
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
              </details>
            )}
          </div>
        </article>
      ))}
      <div ref={bottomRef} />
    </div>
  )
}
