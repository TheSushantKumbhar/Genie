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
  version: number
  items: CartItem[]
  total: number
  estimated_eta_minutes: number | null
}

export type GenieStreamEvent = {
  name: string
  data: Record<string, unknown>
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
