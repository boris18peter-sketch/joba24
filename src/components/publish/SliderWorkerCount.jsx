import { useWorkerStats } from '@/hooks/useWorkerStats';
import { useGlobalCategories } from '@/lib/brand/globalCategories';
import { rootKeyFor } from '@/lib/workerCounts';

/**
 * SliderWorkerCount — how many professionals can answer this task, as one quiet
 * line under the step's question.
 *
 * ── THE SAME NUMBER AS EVERYWHERE ELSE, AND NOTHING MORE ────────────────────
 * The count comes from useWorkerStats, which counts the public pool per parent
 * category — the same function the feed's category tiles and the post-publish
 * scan use. The category key is resolved to its canonical root FIRST, so picking
 * a sub-service cannot make the number drop; the number describes the trade, not
 * the exact job.
 *
 * It is deliberately one small line of muted text: the count is reassurance, not
 * the question, and it must never compete with the headline above it. Nothing is
 * shown at all when nobody matches — a "0 בעלי מקצוע" would be a reason to leave.
 */
export default function SliderWorkerCount({ category, city }) {
  const { map } = useGlobalCategories();
  const rootKey = category ? rootKeyFor(category, map) : '';
  const { count, hasCity } = useWorkerStats(rootKey || category, city);

  if (!count) return null;

  return (
    <div style={{
      display: 'flex', alignItems: 'center', gap: 6,
      marginTop: 12, fontSize: 12.5, fontWeight: 600, color: 'var(--text-3)',
      minWidth: 0,
    }}>
      <span style={{
        width: 6, height: 6, borderRadius: '50%', flexShrink: 0,
        background: 'var(--color-success)',
      }} />
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {count} בעלי מקצוע זמינים{hasCity ? ` ב${city}` : ''}
      </span>
    </div>
  );
}