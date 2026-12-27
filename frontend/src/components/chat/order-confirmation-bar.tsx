import { Check, Pencil, ShieldAlert, Sparkles } from 'lucide-react'
import type { UserCart } from '@/lib/genie-chat-api'

type OrderConfirmationBarProps = {
  cart: UserCart
  requiresBudgetAck: boolean
  isSending: boolean
  onConfirm: () => void
  onChangeOrder: () => void
}

export function OrderConfirmationBar({
  cart,
  requiresBudgetAck,
  isSending,
  onConfirm,
  onChangeOrder,
}: OrderConfirmationBarProps) {
  const itemCount = cart.items.reduce((count, item) => count + item.quantity, 0)

  return (
    <div className="order-confirmation-bar" role="status" aria-live="polite">
      <div className="order-confirmation-icon" aria-hidden="true">
        {requiresBudgetAck ? <ShieldAlert size={17} /> : <Sparkles size={16} />}
      </div>
      <div className="order-confirmation-copy">
        <span className="order-confirmation-eyebrow">
          {requiresBudgetAck ? 'ACKNOWLEDGEMENT NEEDED' : 'READY FOR YOUR CONFIRMATION'}
        </span>
        <strong>
          {requiresBudgetAck ? 'This order is above ₹2,000' : 'Place this order?'}
        </strong>
        <span className="order-confirmation-summary">
          {itemCount} {itemCount === 1 ? 'item' : 'items'} · ₹{cart.total.toLocaleString('en-IN')}
          {cart.estimated_eta_minutes !== null ? ` · ~${cart.estimated_eta_minutes} min` : ''}
        </span>
      </div>
      <div className="order-confirmation-actions">
        <button
          className="order-confirmation-change"
          type="button"
          onClick={onChangeOrder}
          disabled={isSending}
        >
          <Pencil size={13} aria-hidden="true" />
          Change
        </button>
        <button
          className="order-confirmation-confirm"
          type="button"
          onClick={onConfirm}
          disabled={isSending}
        >
          <Check size={14} aria-hidden="true" />
          {isSending ? 'Working…' : requiresBudgetAck ? 'Acknowledge total' : 'Confirm order'}
        </button>
      </div>
    </div>
  )
}
