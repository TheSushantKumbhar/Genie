import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '@clerk/react'
import { LogoutButton } from '@/components/account/logout-button'
import { ArrowLeft, Sparkles } from 'lucide-react'
import { Link, Navigate } from 'react-router-dom'
import { ChatComposer } from '@/components/chat/chat-composer'
import { ChatMessageList, type ChatMessage } from '@/components/chat/chat-message-list'
import { LiveCartPanel } from '@/components/chat/live-cart-panel'
import { ProfileFlowProgress } from '@/components/profile/profile-flow-progress'
import {
  clearUserCart,
  getUserCart,
  streamGenieReply,
  type UserCart,
} from '@/lib/genie-chat-api'
import './genie-chat-page.css'

function readableDetail(value: unknown) {
  if (typeof value === 'string') return value
  try {
    return JSON.stringify(value)
  } catch {
    return ''
  }
}

export function GenieChatPage() {
  const { getToken, isLoaded, isSignedIn } = useAuth()
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState('')
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [cart, setCart] = useState<UserCart | null>(null)
  const [isCartLoading, setIsCartLoading] = useState(true)
  const [cartError, setCartError] = useState('')
  const [cartActionError, setCartActionError] = useState('')
  const [isClearingCart, setIsClearingCart] = useState(false)
  const [isSending, setIsSending] = useState(false)

  const refreshCart = useCallback(async () => {
    try {
      const token = await getToken({ skipCache: true })
      if (!token) throw new Error('Your sign-in session has expired. Please sign in again.')
      const latestCart = await getUserCart(token)
      setCart(latestCart)
      setCartError('')
      setCartActionError('')
    } catch (error) {
      setCartError(error instanceof Error ? error.message : 'Could not load your cart.')
    } finally {
      setIsCartLoading(false)
    }
  }, [getToken])

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return
    let ignoreResult = false

    async function loadCart() {
      try {
        const token = await getToken({ skipCache: true })
        if (!token) throw new Error('Your sign-in session has expired. Please sign in again.')
        const latestCart = await getUserCart(token)
        if (!ignoreResult) {
          setCart(latestCart)
          setCartError('')
          setCartActionError('')
        }
      } catch (error) {
        if (!ignoreResult) {
          setCartError(error instanceof Error ? error.message : 'Could not load your cart.')
        }
      } finally {
        if (!ignoreResult) setIsCartLoading(false)
      }
    }

    void loadCart()

    return () => {
      ignoreResult = true
    }
  }, [getToken, isLoaded, isSignedIn])

  if (!isLoaded) {
    return <div className="auth-loading" role="status">Opening Genie…</div>
  }

  if (!isSignedIn) return <Navigate to="/sign-in" replace />

  function updateAssistantMessage(
    assistantId: string,
    update: (message: ChatMessage) => ChatMessage,
  ) {
    setMessages((current) =>
      current.map((message) => (message.id === assistantId ? update(message) : message)),
    )
  }

  async function sendMessage(event: FormEvent<HTMLFormElement> | string) {
    const messageText = typeof event === 'string' ? event.trim() : draft.trim()
    if (typeof event !== 'string') event.preventDefault()
    if (!messageText || isSending) return

    setDraft('')
    setIsSending(true)

    const userMessage: ChatMessage = {
      id: crypto.randomUUID(),
      role: 'user',
      content: messageText,
      toolTrace: [],
    }
    const assistantId = crypto.randomUUID()
    const assistantMessage: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      toolTrace: [],
    }

    setMessages((current) => [...current, userMessage, assistantMessage])

    try {
      const token = await getToken({ skipCache: true })
      if (!token) throw new Error('Your sign-in session has expired. Please sign in again.')

      await streamGenieReply(token, messageText, conversationId, async (event) => {
        if (event.name === 'meta' && typeof event.data.conversation_id === 'string') {
          setConversationId(event.data.conversation_id)
        } else if (event.name === 'token' && typeof event.data.text === 'string') {
          updateAssistantMessage(assistantId, (message) => ({
            ...message,
            content: message.content + event.data.text,
          }))
        } else if (event.name === 'tool_call') {
          const name = typeof event.data.name === 'string' ? event.data.name : 'Genie tool'
          const args = readableDetail(event.data.arguments)
          updateAssistantMessage(assistantId, (message) => ({
            ...message,
            toolTrace: [
              ...message.toolTrace,
              {
                id: crypto.randomUUID(),
                label: 'Calling ' + name,
                detail: args.length > 110 ? args.slice(0, 107) + '…' : args,
              },
            ],
          }))
        } else if (event.name === 'tool_result') {
          const name = typeof event.data.name === 'string' ? event.data.name : 'Genie tool'
          const result = readableDetail(event.data.result)
          updateAssistantMessage(assistantId, (message) => ({
            ...message,
            toolTrace: [
              ...message.toolTrace,
              {
                id: crypto.randomUUID(),
                label: name + ' returned',
                detail: result.length > 150 ? result.slice(0, 147) + '…' : result,
              },
            ],
          }))
        } else if (event.name === 'done' && typeof event.data.response === 'string') {
          updateAssistantMessage(assistantId, (message) => ({
            ...message,
            content: message.content || event.data.response as string,
          }))
        } else if (event.name === 'error') {
          const error = typeof event.data.message === 'string'
            ? event.data.message
            : 'Genie could not complete that request. Please try again.'
          updateAssistantMessage(assistantId, (message) => ({ ...message, content: error }))
        }
      })

      await refreshCart()
    } catch (error) {
      updateAssistantMessage(assistantId, (message) => ({
        ...message,
        content:
          error instanceof Error
            ? error.message
            : 'Genie could not complete that request. Please try again.',
      }))
    } finally {
      setIsSending(false)
    }
  }

  async function clearCart() {
    if (!cart?.items.length || isClearingCart) return
    const itemCount = cart.items.reduce((count, item) => count + item.quantity, 0)
    if (!window.confirm(`Clear all ${itemCount} item${itemCount === 1 ? '' : 's'} from your cart?`)) return

    setIsClearingCart(true)
    setCartActionError('')
    try {
      const token = await getToken({ skipCache: true })
      if (!token) throw new Error('Your sign-in session has expired. Please sign in again.')
      setCart(await clearUserCart(token))
    } catch (error) {
      setCartActionError(error instanceof Error ? error.message : 'Could not clear your cart.')
    } finally {
      setIsClearingCart(false)
    }
  }

  return (
    <main className="genie-chat-page">
      <div className="genie-chat-shell">
        <header className="chat-topbar">
          <Link className="chat-wordmark" to="/profile-setup" aria-label="Edit Twiggy Genie profile">
            <span className="chat-logo-mark"><Sparkles size={18} /></span>
            <span>twiggy genie</span>
          </Link>
          <ProfileFlowProgress activeStep={3} />
          <div className="chat-header-actions">
            <Link className="chat-edit-profile" to="/profile-setup">
              <ArrowLeft size={15} />
              Preferences
            </Link>
            <LogoutButton />
          </div>
        </header>

        <div className="chat-workspace">
          <section className="genie-conversation" aria-label="Chat with Genie">
            <div className="conversation-heading">
              <div className="conversation-heading-mark"><Sparkles size={17} /></div>
              <div>
                <span className="conversation-kicker">YOUR PERSONAL FOOD ASSISTANT</span>
                <h1>What sounds good?</h1>
              </div>
            </div>

            <ChatMessageList
              messages={messages}
              isStreaming={isSending}
              onPrompt={(prompt) => void sendMessage(prompt)}
            />

            <div className="conversation-composer-wrap">
              <ChatComposer
                value={draft}
                isSending={isSending}
                onChange={setDraft}
                onSubmit={(event) => void sendMessage(event)}
              />
              <p className="chat-safety-caption">
                Genie remembers your preferences and checks them before adding a dish.
              </p>
            </div>
          </section>

          <LiveCartPanel
            cart={cart}
            isLoading={isCartLoading}
            errorMessage={cartError}
            actionErrorMessage={cartActionError}
            isClearing={isClearingCart}
            onClearCart={() => void clearCart()}
          />
        </div>
      </div>
    </main>
  )
}
