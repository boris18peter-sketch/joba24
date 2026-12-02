import { useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { classifyReviews } from '@/lib/reviewClassification';
import { useLanguage } from '@/lib/LanguageContext';
import ReviewsHistoryList from './ReviewsHistoryList';

/**
 * HistorySheet — the "היסטוריה וביקורות" sheet, shared by the personal and the
 * public profile so the two can never drift apart.
 *
 * ── THE SHEET SCROLLS ────────────────────────────────────────────────────────
 * The body used to be a plain block inside a max-height flex column: its height
 * followed its content, so a profile with more than a screen of reviews simply
 * ran off the bottom and nothing scrolled. It is now the flex child that owns
 * the remaining height (`flex: 1` + `min-height: 0`, which is what actually lets
 * a flex item shrink below its content), and it is the element that scrolls.
 *
 * ── ROLE TABS ONLY WHEN BOTH ROLES EXIST ─────────────────────────────────────
 * Someone who both posts tasks and does them is reviewed in two different
 * capacities, so the list is offered in three views: everything, as the poster
 * and as the professional. For an account that only ever did one of the two the
 * tabs are not shown at all — one view is not a choice.
 */
export default function HistorySheet({
  open,
  onClose,
  reviews = [],
  tasks = [],
  profileUserId,
  rating = 0,
  scope = null,
  onTaskClick,
  showRoleTabs = false,
}) {
  const { t, isRTL } = useLanguage();
  const [filter, setFilter] = useState('all');

  if (!open) return null;

  // The ONE classifier the rest of the app uses: a review's role comes from the
  // real task relationship, never from the review text.
  const { aboutWorker, aboutClient } = classifyReviews(reviews, profileUserId, tasks);

  const tabs = showRoleTabs
    ? [
        { key: 'all', label: t('rev_seg_all'), count: reviews.length },
        { key: 'client', label: t('rev_seg_as_client'), count: aboutClient.length },
        { key: 'worker', label: t('rev_seg_as_worker'), count: aboutWorker.length },
      ]
    : [];

  const visibleReviews = !showRoleTabs || filter === 'all'
    ? reviews
    : filter === 'client' ? aboutClient : aboutWorker;

  const visibleTasks = !showRoleTabs || filter === 'all'
    ? tasks
    : tasks.filter((tk) => (filter === 'client' ? tk.client_id === profileUserId : tk.worker_id === profileUserId));

  return createPortal(
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'var(--overlay-bg)', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
      onClick={onClose}
    >
      <div
        className="j-modal-surface"
        style={{
          background: 'var(--brand-modal-bg, var(--surface-2))',
          borderRadius: 'var(--brand-modal-radius, 24px) var(--brand-modal-radius, 24px) 0 0',
          width: '100%',
          maxWidth: 480,
          maxHeight: '85dvh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '18px 20px 12px', borderBottom: '1px solid var(--border-1)', flexShrink: 0 }}>
          <span style={{ fontSize: 16, fontWeight: 800, color: 'var(--text-1)' }}>{t('pr_history_reviews')}</span>
          <button
            onClick={onClose}
            aria-label={t('close', 'סגור')}
            style={{ width: 32, height: 32, borderRadius: 10, background: 'var(--surface-3)', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <X size={16} color="var(--text-2)" />
          </button>
        </div>

        {tabs.length > 0 && (
          <div style={{ display: 'flex', gap: 4, background: 'var(--surface-3)', borderRadius: 12, padding: 4, margin: '12px 20px 0', flexShrink: 0 }}>
            {tabs.map((tab) => {
              const active = tab.key === filter;
              return (
                <button
                  key={tab.key}
                  onClick={() => setFilter(tab.key)}
                  style={{
                    flex: 1, minWidth: 0, minHeight: 36, borderRadius: 9, border: 'none', cursor: 'pointer',
                    background: active ? 'var(--surface-2)' : 'transparent',
                    boxShadow: active ? 'var(--shadow-xs)' : 'none',
                    color: active ? 'var(--brand-primary)' : 'var(--text-2)',
                    fontSize: 11.5, fontWeight: active ? 800 : 700,
                    display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 3,
                    padding: '6px 2px', transition: 'all 0.15s',
                  }}
                >
                  {tab.label}
                  <span style={{ fontSize: 10, fontWeight: 700, color: 'var(--text-3)' }}>({tab.count})</span>
                </button>
              );
            })}
          </div>
        )}

        {/* The scrolling body: the only part of the sheet that moves. */}
        <div
          dir={isRTL ? 'rtl' : 'ltr'}
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: 'auto',
            overscrollBehavior: 'contain',
            WebkitOverflowScrolling: 'touch',
            padding: '14px 20px 32px',
          }}
        >
          <ReviewsHistoryList
            reviews={visibleReviews}
            tasks={visibleTasks}
            // A filtered view has no single stored rating to show, so it shows
            // the average of the reviews it actually lists.
            rating={filter === 'all' ? rating : 0}
            scope={scope}
            onTaskClick={onTaskClick}
          />
        </div>
      </div>
    </div>,
    document.body,
  );
}