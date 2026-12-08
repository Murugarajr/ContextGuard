import { riskFindingDomId } from './RiskCard';

/** How long the target card stays highlighted unless the user interacts first. */
export const FINDING_HIGHLIGHT_MS = 2500;
/** Attribute that drives the highlight style (`[data-highlighted='true']` in global.css). */
export const FINDING_HIGHLIGHT_ATTR = 'data-highlighted';
/** Space left above the target so its heading is not flush with the container edge. */
const SCROLL_OFFSET_PX = 16;

let clearActiveHighlight: (() => void) | undefined;

function prefersReducedMotion(): boolean {
  return (
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** Nearest ancestor that scrolls vertically, or `undefined` when only the document scrolls. */
function scrollableAncestor(element: HTMLElement): HTMLElement | undefined {
  for (let node = element.parentElement; node; node = node.parentElement) {
    if (node === document.body || node === document.documentElement) return undefined;
    const { overflowY } = window.getComputedStyle(node);
    if (/(auto|scroll|overlay)/.test(overflowY) && node.scrollHeight > node.clientHeight) {
      return node;
    }
  }
  return undefined;
}

/**
 * Scrolls the target into view using only this document's own scroll containers.
 *
 * `Element.scrollIntoView` also scrolls every ancestor browsing context, which inside the Forge
 * iframe moves the host Jira page (and its header). Explicit `scrollTo` calls on an element or on
 * this frame's `window` never propagate to the parent page.
 */
function scrollWithinApp(target: HTMLElement) {
  const behavior: ScrollBehavior = prefersReducedMotion() ? 'auto' : 'smooth';
  const container = scrollableAncestor(target);
  const targetTop = target.getBoundingClientRect().top;
  if (container) {
    const top =
      targetTop - container.getBoundingClientRect().top + container.scrollTop - SCROLL_OFFSET_PX;
    container.scrollTo({ top: Math.max(0, top), behavior });
    return;
  }
  window.scrollTo({ top: Math.max(0, targetTop + window.scrollY - SCROLL_OFFSET_PX), behavior });
}

/**
 * Brings a rendered finding into view inside the app, moves keyboard focus to it, and highlights it
 * briefly. The highlight clears after `durationMs`, when focus leaves the card, or on the next
 * pointer or key interaction. Starting a new reveal clears the previous highlight first.
 *
 * Returns `false` when the finding is not rendered.
 */
export function revealFinding(findingId: string, durationMs = FINDING_HIGHLIGHT_MS): boolean {
  const target = document.getElementById(riskFindingDomId(findingId));
  if (!target) return false;

  clearActiveHighlight?.();
  scrollWithinApp(target);
  target.focus({ preventScroll: true });
  target.setAttribute(FINDING_HIGHLIGHT_ATTR, 'true');

  const listenerOptions = { capture: true } as const;
  const clear = () => {
    clearTimeout(timer);
    target.removeAttribute(FINDING_HIGHLIGHT_ATTR);
    target.removeEventListener('blur', clear);
    document.removeEventListener('pointerdown', clear, listenerOptions);
    document.removeEventListener('keydown', clear, listenerOptions);
    if (clearActiveHighlight === clear) clearActiveHighlight = undefined;
  };
  clearActiveHighlight = clear;
  const timer = setTimeout(clear, durationMs);
  target.addEventListener('blur', clear);
  // Registered after the triggering click has finished dispatching, so it cannot clear itself.
  document.addEventListener('pointerdown', clear, listenerOptions);
  document.addEventListener('keydown', clear, listenerOptions);
  return true;
}
