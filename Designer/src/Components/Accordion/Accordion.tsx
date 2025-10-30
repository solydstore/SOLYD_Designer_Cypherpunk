// Accordion.tsx
// ============================================================================
// Collapsible section with smooth height animations (open/close + live resize).
// ============================================================================

import { useEffect, useRef, type ReactNode } from 'react';
import styles from './Accordion.module.css';

// ============================================================================
// Props
// ============================================================================
interface AccordionProps {
  title: string;
  isOpen: boolean;
  onToggle: () => void;
  children: ReactNode;

  showSwitch?: boolean;
  switchChecked?: boolean;
  onSwitchChange?: (checked: boolean) => void;

  iconSrc?: string;
  iconAlt?: string;

  /** 'plus' (placeholder) or 'v' (white chevron that rotates) */
  indicator?: 'plus' | 'v';
}

// ============================================================================
// Component
// ============================================================================
export default function Accordion({
  title,
  isOpen,
  onToggle,
  children,
  showSwitch = false,
  switchChecked = false,
  onSwitchChange,
  iconSrc,
  iconAlt,
  indicator = 'v',
}: AccordionProps) {
  // --------------------------------------------------------------------------
  // Refs (DOM + animation/observer bookkeeping)
  // --------------------------------------------------------------------------
  const contentRef = useRef<HTMLDivElement>(null);
  const resizeObserverRef = useRef<ResizeObserver | null>(null);
  const transitionGenRef = useRef(0); // guards async handlers per open/close cycle

  // --------------------------------------------------------------------------
  // Open/Close animation + live resize handling
  // --------------------------------------------------------------------------
  useEffect(() => {
    const el = contentRef.current;
    if (!el) return;

    // New "generation" = one open/close cycle. Asynchronous handlers verify
    // they're still in the current generation before mutating styles.
    const gen = ++transitionGenRef.current;

    // Timings & easings (tuned for snappy open, standard close)
    const OPEN_DUR = 360;
    const CLOSE_DUR = 300;
    const EASE_OPEN = 'cubic-bezier(0.22, 1, 0.36, 1)';
    const EASE_CLOSE = 'cubic-bezier(0.4, 0, 0.2, 1)';

    // ---- helpers ------------------------------------------------------------
    const stopObserving = () => {
      resizeObserverRef.current?.disconnect();
      resizeObserverRef.current = null;
    };

    const setClosedHard = () => {
      el.style.transition = 'none';
      el.style.height = '0px';
      el.style.overflow = 'hidden';
      el.dataset.open = 'false';
    };

    const setOpenAuto = () => {
      el.style.transition = 'none';
      el.style.height = 'auto';
      el.style.overflow = 'visible';
      el.dataset.open = 'true';
    };

    if (isOpen) {
      // ───────────────────────────────────────────────────────────────────────
      // OPEN
      // Animate from current height to content's scrollHeight, then snap to auto
      // ───────────────────────────────────────────────────────────────────────
      const start = el.getBoundingClientRect().height || 0;
      const target = el.scrollHeight;

      el.style.transition = 'none';
      el.style.height = `${start}px`;
      el.style.overflow = 'hidden';
      el.dataset.open = 'true';
      void el.offsetHeight; // force reflow

      if (start === target || target === 0) {
        // No size change: jump straight to auto
        if (transitionGenRef.current === gen) setOpenAuto();
      } else {
        el.style.transition = `height ${OPEN_DUR}ms ${EASE_OPEN}`;
        el.style.height = `${target}px`;

        const onEnd = (e: TransitionEvent) => {
          if (e.propertyName !== 'height') return;
          el.removeEventListener('transitionend', onEnd);
          if (transitionGenRef.current !== gen) return; // stale
          setOpenAuto();
        };
        el.addEventListener('transitionend', onEnd);
      }

      // Observe dynamic content changes only while open
      if (!resizeObserverRef.current) {
        resizeObserverRef.current = new ResizeObserver(() => {
          if (transitionGenRef.current !== gen) return;        // stale cycle
          if (el.dataset.open !== 'true') return;              // already closed

          const current = el.getBoundingClientRect().height;
          const next = el.scrollHeight;
          if (Math.abs(current - next) < 1) return;            // negligible

          // Animate height to new scrollHeight
          el.style.transition = 'none';
          el.style.height = `${current}px`;
          el.style.overflow = 'hidden';
          void el.offsetHeight;
          el.style.transition = `height ${OPEN_DUR}ms ${EASE_OPEN}`;
          el.style.height = `${next}px`;

          const onEndAuto = (e: TransitionEvent) => {
            if (e.propertyName !== 'height') return;
            el.removeEventListener('transitionend', onEndAuto);
            if (transitionGenRef.current !== gen) return;
            setOpenAuto();
          };
          el.addEventListener('transitionend', onEndAuto);
        });
        resizeObserverRef.current.observe(el);
      }
    } else {
      // ───────────────────────────────────────────────────────────────────────
      // CLOSE
      // Animate from current rendered height down to 0px, then lock closed
      // ───────────────────────────────────────────────────────────────────────
      stopObserving();

      el.style.transition = 'none';
      const startPx =
        el.style.height === 'auto' || !el.style.height
          ? el.scrollHeight
          : el.getBoundingClientRect().height;

      el.style.height = `${startPx}px`;
      el.style.overflow = 'hidden';
      el.dataset.open = 'false';
      void el.offsetHeight;

      el.style.transition = `height ${CLOSE_DUR}ms ${EASE_CLOSE}`;
      el.style.height = '0px';

      const onEnd = (e: TransitionEvent) => {
        if (e.propertyName !== 'height') return;
        el.removeEventListener('transitionend', onEnd);
        if (transitionGenRef.current !== gen) return; // new open started
        setClosedHard();
      };
      el.addEventListener('transitionend', onEnd);
    }

    // Cleanup on unmount or on prop change (next cycle)
    return () => {
      stopObserving();
    };
  }, [isOpen]);

  // --------------------------------------------------------------------------
  // Render
  // --------------------------------------------------------------------------
  return (
    <div className={`${styles.wrapper} ${switchChecked ? styles.wrapperActive : ''}`}>
      {/* Header row (icon + title + control) */}
      <div className={styles.header} onClick={onToggle}>
        <div className={styles.headerLeft}>
          {iconSrc && (
            <img
              src={iconSrc}
              alt={iconAlt ?? ''}
              className={styles.headerIcon}
              aria-hidden={iconAlt ? undefined : true}
            />
          )}
          <span className={styles.title}>{title}</span>
        </div>

        {/* Right-side control: either a toggle switch or a decorative indicator */}
        <div
          className={styles.headerControls}
          onClick={showSwitch ? (e) => e.stopPropagation() : undefined}
          onMouseDown={showSwitch ? (e) => e.stopPropagation() : undefined}
        >
          {showSwitch ? (
            <label className={styles.switch}>
              <input
                type="checkbox"
                checked={!!switchChecked}
                onChange={(e) => onSwitchChange?.(e.target.checked)}
                aria-label={`Activate ${title}`}
              />
              <span className={styles.track} />
              <span className={styles.thumb} />
            </label>
          ) : (
            <div className={styles.controlSlot} aria-hidden="true">
              {indicator === 'v' ? (
                <span className={`${styles.v} ${isOpen ? styles.vOpen : styles.vClosed}`}>
                  <svg viewBox="0 0 14 14" width="14" height="14">
                    <polyline
                      points="2,4 7,10 12,4"
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth="2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </svg>
                </span>
              ) : (
                <span aria-hidden="true">+</span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Collapsible region */}
      <div ref={contentRef} className={styles.content} data-open="false">
        <div className={styles.contentInner}>{children}</div>
      </div>
    </div>
  );
}
