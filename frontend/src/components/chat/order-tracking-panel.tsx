import { useState } from 'react'
import { Check, ChevronDown, Clock3, History, PackageCheck, Sparkles } from 'lucide-react'
import type { UserOrder } from '@/lib/genie-chat-api'

type OrderTrackingPanelProps = {
  order: UserOrder | null
  orders: UserOrder[]
  isLoadingOrders: boolean
  isLive: boolean
  errorMessage: string
  onSelectOrder: (order: UserOrder) => void
}

const orderSteps = [
  { status: 'PLACED', label: 'Order placed' },
  { status: 'ACCEPTED', label: 'Restaurant accepted' },
  { status: 'PREPARING', label: 'Preparing your food' },
  { status: 'OUT_FOR_DELIVERY', label: 'On the way' },
  { status: 'DELIVERED', label: 'Delivered' },
] as const

const statusLabels: Record<UserOrder['status'], string> = {
  PLACED: 'Placed',
  ACCEPTED: 'Accepted',
  PREPARING: 'Preparing',
  OUT_FOR_DELIVERY: 'On the way',
  DELIVERED: 'Delivered',
  CANCELLED: 'Cancelled',
}

function formatRemainingMinutes(order: UserOrder) {
  const elapsedMinutes = Math.floor((Date.now() - Date.parse(order.placed_at)) / 60_000)
  return Math.max(0, order.estimated_eta_minutes - Math.max(0, elapsedMinutes))
}

function formatOrderDate(value: string) {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

export function OrderTrackingPanel({
  order,
  orders,
  isLoadingOrders,
  isLive,
  errorMessage,
  onSelectOrder,
}: OrderTrackingPanelProps) {
  const [isHistoryOpen, setIsHistoryOpen] = useState(false)
  const statusIndex = order ? orderSteps.findIndex((step) => step.status === order.status) : -1
  const isCancelled = order?.status === 'CANCELLED'
  const isDelivered = order?.status === 'DELIVERED'
  const itemCount = order?.items.reduce((total, item) => total + item.quantity, 0) ?? 0

  return (
    <section className="order-tracking-panel" aria-label="Order tracking" aria-live="polite">
      <header className="tracking-panel-header">
        <div className="tracking-panel-icon" aria-hidden="true">
          {order ? <PackageCheck size={16} /> : <Sparkles size={15} />}
        </div>
        <div className="tracking-panel-title-wrap">
          <span className="tracking-eyebrow-row">
            <span className="tracking-eyebrow">ORDER TRACKING</span>
            {order && isLive && (
              <span className="tracking-live-badge">
                <i aria-hidden="true" />
                Live
              </span>
            )}
          </span>
          <h2>{order ? `Order #${order.id.slice(0, 8).toUpperCase()}` : 'Your next order'}</h2>
        </div>
        {order && (
          <span className={`tracking-status-pill is-${order.status.toLowerCase()}`} role="status">
            {statusLabels[order.status]}
          </span>
        )}
      </header>

      <button
        className="tracking-history-toggle"
        type="button"
        onClick={() => setIsHistoryOpen((current) => !current)}
        aria-expanded={isHistoryOpen}
        aria-label={isHistoryOpen ? 'Hide previous orders' : 'Show previous orders'}
      >
        <History size={13} aria-hidden="true" />
        {isHistoryOpen ? 'Hide previous orders' : 'Previous orders'}
        {orders.length > 0 && <span className="tracking-history-count">{orders.length}</span>}
        <ChevronDown size={13} aria-hidden="true" className={isHistoryOpen ? 'is-open' : ''} />
      </button>

      {isHistoryOpen && (
        <div className="tracking-history" aria-label="Previous orders">
          {isLoadingOrders ? (
            <p className="tracking-empty-copy">Loading your orders…</p>
          ) : orders.length === 0 ? (
            <p className="tracking-empty-copy">No orders placed yet.</p>
          ) : (
            <ul className="tracking-history-list">
              {orders.map((pastOrder) => {
                const pastCount = pastOrder.items.reduce((total, item) => total + item.quantity, 0)
                const isActive = pastOrder.id === order?.id
                return (
                  <li key={pastOrder.id}>
                    <button
                      className={'tracking-history-item' + (isActive ? ' is-active' : '')}
                      type="button"
                      onClick={() => {
                        onSelectOrder(pastOrder)
                        if (window.innerWidth <= 680) setIsHistoryOpen(false)
                      }}
                      aria-current={isActive ? 'true' : undefined}
                    >
                      <span className="tracking-history-top">
                        <strong>#{pastOrder.id.slice(0, 8).toUpperCase()}</strong>
                        <span className={`tracking-history-status is-${pastOrder.status.toLowerCase()}`}>
                          {statusLabels[pastOrder.status]}
                        </span>
                      </span>
                      <span className="tracking-history-meta">
                        {formatOrderDate(pastOrder.placed_at)} · {pastCount} {pastCount === 1 ? 'item' : 'items'} · ₹
                        {pastOrder.total.toLocaleString('en-IN')}
                      </span>
                      {pastOrder.items.length > 0 && (
                        <span className="tracking-history-dishes">
                          {pastOrder.items[0].dish_name}
                          {pastOrder.items.length > 1 ? ` + ${pastOrder.items.length - 1} more` : ''}
                        </span>
                      )}
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}

      {!order ? (
        <p className={`tracking-empty-copy${errorMessage ? ' has-error' : ''}`} role={errorMessage ? 'status' : undefined}>
          {errorMessage || 'Your order status and delivery estimate will appear here.'}
        </p>
      ) : (
        <>
          <div className="tracking-summary">
            <div className="tracking-order-id">
              <span>Order ID</span>
              <code title={order.id}>{order.id}</code>
            </div>
            <div className="tracking-eta">
              <Clock3 size={14} aria-hidden="true" />
              <span>{isDelivered ? 'Delivered' : isCancelled ? 'No delivery' : `About ${formatRemainingMinutes(order)} min`}</span>
            </div>
          </div>

          <p className="tracking-order-items">
            {itemCount} {itemCount === 1 ? 'item' : 'items'} · ₹{order.total.toLocaleString('en-IN')}
            {order.items.length > 0 && <span> · {order.items[0].dish_name}{order.items.length > 1 ? ` + ${order.items.length - 1} more` : ''}</span>}
          </p>

          {isCancelled ? (
            <p className="tracking-cancelled-note">This order was cancelled.</p>
          ) : (
            <ol className="tracking-timeline" aria-label="Order progress">
              {orderSteps.map((step, index) => {
                const isComplete = isDelivered || index < statusIndex
                const isCurrent = !isDelivered && index === statusIndex
                return (
                  <li
                    className={`tracking-step${isComplete ? ' is-complete' : ''}${isCurrent ? ' is-current' : ''}`}
                    key={step.status}
                    aria-current={isCurrent ? 'step' : undefined}
                  >
                    <span className="tracking-step-marker" aria-hidden="true">
                      {isComplete ? <Check size={11} strokeWidth={2.5} /> : null}
                    </span>
                    <span className="tracking-step-label">{step.label}</span>
                    {isCurrent && <span className="tracking-step-state">Now</span>}
                  </li>
                )
              })}
            </ol>
          )}

          {errorMessage && <p className="tracking-refresh-error" role="status">{errorMessage}</p>}
        </>
      )}
    </section>
  )
}
