import { useState } from 'react'
import { AlertTriangle, ChevronDown, Plus } from 'lucide-react'
import type { MenuDish, MenuSection } from '@/lib/genie-chat-api'

type RestaurantMenuTableProps = {
  sections: MenuSection[]
  userQuery?: string
  replyText: string
  cartRestaurantId: string | null
  cartRestaurantName: string | null
  addingDishId: string | null
  isBusy: boolean
  errorMessage: string
  onAddDish: (dish: MenuDish) => void
}

const MAX_RELATED_DISHES = 4

function normalize(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ')
}

function baseDishName(name: string) {
  return normalize(name.replace(/\s*\([^)]*\)\s*/g, ' '))
}

function matchesUserRequest(dish: MenuDish, normalizedQuery: string, queryTokens: Set<string>) {
  const base = baseDishName(dish.name)
  if (base.length < 3) return false
  if (normalizedQuery.includes(base)) return true
  const tokens = base.split(' ').filter((token) => token.length > 1)
  return tokens.length > 0 && tokens.every((token) => queryTokens.has(token))
}

function matchesReply(dish: MenuDish, normalizedReply: string) {
  const full = normalize(dish.name)
  if (full.length >= 3 && normalizedReply.includes(full)) return true
  const base = baseDishName(dish.name)
  return base.length >= 3 && normalizedReply.includes(base)
}

function byRatingThenPrice(a: MenuDish, b: MenuDish) {
  return b.rating - a.rating || a.price - b.price
}

function dishMeta(dish: MenuDish) {
  const diet = dish.veg_type === 'veg' ? 'Veg' : dish.veg_type === 'egg' ? 'Egg' : 'Non-veg'
  const parts = [diet]
  if (dish.jain_friendly) parts.push('Jain')
  parts.push(`Spice ${dish.spice_level}/5`)
  parts.push(dish.allergens.length > 0 ? dish.allergens.join(', ') : 'No allergens')
  return parts.join(' · ')
}

