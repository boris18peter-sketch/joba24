import { useMemo } from 'react';
import { useWorkerPool } from '@/hooks/useWorkerPool';
import { useBrandCategories } from '@/lib/brand/brandCategories';
import { categoryMatches } from '@/lib/brand/categoryTree';

/**
 * useWorkerFaces — the real profile photos of the professionals who work in the
 * category the task was just published in.
 *
 * ── SAME POOL, SAME MATCHING AS THE PUBLISH FORM ───────────────────────────
 * It reads the shared worker pool (`useWorkerPool`, the same query key the
 * publish form's avatar row and every count use) and matches categories the
 * exact same way `LiveWorkerAvatars` does — in BOTH directions, so a
 * professional who listed the whole trade matches a single service and the
 * other way round. Nothing here is a new matching mechanism: it is the existing
 * one, drawn larger.
 *
 * Only people who actually uploaded a photo are returned. A missing photo is a
 * shorter row, never a drawn placeholder — the point of the faces is that they
 * are real.
 */
export function useWorkerFaces(category, max) {
  const { data: pool = [] } = useWorkerPool();
  const { globalMap } = useBrandCategories();

  return useMemo(() => {
    if (!category) return [];
    const matches = (key) =>
      categoryMatches(category, key, globalMap) || categoryMatches(key, category, globalMap);
    const matching = pool.filter((u) => u.profile_photo && (u.preferred_categories || []).some(matches));
    // No cap by default: the radar fills every slot it can and rotates the rest
    // through them, so the whole pool is represented rather than a sample of it.
    return max ? matching.slice(0, max) : matching;
  }, [pool, category, globalMap, max]);
}

export default useWorkerFaces;