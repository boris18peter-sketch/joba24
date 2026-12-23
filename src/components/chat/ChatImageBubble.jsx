import { useState } from 'react';
import MediaLightbox from '@/components/MediaLightbox';

/**
 * ChatImageBubble — a chat image that opens in the in-app lightbox.
 *
 * ── THE FRAME IS RESERVED BEFORE THE IMAGE EXISTS ───────────────────────────
 * This was a bare <img>, so it had NO height until the file arrived: every photo
 * in the thread grew from nothing as it downloaded, pushing the messages below
 * it down and the conversation up — the "jumping" a thread full of photos had on
 * every open. The box is now the same size from the first frame, the photo fades
 * into it, and the shimmer behind it is the app's own loading surface. Nothing
 * moves when an image lands, and nothing moves if one never loads.
 *
 * The frame is a thumbnail (the whole picture is one tap away in the lightbox),
 * so a very tall photo is cropped rather than allowed to stretch the row.
 */
const FRAME_W = 220;
const FRAME_H = 165;

export default function ChatImageBubble({ url, isMe, alt = '' }) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState(false);

  return (
    <>
      <div
        onClick={() => setOpen(true)}
        style={{
          width: FRAME_W, height: FRAME_H, flexShrink: 0,
          position: 'relative', overflow: 'hidden',
          borderRadius: 14,
          border: isMe ? 'none' : '1px solid #e2e8f0',
          background: 'var(--surface-3)',
          cursor: 'pointer',
        }}
      >
        {!loaded && <div className="j-img-skeleton" />}
        <img
          src={url}
          alt={alt}
          onLoad={() => setLoaded(true)}
          onError={() => setLoaded(true)}
          style={{
            width: '100%', height: '100%', display: 'block',
            objectFit: 'cover',
            opacity: loaded ? 1 : 0,
            transition: 'opacity 0.18s ease',
          }}
        />
      </div>
      <MediaLightbox
        isOpen={open}
        items={[{ url, type: 'img' }]}
        onClose={() => setOpen(false)}
      />
    </>
  );
}