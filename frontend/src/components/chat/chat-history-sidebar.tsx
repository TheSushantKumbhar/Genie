import { MessageSquare, Plus, Trash2, X } from 'lucide-react'
import type { ConversationSummary } from '@/lib/genie-chat-api'

type ChatHistorySidebarProps = {
  conversations: ConversationSummary[]
  activeConversationId: string | null
  isLoading: boolean
  isLoadingConversation: boolean
  isBusy: boolean
  errorMessage: string
  onSelect: (conversationId: string) => void
  onNewChat: () => void
  onDelete: (conversationId: string) => void
  onClose: () => void
}

function formatWhen(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function ChatHistorySidebar({
  conversations,
  activeConversationId,
  isLoading,
  isLoadingConversation,
  isBusy,
  errorMessage,
  onSelect,
  onNewChat,
  onDelete,
  onClose,
}: ChatHistorySidebarProps) {
  return (
    <aside className="chat-history-sidebar" aria-label="Previous chats">
      <div className="history-header">
        <div>
          <span className="history-eyebrow">SAVED CHATS</span>
          <h2>Your history</h2>
        </div>
        <button
          className="history-icon-button"
          type="button"
          onClick={onClose}
          aria-label="Close chat history"
          title="Close chat history"
        >
          <X size={15} />
        </button>
      </div>

      <button
        className="history-new-chat"
        type="button"
        onClick={onNewChat}
        disabled={isBusy}
      >
        <Plus size={15} />
        New chat
      </button>

      {isLoading ? (
        <p className="history-note">Loading your chats…</p>
      ) : errorMessage ? (
        <p className="history-note is-error">{errorMessage}</p>
      ) : conversations.length === 0 ? (
        <p className="history-note">
          No saved chats yet. Ask Genie for something and it will be kept here.
        </p>
      ) : (
        <ul className="history-list">
          {conversations.map((conversation) => {
            const isActive = conversation.id === activeConversationId
            return (
              <li className={'history-item' + (isActive ? ' is-active' : '')} key={conversation.id}>
                <button
                  className="history-item-main"
                  type="button"
                  onClick={() => onSelect(conversation.id)}
                  disabled={isBusy || isLoadingConversation}
                  aria-current={isActive ? 'true' : undefined}
                >
                  <span className="history-item-icon" aria-hidden="true">
                    <MessageSquare size={14} />
                  </span>
                  <span className="history-item-copy">
                    <span className="history-item-title">{conversation.title}</span>
                    <span className="history-item-preview">{conversation.preview}</span>
                    <span className="history-item-meta">
                      {formatWhen(conversation.updated_at)}
                      {conversation.message_count > 0 ? ' · ' + conversation.message_count + ' messages' : ''}
                    </span>
                  </span>
                </button>
                <button
                  className="history-delete-button"
                  type="button"
                  onClick={() => onDelete(conversation.id)}
                  disabled={isBusy}
                  aria-label={'Delete chat ' + conversation.title}
                  title="Delete chat"
                >
                  <Trash2 size={13} />
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </aside>
  )
}
