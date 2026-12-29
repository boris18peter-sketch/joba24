import { useEffect, useRef, useState } from 'react';

/**
 * CategoryCarousel — the "או התחל מקטגוריה" rail of the published-tasks empty state.
 *
 * Every category the caller hands over is rendered, in the order it was handed
 * over. This component never sorts, filters or renames anything: the order is
 * whatever the task creation form uses, so the two can never drift apart.
 *
 * One icon tile and one short label per category, scrolling horizontally. Every
 * tile is identical — same size, same radius, same stroke weight, same colour —
 * because the icons come from one line-icon set rather than from the catalogue's
 * emoji, which the device draws differently on every phone. In RTL the FIRST
 * category sits at the right edge and the rail scrolls leftwards, which the
 * browser does natively once `dir="rtl"` is in effect.
 */
export default function CategoryCarousel({ items = [], onSelect, isRTL = true, selected = '' }) {
  const railRef = useRef(null);
  const itemRefs = useRef({});
  const touchRef = useRef({ x: 0, y: 0, moved: false });
  const [scrollable, setScrollable] = useState(false);

  // ── THE RAIL OPENS ON THE CATEGORY THAT IS ALREADY CHOSEN ─────────────────
  // A caller that marks a selection ("the publish form's first step") gets the
  // rail positioned at that tile. Without this, re-opening the rail — pressing
  // "שנה" on a category far down the list — dropped the publisher back at the
  // FIRST tile, so the category they were in was off screen and the rail looked
  // like it had forgotten the choice. Instant, not smooth: this is where the
  // rail already IS, not a journey across it.
  useEffect(() => {
    if (!selected) return;
    const el = itemRefs.current[selected];
    if (!el || typeof el.scrollIntoView !== 'function') return;
    el.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'auto' });
  }, [selected, items.length]);

  // A scroll hint only makes sense when there is really more to scroll to, so
  // the fade is attached only while the rail actually overflows.
  useEffect(() => {
    const el = railRef.current;
    if (!el) return;
    const check = () => setScrollable(el.scrollWidth - el.clientWidth > 8);
    check();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(check);
    ro.observe(el);
    return () => ro.disconnect();
  }, [items.length]);

  // A swipe must scroll the rail and NOT open a category. The movement is
  // measured on touch, and the click that follows a real swipe is swallowed.
  const onTouchStart = (e) => {
    const p = e.touches[0];
    touchRef.current = { x: p.clientX, y: p.clientY, moved: false };
  };
  const onTouchMove = (e) => {
    const p = e.touches[0];
    if (Math.abs(p.clientX - touchRef.current.x) + Math.abs(p.clientY - touchRef.current.y) > 8) {
      touchRef.current.moved = true;
    }
  };
  const handleSelect = (key) => {
    if (touchRef.current.moved) { touchRef.current.moved = false; return; }
    onSelect(key);
  };

  if (!items.length) return null;

  const fade = scrollable
    // The fade starts late (92%) so the deliberate 34px peek of the next tile is
    // still clearly visible and only its very edge softens.
    ? `linear-gradient(${isRTL ? 'to left' : 'to right'}, #000 92%, transparent 100%)`
    : undefined;

  return (
    <>
      <div
        ref={railRef}
        className="j-cat-rail"
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        style={{
          display: 'flex', alignItems: 'flex-start', gap: 8,
          overflowX: 'auto', overflowY: 'hidden',
          overscrollBehaviorX: 'contain',
          WebkitOverflowScrolling: 'touch',
          scrollbarWidth: 'none',
          paddingBottom: 2,
          maskImage: fade,
          WebkitMaskImage: fade,
        }}
      >
        {items.map(({ key, label, Icon, count = 0 }) => {
          // `selected` is optional: a rail that only NAVIGATES (the feed) passes
          // nothing, and a rail that also shows which section is open (the
          // publish form's first screen) passes its key.
          const active = !!selected && selected === key;
          return (
          <button
            key={key}
            type="button"
            ref={(el) => { itemRefs.current[key] = el; }}
            onClick={() => handleSelect(key)}
            title={label}
            aria-pressed={selected ? active : undefined}
            className="j-cat-item"
            style={{
              flex: '0 0 auto',
              display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6,
              padding: 0, background: 'none', border: 'none',
              cursor: 'pointer', fontFamily: 'inherit',
              WebkitTapHighlightColor: 'transparent',
            }}
          >
            <span className="j-cat-icon" style={{
              position: 'relative',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: active ? 'var(--brand-primary-light)' : 'var(--surface-2)',
              border: `1.5px solid ${active ? 'var(--brand-primary)' : 'var(--border-1)'}`,
              boxShadow: 'var(--shadow-xs)',
              color: 'var(--brand-primary)',
              transition: 'background 0.16s, border-color 0.16s',
            }}>
              <Icon size={21} strokeWidth={1.9} />
              {/* How many professionals offer this section right now — the live
                  dot plus the real count, the same signal the publish form gives
                  once a category is chosen. Nobody available → no badge at all,
                  never a "0" sitting on the tile. */}
              {count > 0 && (
                <span style={{
                  position: 'absolute', top: -5, insetInlineStart: -6,
                  display: 'inline-flex', alignItems: 'center', gap: 3,
                  height: 16, padding: '0 5px', borderRadius: 999,
                  background: 'var(--surface-2)',
                  border: '1px solid var(--border-1)',
                  boxShadow: 'var(--shadow-xs)',
                }}>
                  <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#22c55e', flexShrink: 0 }} />
                  <span style={{
                    fontSize: 9.5, fontWeight: 800, color: 'var(--text-2)',
                    lineHeight: 1, fontVariantNumeric: 'tabular-nums',
                  }}>
                    {count}
                  </span>
                </span>
              )}
            </span>
            {/* A long category name is never renamed and never cut to "אסלה /
                ניאג…": it takes up to TWO centred lines, and every item reserves
                the SAME height whether it uses one line or two — so a two-line
                name can never make its tile taller than its neighbours, and the
                whole rail stays on one rhythm. The full name stays available as
                the button's title. */}
            <span className="j-cat-labelbox">
              <span className="j-cat-label" style={{
                display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical',
                overflow: 'hidden', wordBreak: 'break-word',
                fontWeight: active ? 800 : 700, lineHeight: 1.28,
                color: active ? 'var(--text-1)' : 'var(--text-2)', textAlign: 'center', maxWidth: '100%',
              }}>
                {label}
              </span>
            </span>
          </button>
          );
        })}
      </div>

      <style>{`
        .j-cat-rail::-webkit-scrollbar { display: none; }
        /* ── A DELIBERATE PEEK, NOT AN ACCIDENTAL CUT ──────────────────────────
           Tiles were a fixed 80px, so however wide the screen was the fifth one
           was sliced at an arbitrary point and read as a broken layout. The tile
           width is now derived from the rail itself so that exactly FOUR tiles
           fit and the fifth always shows the SAME 34px sliver — the same hint on
           every device, at every width, with the icon still half visible so it is
           obviously more of the same thing rather than a chopped element. */
        .j-cat-item { width: calc((100% - 66px) / 4); }
        .j-cat-icon {
          width: 46px; height: 46px; border-radius: 15px; flex-shrink: 0;
        }
        .j-cat-icon svg { width: 21px; height: 21px; }
        .j-cat-labelbox {
          height: 32px; width: 100%;
          display: flex; align-items: center; justify-content: center;
        }
        .j-cat-label { font-size: 11.5px; }

        /* ── ON A COMPUTER THE TILE IS THE SAME SIZE, THE ROOM AROUND IT IS NOT ──
           Four tiles stretched across a wide screen put a 46px icon in the middle
           of a 190px column: the categories read as small and far apart instead
           of as one rail. The tile now keeps a size a thumb and an eye agree on,
           and the row simply ends where it ends. */
        @media (min-width: 700px) {
          .j-cat-item { width: 108px; }
          .j-cat-icon { width: 60px; height: 60px; border-radius: 19px; }
          .j-cat-icon svg { width: 28px; height: 28px; }
          .j-cat-labelbox { height: 38px; }
          .j-cat-label { font-size: 13px; }
        }
      `}</style>
    </>
  );
}