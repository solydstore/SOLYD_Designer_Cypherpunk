// Components/PopUp/PopUp.tsx
// ============================================================================
// Modal: Confirmation Pop-up
// - Simple confirm/cancel modal dialog.
// - Prevents body scroll while open.
// - Click on backdrop cancels; clicks inside modal do not propagate.
// ============================================================================

import { useEffect } from "react";
import styles from "./PopUp.module.css";

// ============================================================================
// Props
// ============================================================================
type Props = {
  open: boolean;
  title?: string;
  message?: string;
  confirmText?: string;
  cancelText?: string;
  onConfirm: () => void;
  onCancel: () => void;
};

// ============================================================================
// Component
// ============================================================================
export default function PopUp({
  open,
  title = "Confirm",
  message = "Are you sure?",
  confirmText = "Yes",
  cancelText = "No",
  onConfirm,
  onCancel,
}: Props) {
  // --------------------------------------------------------------------------
  // Side effects
  // - Lock body scroll when modal is open; restore on unmount or close.
  // --------------------------------------------------------------------------
  useEffect(() => {
    const prev = document.body.style.overflow;
    if (open) document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [open]);

  // If closed, render nothing
  if (!open) return null;

  // --------------------------------------------------------------------------
  // Render
  // --------------------------------------------------------------------------
  return (
    <div className={styles.backdrop} onClick={onCancel}>
      <div
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className={styles.header}>
          <h3 className={styles.title}>{title}</h3>
        </div>

        {/* Body */}
        <div className={styles.body}>
          <p>{message}</p>
        </div>

        {/* Actions */}
        <div className={styles.actions}>
          <button
            type="button"
            className={`${styles.btn} ${styles.btnGhost}`}
            onClick={onCancel}
          >
            {cancelText}
          </button>
          <button
            type="button"
            className={`${styles.btn} ${styles.btnDanger}`}
            onClick={onConfirm}
          >
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}
