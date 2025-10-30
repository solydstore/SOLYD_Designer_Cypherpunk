// Components/PhoneModel/PhoneModel.tsx
// ============================================================================
// Phone Model Selector
// - Renders available/coming-soon phone model cards.
// - Pure presentational component (no state/logic).
// ============================================================================

import styles from "./PhoneModel.module.css";

// ============================================================================
// Assets
// ============================================================================
import seekerImg from "../../assets/img/seeker.png";
import comingSoonImg from "../../assets/img/coming_soon.png";

// ============================================================================
// Component
// ============================================================================
export default function PhoneModel() {
  return (
    <div className={styles.wrapper}>
      <div className={styles.cards}>
        {/* Active card */}
        <div className={`${styles.card} ${styles.selected}`}>
          <img
            className={styles.img}
            src={seekerImg}
            alt="Solana Seeker case preview"
            draggable={false}
          />
          <span className={styles.label}>SOLANA SEEKER</span>
        </div>

        {/* Disabled / coming soon */}
        <div className={`${styles.card} ${styles.disabled}`}>
          <img
            className={styles.img}
            src={comingSoonImg}
            alt="iPhone cases coming soon"
            draggable={false}
          />
          <span className={styles.label}>iPhone</span>
        </div>
      </div>
    </div>
  );
}
