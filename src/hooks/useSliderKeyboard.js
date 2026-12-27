import { useEffect } from 'react';

/**
 * useSliderKeyboard — keeps the step-by-step publish form the height of the
 * VISIBLE screen while the on-screen keyboard is open.
 *
 * ── WHY THIS IS NEEDED AT ALL ───────────────────────────────────────────────
 * The page declares `interactive-widget=resizes-content`, which Android honours
 * by shrinking the layout viewport: the form simply gets shorter and the action
 * bar stays above the keyboard on its own.
 *
 * iOS ignores it. There the layout keeps its full height and only the VISUAL
 * viewport shrinks, so the action bar — the last thing in the column — ends up
 * behind the keyboard, and the publisher has to close the keyboard to reach the
 * button that moves the form forward.
 *
 * So while a keyboard is actually up, the form's own height is pinned to the
 * visual viewport. The stage above it shrinks (it is `flex: 1; min-height: 0`),
 * the field the publisher is typing in stays where it is, and the bar sits
 * directly on top of the keyboard.
 *
 * ── IT ONLY EVER SHRINKS, AND ONLY FOR A KEYBOARD ───────────────────────────
 * A shrink of more than 120px WITH an editable element focused is a keyboard; a
 * rotation or a resized window is not, and it leaves the height alone (the
 * high-water mark moves down instead). When no keyboard is up the inline height
 * is removed entirely, so the form goes back to filling its container exactly
 * as before and nothing about the normal layout depends on this hook.
 */
export function useSliderKeyboard(ref) {
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window === 'undefined') return;
    const vv = window.visualViewport;
    if (!vv) return;

    let baseline = vv.height;
    let frame = 0;
    let open = false;

    const apply = () => {
      frame = 0;
      const h = Math.round(vv.height);
      if (h > baseline) baseline = h;

      const active = document.activeElement;
      const editable = !!active && (active.tagName === 'TEXTAREA' || active.tagName === 'INPUT' || active.isContentEditable);
      // A shrink with nothing focused is a rotation, not a keyboard.
      if (baseline - h > 120 && !editable) baseline = h;

      const next = baseline - h > 120;
      if (next === open) return;
      open = next;

      if (open) {
        el.style.height = `${h}px`;
        // The home-indicator inset would otherwise leave a gap between the bar
        // and the keyboard.
        el.style.setProperty('--j-kb-safe', '0px');
      } else {
        el.style.height = '';
        el.style.removeProperty('--j-kb-safe');
      }
    };

    const schedule = () => {
      if (frame) return;
      frame = requestAnimationFrame(apply);
    };

    vv.addEventListener('resize', schedule);
    // A blur can close the keyboard without a resize ever arriving.
    document.addEventListener('focusout', schedule);

    return () => {
      if (frame) cancelAnimationFrame(frame);
      vv.removeEventListener('resize', schedule);
      document.removeEventListener('focusout', schedule);
      el.style.height = '';
      el.style.removeProperty('--j-kb-safe');
    };
  }, [ref]);
}