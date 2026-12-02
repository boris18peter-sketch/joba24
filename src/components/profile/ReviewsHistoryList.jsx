import { useMemo } from 'react';
import { Star } from 'lucide-react';
import { useLanguage } from '@/lib/LanguageContext';
import { useDisplayNames } from '@/hooks/useDisplayNames';
import { brandContextCategoryLabel, brandContextTaskTitle } from '@/lib/brand/professionalScope';

const LOCALE_MAP = { he: 'he-IL', ar: 'ar-IL', en: 'en-US', es: 'es-ES', fr: 'fr-FR', ru: 'ru-RU', fil: 'fil-PH', hi: 'hi-IN', zh: 'zh-CN' };

function formatDate(value, lang) {
  if (!value) return '';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString(LOCALE_MAP[lang] || 'he-IL', { day: 'numeric', month: 'short', year: 'numeric' });
}

function Stars({ rating, size = 13 }) {
  const filled = Math.round(Number(rating) || 0);
  return (
    <span style={{ display: 'inline-flex', gap: 2 }}>
      {[1, 2, 3, 4, 5].map((s) => (
        <Star
          key={s}
          size={size}
          color={s <= filled ? '#fbbf24' : 'var(--border-2)'}
          fill={s <= filled ? '#fbbf24' : 'transparent'}
        />
      ))}
    </span>
  );
}

/**
 * ReviewsHistoryList — the profile's history and reviews as ONE simple list.
 *
 * This replaced two separate blocks that rendered the same review twice: a
 * summary with a star-distribution chart, role tabs and review cards, followed
 * by a second list of task cards carrying the same review again. One summary
 * line, then one row per item: stars, date, the task, the words.
 *
 * A review is the item. A completed task that has no review yet is listed too,
 * so the history stays complete — but only COMPLETED work, never a task that is
 * still open.
 */
export default function ReviewsHistoryList({ reviews = [], tasks = [], rating = 0, scope = null, onTaskClick }) {
  const { t, lang } = useLanguage();
  // Reviewer names are resolved by id, so a member who renamed since is shown
  // under their current name. Public reviews carry no reviewer id — the name is
  // simply omitted there.
  const resolveName = useDisplayNames(reviews.map((r) => r.reviewer_id).filter(Boolean));

  const taskById = useMemo(() => {
    const map = {};
    tasks.forEach((tk) => { if (tk?.id) map[tk.id] = tk; });
    return map;
  }, [tasks]);

  const average = Number(rating) > 0
    ? Number(rating)
    : (reviews.length ? reviews.reduce((s, r) => s + (Number(r.rating) || 0), 0) / reviews.length : 0);

  const items = useMemo(() => {
    const reviewedTaskIds = new Set(reviews.map((r) => r.task_id).filter(Boolean));
    const reviewItems = [...reviews]
      .sort((a, b) => new Date(b.created_date || 0) - new Date(a.created_date || 0))
      .map((r) => ({ key: `r-${r.id}`, review: r, task: r.task_id ? taskById[r.task_id] : null }));
    const taskItems = tasks
      .filter((tk) => tk && tk.status === 'COMPLETED' && !reviewedTaskIds.has(tk.id))
      .sort((a, b) => new Date(b.completed_at || b.updated_date || b.created_date || 0)
        - new Date(a.completed_at || a.updated_date || a.created_date || 0))
      .map((tk) => ({ key: `t-${tk.id}`, review: null, task: tk }));
    return [...reviewItems, ...taskItems];
  }, [reviews, tasks, taskById]);

  if (!items.length) {
    return (
      <div style={{ textAlign: 'center', padding: '36px 16px' }}>
        <div style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--text-1)' }}>{t('hist_no_worker')}</div>
        <div style={{ fontSize: 12, color: 'var(--text-3)', marginTop: 6 }}>{t('history_will_appear')}</div>
      </div>
    );
  }

  return (
    <div style={{ background: 'var(--surface-2)', border: '1px solid var(--border-1)', borderRadius: 16, overflow: 'hidden' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '14px 16px', borderBottom: '1px solid var(--border-1)' }}>
        <span style={{ fontSize: 30, fontWeight: 900, color: 'var(--text-1)', lineHeight: 1 }}>
          {average > 0 ? average.toFixed(1) : '—'}
        </span>
        <div>
          <Stars rating={average} size={14} />
          <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-3)', marginTop: 4 }}>
            {t('rev_count', { n: reviews.length })}
          </div>
        </div>
      </div>

      {items.map((item, i) => {
        const { review, task } = item;
        const title = task?.title ? brandContextTaskTitle(task.title, task.category, scope, t) : '';
        const category = review?.task_category || task?.category || '';
        const name = review?.reviewer_id ? resolveName(review.reviewer_id) : '';
        const date = formatDate(review?.created_date || task?.completed_at || task?.updated_date, lang);
        const open = task && onTaskClick ? () => onTaskClick(task.id) : undefined;

        return (
          <div
            key={item.key}
            onClick={open}
            style={{
              padding: '13px 16px',
              borderTop: '1px solid var(--border-1)',
              cursor: open ? 'pointer' : 'default',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
              {review ? <Stars rating={review.rating} /> : <span />}
              <span style={{ fontSize: 11, fontWeight: 600, color: 'var(--text-3)' }}>
                {formatDate(review?.created_date || task?.completed_at || task?.updated_date, lang)}
              </span>
            </div>

            {title && (
              <div style={{ fontSize: 14, fontWeight: 800, color: 'var(--text-1)', marginTop: 6, lineHeight: 1.35 }}>
                {title}
              </div>
            )}

            {review?.comment && (
              <p className="selectable-text" style={{ fontSize: 13.5, color: 'var(--text-2)', lineHeight: 1.6, margin: '4px 0 0' }}>
                {review.comment}
              </p>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginTop: 6, fontSize: 11.5, fontWeight: 600, color: 'var(--text-3)' }}>
              {review && !task?.title && (
                <span>{review.role === 'worker' ? t('review_from_client') : t('review_from_worker')}</span>
              )}
              {review?.reviewer_id && resolveName(review.reviewer_id) && (
                <span>{resolveName(review.reviewer_id)}</span>
              )}
              {(review?.task_category || task?.category) && (
                <span>{brandContextCategoryLabel(review?.task_category || task?.category, scope, t)}</span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}