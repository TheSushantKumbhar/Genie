import { ShoppingBag, Sparkles, Trash2 } from 'lucide-react'
import type { UserCart } from '@/lib/genie-chat-api'

type LiveCartPanelProps = {
  cart: UserCart | null
  restaurantName: string | null
  isLoading: boolean
  errorMessage: string
  actionErrorMessage: string
  isClearing: boolean
  isSending: boolean
  onClearCart: () => void
  onReviewOrder: () => void
}

export function LiveCartPanel({
  cart,
  restaurantName,
  isLoading,
  errorMessage,
  actionErrorMessage,
  isClearing,
  isSending,
  onClearCart,
  onReviewOrder,
}: LiveCartPanelProps) {
  const itemCount = cart?.items.reduce((count, item) => count + item.quantity, 0) ?? 0

  return (
    <aside className="live-cart-panel" aria-label="Live cart">
      <div className="cart-panel-header">
        <div>
          <span className="cart-eyebrow">YOUR ORDER</span>
          <h2>Your cart</h2>
          {cart && cart.items.length > 0 && restaurantName && (
            <span className="cart-restaurant-name">{restaurantName}</span>
          )}
        </div>
        <div className="cart-header-actions">
          {itemCount > 0 && (
            <button
              className="cart-clear-button"
              type="button"
              onClick={onClearCart}
              disabled={isClearing}
              aria-label="Clear all items from cart"
            >
              <Trash2 size={12} />
              {isClearing ? 'Clearing…' : 'Clear'}
            </button>
          )}
          <span className="cart-count">{itemCount}</span>
        </div>
      </div>

      {isLoading ? (
        <div className="cart-loading">
          <span className="cart-loading-dot" />
          <span>Checking your cart…</span>
        </div>
      ) : errorMessage ? (
        <p className="cart-error" role="status">{errorMessage}</p>
      ) : !cart || cart.items.length === 0 ? (
        <div className="cart-empty">
          <div className="cart-empty-icon"><ShoppingBag size={20} /></div>
          <strong>Your first bite goes here.</strong>
          <p>Ask Genie to find something, and your cart will update as you decide.</p>
        </div>
      ) : (
        <>
          <div className="cart-items">
            {cart.items.map((item) => (
              <div className="cart-item" key={item.dish_id}>
                <div>
                  <strong>{item.name}</strong>
                  <span>{item.quantity} × ₹{item.unit_price.toLocaleString('en-IN')}</span>
                </div>
                <b>₹{item.line_total.toLocaleString('en-IN')}</b>
              </div>
            ))}
          </div>
          {cart.estimated_eta_minutes !== null && (
            <div className="cart-delivery-time">
              <span>Estimated arrival</span>
              <strong>{cart.estimated_eta_minutes} min</strong>
            </div>
          )}
          <div className="cart-total">
            <span>Subtotal</span>
            <strong>₹{cart.total.toLocaleString('en-IN')}</strong>
          </div>
          <button
            className="cart-review-button"
            type="button"
            onClick={onReviewOrder}
            disabled={isSending || isClearing}
          >
            {isSending ? 'Preparing preview…' : 'Review & place order'}
          </button>
          <p className="cart-confirmation-note">
            Genie will show you a full preview and wait for your yes before placing an order.
          </p>
        </>
      )}

      {actionErrorMessage && (
        <p className="cart-action-error" role="alert">{actionErrorMessage}</p>
      )}

      <div className="cart-safety-note">
        <Sparkles size={15} />
        <span>Your saved diet and avoid list stay active.</span>
      </div>
    </aside>
  )
}