export function RestaurantMenuTable({
  sections,
  userQuery = '',
  replyText,
  cartRestaurantId,
  cartRestaurantName,
  addingDishId,
  isBusy,
  errorMessage,
  onAddDish,
}: RestaurantMenuTableProps) {
  const [fullMenuSections, setFullMenuSections] = useState<Record<string, boolean>>({})
  if (sections.length === 0) return null

  const normalizedQuery = normalize(userQuery)
  const queryTokens = new Set(normalizedQuery.split(' ').filter((token) => token.length > 1))
  const normalizedReply = normalize(replyText)

  const matchedSections = sections.map((section) => ({
    section,
    queryMatches: section.dishes.filter((dish) =>
      matchesUserRequest(dish, normalizedQuery, queryTokens),
    ),
    replyMatches: section.dishes.filter((dish) => matchesReply(dish, normalizedReply)),
  }))
  const hasQueryMatches = matchedSections.some((entry) => entry.queryMatches.length > 0)
  const hasReplyMatches = matchedSections.some((entry) => entry.replyMatches.length > 0)

  const visibleSections = matchedSections.flatMap(({ section, queryMatches, replyMatches }) => {
    const related = hasQueryMatches ? queryMatches : hasReplyMatches ? replyMatches : []
    const isFallback = !hasQueryMatches && !hasReplyMatches
    const ranked = (isFallback
      ? [...section.dishes].sort(byRatingThenPrice).slice(0, MAX_RELATED_DISHES)
      : [...related].sort(byRatingThenPrice).slice(0, MAX_RELATED_DISHES))
    if (ranked.length === 0) return []
    return [{ section, related: ranked, totalRelated: isFallback ? ranked.length : related.length, isFallback }]
  })

  if (visibleSections.length === 0) return null

  return (
    <div className="menu-options-panel">
      <div className="menu-options-intro">
        <span className="menu-options-eyebrow">VERIFIED MENU OPTIONS</span>
        <p>Dishes related to your request are shown first. Use Full menu to see everything at a restaurant.</p>
      </div>

      {errorMessage && (
        <p className="menu-options-error" role="alert">
          <AlertTriangle size={13} aria-hidden="true" />
          {errorMessage}
        </p>
      )}

      {visibleSections.map(({ section, related, totalRelated, isFallback }) => {
        const hasOtherRestaurantInCart = Boolean(cartRestaurantId) && cartRestaurantId !== section.restaurantId
        const sectionMeta = [
          section.cuisine,
          section.rating ? `${section.rating.toFixed(1)}★` : null,
          section.etaMinutes ? `~${section.etaMinutes} min` : null,
        ].filter(Boolean).join(' · ')
        const isFullMenu = Boolean(fullMenuSections[section.restaurantId])
        const displayedDishes = isFullMenu ? section.dishes : related
        const canExpandFullMenu = section.dishes.length > related.length
        const countLabel = isFullMenu
          ? `${section.dishes.length} ${section.dishes.length === 1 ? 'dish' : 'dishes'}`
          : isFallback
            ? `${related.length} top ${related.length === 1 ? 'dish' : 'dishes'}`
            : `${related.length} of ${section.dishes.length} related`

        return (
          <section className="menu-section" key={section.restaurantId}>
            <header className="menu-section-header">
              <div className="menu-section-title">
                <strong>{section.restaurantName}</strong>
                {sectionMeta && <span>{sectionMeta}</span>}
              </div>
              <div className="menu-section-actions">
                <span className="menu-section-count">{countLabel}</span>
                {canExpandFullMenu && (
                  <button
                    className="menu-section-toggle"
                    type="button"
                    onClick={() =>
                      setFullMenuSections((current) => ({
                        ...current,
                        [section.restaurantId]: !isFullMenu,
                      }))
                    }
                    aria-expanded={isFullMenu}
                    aria-label={`${isFullMenu ? 'Show only related dishes' : 'Show full menu'} for ${section.restaurantName}`}
                  >
                    {isFullMenu ? 'Relevant' : 'Full menu'}
                    <ChevronDown
                      size={12}
                      aria-hidden="true"
                      className={isFullMenu ? 'is-open' : ''}
                    />
                  </button>
                )}
              </div>
            </header>

            {hasOtherRestaurantInCart && (
              <p className="menu-conflict-note" role="status">
                Your cart has items from {cartRestaurantName || 'another restaurant'}. Place that order
                first, then start a separate order from {section.restaurantName}.
              </p>
            )}

            {!isFullMenu && totalRelated > related.length && (
              <p className="menu-related-note">
                Showing {related.length} of {totalRelated} related dishes. Open Full menu for all{' '}
                {section.dishes.length} dishes.
              </p>
            )}

            <div className="menu-table-wrap">
              <table className="menu-table">
                <thead>
                  <tr>
                    <th>Dish</th>
                    <th>Details</th>
                    <th>ETA</th>
                    <th>Price</th>
                    <th><span className="sr-only">Add to cart</span></th>
                  </tr>
                </thead>
                <tbody>
                  {displayedDishes.map((dish) => {
                    const isAdding = addingDishId === dish.id
                    const isDisabled = isBusy || Boolean(addingDishId) || hasOtherRestaurantInCart
                    return (
                      <tr key={dish.id}>
                        <td><strong>{dish.name}</strong></td>
                        <td><span className="menu-dish-meta">{dishMeta(dish)}</span></td>
                        <td>{dish.estimated_eta_minutes} min</td>
                        <td>₹{dish.price.toLocaleString('en-IN')}</td>
                        <td>
                          <button
                            className="menu-add-button"
                            type="button"
                            onClick={() => onAddDish(dish)}
                            disabled={isDisabled}
                            aria-label={`Add ${dish.name} from ${section.restaurantName} to cart`}
                            title={
                              hasOtherRestaurantInCart
                                ? `Place your ${cartRestaurantName || 'current'} order first`
                                : undefined
                            }
                          >
                            <Plus size={13} aria-hidden="true" />
                            {isAdding ? 'Adding…' : 'Add'}
                          </button>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </section>
        )
      })}
    </div>
  )
}
