import { API_BASE_URL } from '@/lib/profile-api'

export type CartItem = {
  dish_id: string
  name: string
  quantity: number
  unit_price: number
  line_total: number
  veg_type: 'veg' | 'egg' | 'nonveg'
  spice_level: number
  allergens: string[]
}

export type UserCart = {
  id: string
  restaurant_id: string | null
  restaurant_name?: string | null
  version: number
  items: CartItem[]
  total: number
  estimated_eta_minutes: number | null
}

export type MenuDish = {
  id: string
  restaurant_id: string
  name: string
  veg_type: 'veg' | 'egg' | 'nonveg'
  jain_friendly: boolean
  spice_level: number
  allergens: string[]
  price: number
  prep_minutes: number
  rating: number
  estimated_eta_minutes: number
}

export type MenuSection = {
  restaurantId: string
  restaurantName: string
  cuisine?: string
  rating?: number
  etaMinutes?: number
  dishes: MenuDish[]
}

export type RestaurantSummary = {
  id: string
  name: string
  city: string
  cuisine: string
  rating: number
  estimated_eta_minutes: number
}

export type OrderStatus =
  | 'PLACED'
  | 'ACCEPTED'
  | 'PREPARING'
  | 'OUT_FOR_DELIVERY'
  | 'DELIVERED'
  | 'CANCELLED'

export type UserOrder = {
  id: string
  restaurant_id: string
  status: OrderStatus
  total: number
  estimated_eta_minutes: number
  delivery_address: string | null
  placed_at: string
  items: Array<{
    dish_id: string
    dish_name: string
    quantity: number
    unit_price: number
    line_total: number
  }>
}

export type GenieStreamEvent = {
  name: string
  data: Record<string, unknown>
}

export type ConversationSummary = {
  id: string
  title: string
  preview: string
  message_count: number
  created_at: string
  updated_at: string
}

export type StoredChatMessage = {
  role: 'user' | 'assistant'
  content: string
}

export type ConversationDetail = {
  id: string
  title: string
  messages: StoredChatMessage[]
  pending_confirmation: boolean
  requires_budget_ack: boolean
  created_at: string
  updated_at: string
}

type StreamEventHandler = (event: GenieStreamEvent) => void | Promise<void>

async function apiError(response: Response): Promise<Error> {
  const body = (await response.json().catch(() => null)) as
    | { detail?: string }
    | null
  return new Error(body?.detail || 'Genie could not complete that request.')
}

export async function getUserCart(token: string): Promise<UserCart> {
  const response = await fetch(API_BASE_URL + '/api/cart', {
    headers: { Authorization: 'Bearer ' + token },
  })

  if (!response.ok) throw await apiError(response)
  return (await response.json()) as UserCart
}

export async function clearUserCart(token: string): Promise<UserCart> {
  const response = await fetch(API_BASE_URL + '/api/cart', {
    method: 'DELETE',
    headers: { Authorization: 'Bearer ' + token },
  })

  if (!response.ok) throw await apiError(response)
  return (await response.json()) as UserCart
}

export async function addCartItem(
  token: string,
  dishId: string,
  quantity = 1,
): Promise<UserCart> {
  const response = await fetch(API_BASE_URL + '/api/cart/items', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ dish_id: dishId, quantity }),
  })

  if (!response.ok) throw await apiError(response)
  return (await response.json()) as UserCart
}

export async function getUserOrders(token: string): Promise<UserOrder[]> {
  const response = await fetch(API_BASE_URL + '/api/orders', {
    headers: { Authorization: 'Bearer ' + token },
  })

  if (!response.ok) throw await apiError(response)
  return (await response.json()) as UserOrder[]
}

export async function getUserOrder(token: string, orderId: string): Promise<UserOrder> {
  const response = await fetch(API_BASE_URL + '/api/orders/' + encodeURIComponent(orderId), {
    headers: { Authorization: 'Bearer ' + token },
  })

  if (!response.ok) throw await apiError(response)
  return (await response.json()) as UserOrder
}

