import { useEffect, useMemo, useState } from 'react';
import { useWorkerPool } from '@/hooks/useWorkerPool';
import { useBrandCategories } from '@/lib/brand/brandCategories';
import { categoryMatches } from '@/lib/brand/categoryTree';
import { useAuth } from '@/lib/AuthContext';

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
 * ── NEVER THE PUBLISHER HIMSELF ────────────────────────────────────────────
 * One account is often both a publisher and a professional. Seeing your own
 * face in "the professionals who will answer this" is nonsense at exactly the
 * moment the claim is meant to be believable, so the signed-in user is excluded
 * from his own radar.
 *
 * ── A FACE APPEARS ONLY ONCE ITS PICTURE HAS ───────────────────────────────
 * Each photo is loaded up front, and a worker is handed to the radar only after
 * their picture has actually decoded. The radar therefore opens on real faces
 * and fills in, instead of opening a ring of empty circles that pop in one by
 * one. Nobody is dropped: every worker who has a photo is still shown, just at
 * the moment their face exists rather than before it.
 *
 * Only people who actually uploaded a photo are returned. A missing photo is a
 * shorter row, never a drawn placeholder — the point of the faces is that they
 * are real.
 */
export function useWorkerFaces(category, max) {
  const { data: pool = [] } = useWorkerPool();
  const { globalMap } = useBrandCategories();
  const { user: me } = useAuth();

  // Ids whose photo is decoded and ready to draw.
  const [loaded, setLoaded] = useState(() => new Set());

  const matching = useMemo(() => {
    if (!category) return [];
    const matches = (key) =>
      categoryMatches(category, key, globalMap) || categoryMatches(key, category, globalMap);
    return pool.filter((u) => u.profile_photo
      && u.id !== me?.id
      && (u.preferred_categories || []).some(matches));
  }, [pool, category, globalMap, me?.id]);

  useEffect(() => {
    let cancelled = false;
    matching.forEach((w) => {
      if (loaded.has(w.id)) return;
      const img = new Image();
      img.onload = () => {
        if (cancelled) return;
        setLoaded((prev) => (prev.has(w.id) ? prev : new Set(prev).add(w.id)));
      };
      // A photo that never arrives simply never becomes a circle.
      img.src = w.profile_photo;
    });
    return () => { cancelled = true; };
  }, [matching, loaded]);

  const ready = useMemo(
    () => matching.filter((w) => loaded.has(w.id)),
    [matching, loaded],
  );

  // No cap by default: the radar fills every slot it can and rotates the rest
  // through them, so the whole pool is represented rather than a sample of it.
  return max ? ready.slice(0, max) : ready;
}

export default useWorkerFaces;