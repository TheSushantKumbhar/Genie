import { Sparkles } from 'lucide-react'
import profileFoodImage from '@/assets/profile-food.jpg'

export function ProfileStoryPanel() {
  return (
    <aside className="profile-story-panel">
      <a className="profile-wordmark" href="/" aria-label="Twiggy Genie home">
        twiggy genie<span className="wordmark-spark">✳</span>
      </a>

      <div className="profile-food-frame">
        <img
          className="profile-food-image"
          src={profileFoodImage}
          alt="Fresh paneer tikka with roti and mint chutney"
        />
        <div className="food-image-caption">
          <span className="caption-line" />
          <span>Made for your kind of hungry.</span>
        </div>
      </div>

      <div className="profile-story-copy">
        <h2>Good food,<br />your way.</h2>
        <p>Genie learns what matters to you, then finds a meal that fits.</p>
        <div className="story-spark" aria-hidden="true">
          <Sparkles size={17} />
          <span />
          <span />
        </div>
      </div>

      <div className="profile-story-footer">
        <span className="footer-dot" />
        <span>Thoughtfully picked. Happily delivered.</span>
      </div>
    </aside>
  )
}