export async function streamOrderTracking(
  token: string,
  orderId: string,
  onOrder: (order: UserOrder) => void,
  signal?: AbortSignal,
): Promise<void> {
  const response = await fetch(
    API_BASE_URL + '/api/orders/' + encodeURIComponent(orderId) + '/stream',
    {
      headers: {
        Authorization: 'Bearer ' + token,
        Accept: 'text/event-stream',
      },
      signal,
    },
  )

  if (!response.ok) throw await apiError(response)
  if (!response.body) throw new Error('Could not open live order tracking.')

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  async function dispatch(block: string) {
    let eventName = 'message'
    const dataLines: string[] = []
    for (const line of block.split('\n')) {
      if (line.startsWith(':')) continue
      if (line.startsWith('event:')) eventName = line.slice(6).trim()
      if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
    }
    if (!dataLines.length) return
    try {
      const data = JSON.parse(dataLines.join('\n')) as Partial<UserOrder>
      if (eventName === 'order' && typeof data.id === 'string' && typeof data.status === 'string') {
        onOrder(data as UserOrder)
      }
    } catch {
      // Ignore unreadable stream frames; next event or reconnect will recover.
    }
  }

  while (true) {
    const { done, value } = await reader.read()
    if (done) {
      buffer += decoder.decode()
      if (buffer.trim()) await dispatch(buffer)
      return
    }
    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n')
    const blocks = buffer.split('\n\n')
    buffer = blocks.pop() ?? ''
    for (const block of blocks) {
      if (block.trim()) await dispatch(block)
    }
  }
}

export async function getUserConversations(token: string): Promise<ConversationSummary[]> {
  const response = await fetch(API_BASE_URL + '/api/conversations', {
    headers: { Authorization: 'Bearer ' + token },
  })

  if (!response.ok) throw await apiError(response)
  return (await response.json()) as ConversationSummary[]
}

export async function getUserConversation(
  token: string,
  conversationId: string,
): Promise<ConversationDetail> {
  const response = await fetch(
    API_BASE_URL + '/api/conversations/' + encodeURIComponent(conversationId),
    { headers: { Authorization: 'Bearer ' + token } },
  )

  if (!response.ok) throw await apiError(response)
  return (await response.json()) as ConversationDetail
}

export async function deleteUserConversation(
  token: string,
  conversationId: string,
): Promise<void> {
  const response = await fetch(
    API_BASE_URL + '/api/conversations/' + encodeURIComponent(conversationId),
    { method: 'DELETE', headers: { Authorization: 'Bearer ' + token } },
  )

  if (!response.ok) throw await apiError(response)
}

export async function streamGenieReply(
  token: string,
  message: string,
  conversationId: string | null,
  onEvent: StreamEventHandler,
): Promise<void> {
  const response = await fetch(API_BASE_URL + '/api/chat', {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
    },
    body: JSON.stringify({
      message,
      conversation_id: conversationId,
    }),
  })

  if (!response.ok) throw await apiError(response)
  if (!response.body) throw new Error('Genie could not open a live response. Please try again.')

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  async function dispatch(block: string) {
    let eventName = 'message'
    const dataLines: string[] = []

    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) eventName = line.slice(6).trim()
      if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
    }

    if (!dataLines.length) return

    try {
      const data = JSON.parse(dataLines.join('\n')) as Record<string, unknown>
      await onEvent({ name: eventName, data })
    } catch {
      await onEvent({ name: 'error', data: { message: 'Genie sent an unreadable response.' } })
    }
  }

  while (true) {
    const { done, value } = await reader.read()

    if (done) {
      buffer += decoder.decode()
      if (buffer.trim()) await dispatch(buffer)
      return
    }

    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n')
    const blocks = buffer.split('\n\n')
    buffer = blocks.pop() ?? ''

    for (const block of blocks) {
      if (block.trim()) await dispatch(block)
    }
  }
}
