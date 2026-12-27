import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '@clerk/react'
import { LogoutButton } from '@/components/account/logout-button'
import { ArrowLeft, Moon, PanelLeft, Sparkles, Sun } from 'lucide-react'
import { Link, Navigate } from 'react-router-dom'
import { ChatComposer } from '@/components/chat/chat-composer'
import { ChatHistorySidebar } from '@/components/chat/chat-history-sidebar'
import { ChatMessageList, type ChatMessage } from '@/components/chat/chat-message-list'
import { LiveCartPanel } from '@/components/chat/live-cart-panel'
import { OrderConfirmationBar } from '@/components/chat/order-confirmation-bar'
import { OrderTrackingPanel } from '@/components/chat/order-tracking-panel'
import { ProfileFlowProgress } from '@/components/profile/profile-flow-progress'
import { getSavedProfile } from '@/lib/profile-api'
import { getWeatherSuggestion, type WeatherSuggestion } from '@/lib/weather-suggestion'
import {
  addCartItem,
  clearUserCart,
  deleteUserConversation,
  getUserConversation,
  getUserConversations,
  getUserOrder,
  getUserOrders,
  getUserCart,
  streamGenieReply,
  streamOrderTracking,
  type ConversationSummary,
  type MenuDish,
  type MenuSection,
  type RestaurantSummary,
  type UserOrder,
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

const orderStatusLabels: Record<UserOrder['status'], string> = {
  PLACED: 'Placed',
  ACCEPTED: 'Accepted',
  PREPARING: 'Preparing',
  OUT_FOR_DELIVERY: 'On the way',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
}

export function GenieChatPage() {
  const { getToken, isLoaded, isSignedIn } = useAuth()
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [draft, setDraft] = useState('')
  const [conversationId, setConversationId] = useState<string | null>(null)
  const [cart, setCart] = useState<UserCart | null>(null)
  const [trackingOrder, setTrackingOrder] = useState<UserOrder | null>(null)
  const [orders, setOrders] = useState<UserOrder[]>([])
  const [isOrdersLoading, setIsOrdersLoading] = useState(true)
  const [isLiveTracking, setIsLiveTracking] = useState(false)
  const [trackingError, setTrackingError] = useState('')
  const [isCartLoading, setIsCartLoading] = useState(true)
  const [cartError, setCartError] = useState('')
  const [cartActionError, setCartActionError] = useState('')
  const [isClearingCart, setIsClearingCart] = useState(false)
  const [isSending, setIsSending] = useState(false)
  const [addingDishId, setAddingDishId] = useState<string | null>(null)
  const [menuError, setMenuError] = useState('')
  const [weatherSuggestion, setWeatherSuggestion] = useState<WeatherSuggestion | null>(null)
  const [pendingConfirmation, setPendingConfirmation] = useState(false)
  const [pendingBudgetAck, setPendingBudgetAck] = useState(false)
  const [conversations, setConversations] = useState<ConversationSummary[]>([])
  const [isHistoryOpen, setIsHistoryOpen] = useState(() => window.innerWidth > 900)
  const [isHistoryLoading, setIsHistoryLoading] = useState(true)
  const [isHistoryOpening, setIsHistoryOpening] = useState(false)
  const [historyError, setHistoryError] = useState('')
  const [isDarkMode, setIsDarkMode] = useState(
    () => window.localStorage.getItem('twiggy-genie-theme') === 'dark',
  )
  const activeOrderId = trackingOrder?.id
  const activeOrderStatus = trackingOrder?.status

  useEffect(() => {
    window.localStorage.setItem('twiggy-genie-theme', isDarkMode ? 'dark' : 'light')
  }, [isDarkMode])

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

  const refreshConversations = useCallback(async () => {
    const token = await getToken({ skipCache: true })
    if (!token) throw new Error('Your sign-in session has expired. Please sign in again.')
    setConversations(await getUserConversations(token))
    setHistoryError('')
  }, [getToken])

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return
    let ignoreResult = false

    async function loadWeatherSuggestion() {
      try {
        const token = await getToken({ skipCache: true })
        if (!token) return
        const profile = await getSavedProfile(token)
        if (!profile?.city) return
        const suggestion = await getWeatherSuggestion(profile.city)
        if (!ignoreResult && suggestion) setWeatherSuggestion(suggestion)
      } catch {
        // Weather suggestions are optional; fall back to time-of-day prompts.
      }
    }

    void loadWeatherSuggestion()

    return () => {
      ignoreResult = true
    }
  }, [getToken, isLoaded, isSignedIn])

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return
    let ignoreResult = false

    async function loadConversations() {
      try {
        const token = await getToken({ skipCache: true })
        if (!token) throw new Error('Your sign-in session has expired. Please sign in again.')
        const rows = await getUserConversations(token)
        if (!ignoreResult) {
          setConversations(rows)
          setHistoryError('')
        }
      } catch (error) {
        if (!ignoreResult) {
          setHistoryError(error instanceof Error ? error.message : 'Could not load your chats.')
        }
      } finally {
        if (!ignoreResult) setIsHistoryLoading(false)
      }
    }

    void loadConversations()

    return () => {
      ignoreResult = true
    }
  }, [getToken, isLoaded, isSignedIn])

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

  useEffect(() => {
    if (!isLoaded || !isSignedIn) return
    let ignoreResult = false

    async function loadLatestOrder() {
      try {
        const token = await getToken({ skipCache: true })
        if (!token) throw new Error('Your sign-in session has expired. Please sign in again.')
        const rows = await getUserOrders(token)
        if (ignoreResult) return
        const activeOrder = rows.find((order) => !['DELIVERED', 'CANCELLED'].includes(order.status))
        setOrders(rows)
        setTrackingOrder(activeOrder ?? rows[0] ?? null)
        setTrackingError('')
      } catch (error) {
        if (!ignoreResult) {
          setTrackingError(error instanceof Error ? error.message : 'Could not load order tracking.')
        }
      } finally {
        if (!ignoreResult) setIsOrdersLoading(false)
      }
    }

    void loadLatestOrder()

    return () => {
      ignoreResult = true
    }
  }, [getToken, isLoaded, isSignedIn])

  useEffect(() => {
    if (!isLoaded || !isSignedIn || !activeOrderId) return
    if (activeOrderStatus === 'DELIVERED' || activeOrderStatus === 'CANCELLED') return

    const orderId = activeOrderId
    let cancelled = false
    let controller: AbortController | null = null
    let retryTimer: number | undefined
    let failures = 0

    function applyOrder(latestOrder: UserOrder) {
      if (cancelled) return
      setTrackingOrder((current) => (current?.id === latestOrder.id ? latestOrder : current))
      setOrders((current) =>
        current.map((order) => (order.id === latestOrder.id ? latestOrder : order)),
      )
      setTrackingError('')
    }

    async function refreshOnceFallback() {
      try {
        const token = await getToken({ skipCache: true })
        if (!token) return
        applyOrder(await getUserOrder(token, orderId))
      } catch {
        // Live retry loop will surface persistent tracking failures.
      }
    }

    async function connect() {
      if (cancelled) return
      try {
        const token = await getToken({ skipCache: true })
        if (!token) throw new Error('Your sign-in session has expired. Please sign in again.')
        controller = new AbortController()
        setIsLiveTracking(true)
        await streamOrderTracking(
          token,
          orderId,
          (latestOrder) => {
            failures = 0
            applyOrder(latestOrder)
            if (latestOrder.status === 'DELIVERED' || latestOrder.status === 'CANCELLED') {
              controller?.abort()
              setIsLiveTracking(false)
            }
          },
          controller.signal,
        )
        if (cancelled) return
        setIsLiveTracking(false)
        retryTimer = window.setTimeout(() => void connect(), 3000)
      } catch (error) {
        if (cancelled) return
        if (error instanceof DOMException && error.name === 'AbortError') return
        failures += 1
        setIsLiveTracking(false)
        void refreshOnceFallback()
        if (failures >= 3) {
          setTrackingError(
            error instanceof Error ? error.message : 'Could not stream live order tracking.',
          )
        }
        retryTimer = window.setTimeout(() => void connect(), Math.min(15_000, 2000 * failures))
      }
    }

    void connect()
    return () => {
      cancelled = true
      controller?.abort()
      if (retryTimer) window.clearTimeout(retryTimer)
      setIsLiveTracking(false)
    }
  }, [activeOrderId, activeOrderStatus, getToken, isLoaded, isSignedIn])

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
    setMenuError('')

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
      userQuery: messageText,
    }

    const menuRestaurants = new Map<string, RestaurantSummary>()
    const menuDishesByRestaurant = new Map<string, MenuDish[]>()

    function publishMenus() {
      if (menuDishesByRestaurant.size === 0) return
      const sections: MenuSection[] = Array.from(menuDishesByRestaurant.entries()).map(
        ([restaurantId, dishes]) => {
          const restaurant = menuRestaurants.get(restaurantId)
          return {
            restaurantId,
            restaurantName: restaurant?.name ?? 'Restaurant ' + restaurantId,
            cuisine: restaurant?.cuisine,
            rating: restaurant?.rating,
            etaMinutes: restaurant?.estimated_eta_minutes,
            dishes,
          }
        },
      )
      updateAssistantMessage(assistantId, (message) => ({ ...message, menus: sections }))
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
          if (name === 'search_restaurants') {
            try {
              const parsed = JSON.parse(result) as unknown
              if (Array.isArray(parsed)) {
                for (const row of parsed) {
                  if (!row || typeof row !== 'object') continue
                  const item = row as Partial<RestaurantSummary>
                  if (typeof item.id !== 'string' || typeof item.name !== 'string') continue
                  menuRestaurants.set(item.id, {
                    id: item.id,
                    name: item.name,
                    city: typeof item.city === 'string' ? item.city : '',
                    cuisine: typeof item.cuisine === 'string' ? item.cuisine : '',
                    rating: typeof item.rating === 'number' ? item.rating : 0,
                    estimated_eta_minutes:
                      typeof item.estimated_eta_minutes === 'number' ? item.estimated_eta_minutes : 0,
                  })
                }
                publishMenus()
              }
            } catch {
              // Ignore non-catalogue tool results.
            }
          } else if (name === 'get_menu') {
            try {
              const parsed = JSON.parse(result) as unknown
              if (Array.isArray(parsed)) {
                for (const row of parsed) {
                  if (!row || typeof row !== 'object') continue
                  const dish = row as Partial<MenuDish>
                  if (
                    typeof dish.id !== 'string'
                    || typeof dish.restaurant_id !== 'string'
                    || typeof dish.name !== 'string'
                  ) {
                    continue
                  }
                  if (!menuRestaurants.has(dish.restaurant_id)) {
                    menuRestaurants.set(dish.restaurant_id, {
                      id: dish.restaurant_id,
                      name: 'Restaurant ' + dish.restaurant_id,
                      city: '',
                      cuisine: '',
                      rating: 0,
                      estimated_eta_minutes:
                        typeof dish.estimated_eta_minutes === 'number' ? dish.estimated_eta_minutes : 0,
                    })
                  }
                  const existingDishes = menuDishesByRestaurant.get(dish.restaurant_id) ?? []
                  if (!existingDishes.some((existing) => existing.id === dish.id)) {
                    existingDishes.push({
                      id: dish.id,
                      restaurant_id: dish.restaurant_id,
                      name: dish.name,
                      veg_type:
                        dish.veg_type === 'egg' || dish.veg_type === 'nonveg' ? dish.veg_type : 'veg',
                      jain_friendly: Boolean(dish.jain_friendly),
                      spice_level: typeof dish.spice_level === 'number' ? dish.spice_level : 0,
                      allergens: Array.isArray(dish.allergens)
                        ? dish.allergens.filter((allergen): allergen is string => typeof allergen === 'string')
                        : [],
                      price: typeof dish.price === 'number' ? dish.price : 0,
                      prep_minutes: typeof dish.prep_minutes === 'number' ? dish.prep_minutes : 0,
                      rating: typeof dish.rating === 'number' ? dish.rating : 0,
                      estimated_eta_minutes:
                        typeof dish.estimated_eta_minutes === 'number' ? dish.estimated_eta_minutes : 0,
                    })
                  }
                  menuDishesByRestaurant.set(dish.restaurant_id, existingDishes)
                }
                publishMenus()
              }
            } catch {
              // Ignore non-menu tool results.
            }
          }
          if (name === 'track_order' || name === 'cancel_order') {
            try {
              const order = JSON.parse(result) as Partial<UserOrder>
              if (typeof order.id === 'string' && Array.isArray(order.items)) {
                const nextOrder = order as UserOrder
                setTrackingOrder((current) => (current?.id === nextOrder.id ? nextOrder : current))
                setOrders((current) =>
                  current.some((existing) => existing.id === nextOrder.id)
                    ? current.map((existing) => (existing.id === nextOrder.id ? nextOrder : existing))
                    : [nextOrder, ...current],
                )
                setTrackingError('')
              }
            } catch {
              // Preserve the current card if a tool returned a non-order result.
            }
          }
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
          setPendingConfirmation(Boolean(event.data.pending_confirmation))
          setPendingBudgetAck(Boolean(event.data.requires_budget_ack))
          const placedOrder = event.data.order as UserOrder | null | undefined
          if (placedOrder && typeof placedOrder.id === 'string') {
            setTrackingOrder(placedOrder)
            setOrders((current) => [
              placedOrder,
              ...current.filter((existing) => existing.id !== placedOrder.id),
            ])
            setTrackingError('')
          }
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
      try {
        await refreshConversations()
      } catch {
        // History refresh failure should not hide the completed reply.
      }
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

  async function addDishToCart(dish: MenuDish) {
    if (addingDishId) return
    setAddingDishId(dish.id)
    setMenuError('')
    setCartActionError('')
    try {
      const token = await getToken({ skipCache: true })
      if (!token) throw new Error('Your sign-in session has expired. Please sign in again.')
      const updatedCart = await addCartItem(token, dish.id, 1)
      setCart(updatedCart)
      setCartError('')
      setPendingConfirmation(false)
      setPendingBudgetAck(false)
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Could not add that dish to your cart.'
      setMenuError(message)
      setCartActionError(message)
    } finally {
      setAddingDishId(null)
    }
  }

  function reviewOrder() {
    if (isSending) return
    void sendMessage('Preview my current cart')
  }

  async function openConversation(id: string) {
    if (isSending || isHistoryOpening) return
    setIsHistoryOpening(true)
    setHistoryError('')
    setMenuError('')
    try {
      const token = await getToken({ skipCache: true })
      if (!token) throw new Error('Your sign-in session has expired. Please sign in again.')
      const detail = await getUserConversation(token, id)
      setConversationId(detail.id)
      setPendingConfirmation(Boolean(detail.pending_confirmation))
      setPendingBudgetAck(Boolean(detail.requires_budget_ack))
      setMessages(
        detail.messages.map((message, index) => ({
          id: detail.id + '-' + index,
          role: message.role,
          content: message.content,
          toolTrace: [],
        })),
      )
      if (window.innerWidth <= 680) setIsHistoryOpen(false)
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : 'Could not open that chat.')
    } finally {
      setIsHistoryOpening(false)
    }
  }

  function startNewChat() {
    if (isSending) return
    setConversationId(null)
    setMessages([])
    setDraft('')
    setMenuError('')
    setPendingConfirmation(false)
    setPendingBudgetAck(false)
  }

  async function removeConversation(id: string) {
    if (isSending) return
    if (!window.confirm('Delete this chat from your history?')) return
    setHistoryError('')
    try {
      const token = await getToken({ skipCache: true })
      if (!token) throw new Error('Your sign-in session has expired. Please sign in again.')
      await deleteUserConversation(token, id)
      setConversations((current) => current.filter((conversation) => conversation.id !== id))
      if (id === conversationId) {
        setConversationId(null)
        setMessages([])
        setPendingConfirmation(false)
        setPendingBudgetAck(false)
      }
    } catch (error) {
      setHistoryError(error instanceof Error ? error.message : 'Could not delete that chat.')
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
      setMenuError('')
      setPendingConfirmation(false)
      setPendingBudgetAck(false)
    } catch (error) {
      setCartActionError(error instanceof Error ? error.message : 'Could not clear your cart.')
    } finally {
      setIsClearingCart(false)
    }
  }

  return (
    <main className="genie-chat-page" data-theme={isDarkMode ? 'dark' : 'light'}>
      <div className="genie-chat-shell">
        <header className="chat-topbar">
          <div className="chat-topbar-left">
            <button
              className="chat-history-toggle"
              type="button"
              onClick={() => setIsHistoryOpen((current) => !current)}
              aria-label={isHistoryOpen ? 'Hide chat history' : 'Show chat history'}
              aria-expanded={isHistoryOpen}
              aria-controls="chat-history-sidebar"
              aria-pressed={isHistoryOpen}
              title={isHistoryOpen ? 'Hide previous chats' : 'Show previous chats'}
            >
              <PanelLeft size={17} />
            </button>
            <Link className="chat-wordmark" to="/profile-setup" aria-label="Edit Twiggy Genie profile">
              <span className="chat-logo-mark"><Sparkles size={18} /></span>
              <span>twiggy genie</span>
            </Link>
          </div>
          <ProfileFlowProgress activeStep={3} />
          <div className="chat-header-actions">
            <button
              className="chat-theme-toggle"
              type="button"
              onClick={() => setIsDarkMode((current) => !current)}
              aria-label={isDarkMode ? 'Use light theme' : 'Use dark theme'}
              aria-pressed={isDarkMode}
              title={isDarkMode ? 'Use light theme' : 'Use dark theme'}
            >
              {isDarkMode ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <Link className="chat-edit-profile" to="/profile-setup">
              <ArrowLeft size={15} />
              Preferences
            </Link>
            <LogoutButton />
          </div>
        </header>

        <div className="chat-body">
          {isHistoryOpen && (
            <div id="chat-history-sidebar">
              <ChatHistorySidebar
                conversations={conversations}
                activeConversationId={conversationId}
                isLoading={isHistoryLoading}
                isLoadingConversation={isHistoryOpening}
                isBusy={isSending}
                errorMessage={historyError}
                onSelect={(id) => void openConversation(id)}
                onNewChat={startNewChat}
                onDelete={(id) => void removeConversation(id)}
                onClose={() => setIsHistoryOpen(false)}
              />
            </div>
          )}

          <div className="chat-workspace">
            <section className="genie-conversation" aria-label="Chat with Genie">
            <div className="conversation-heading">
              <div className="conversation-heading-mark"><Sparkles size={17} /></div>
              <div>
                <span className="conversation-kicker">YOUR PERSONAL FOOD ASSISTANT</span>
                <h1>What sounds good?</h1>
              </div>
              {trackingOrder && (
                <div className="chat-live-order-banner" role="status" aria-live="polite">
                  <span className={'chat-live-dot' + (isLiveTracking ? ' is-live' : '')} aria-hidden="true" />
                  <div className="chat-live-order-copy">
                    <span>Order #{trackingOrder.id.slice(0, 8).toUpperCase()}</span>
                    <strong>{orderStatusLabels[trackingOrder.status]}</strong>
                  </div>
                  {isLiveTracking && <span className="chat-live-tag">LIVE</span>}
                </div>
              )}
            </div>

            <ChatMessageList
              messages={messages}
              isStreaming={isSending}
              onPrompt={(prompt) => void sendMessage(prompt)}
              onAddDish={(dish) => void addDishToCart(dish)}
              addingDishId={addingDishId}
              cartRestaurantId={cart?.restaurant_id ?? null}
              cartRestaurantName={cart?.restaurant_name ?? null}
              menuError={menuError}
              weather={weatherSuggestion}
            />

            <div className="conversation-composer-wrap">
              {pendingConfirmation && cart && cart.items.length > 0 && (
                <OrderConfirmationBar
                  cart={cart}
                  requiresBudgetAck={pendingBudgetAck}
                  isSending={isSending}
                  onConfirm={() =>
                    void sendMessage(pendingBudgetAck ? 'I acknowledge the total' : 'yes')
                  }
                  onChangeOrder={() => {
                    document.querySelector<HTMLTextAreaElement>('.chat-composer textarea')?.focus()
                  }}
                />
              )}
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

          <div className="chat-side-rail">
            <LiveCartPanel
              cart={cart}
              restaurantName={cart?.restaurant_name ?? null}
              isLoading={isCartLoading}
              errorMessage={cartError}
              actionErrorMessage={cartActionError}
              isClearing={isClearingCart}
              isSending={isSending}
              onClearCart={() => void clearCart()}
              onReviewOrder={reviewOrder}
            />
            <OrderTrackingPanel
              order={trackingOrder}
              orders={orders}
              isLoadingOrders={isOrdersLoading}
              isLive={isLiveTracking}
              errorMessage={trackingError}
              onSelectOrder={(selected) => {
                setTrackingOrder(selected)
                setTrackingError('')
              }}
            />
            </div>
          </div>
        </div>
      </div>
    </main>
  )
}
