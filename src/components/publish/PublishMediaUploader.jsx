import { useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, X, Camera, ImagePlus, Video } from 'lucide-react';
import { base44 } from '@/api/base44Client';
import MediaLightbox from '@/components/MediaLightbox';
import VideoThumb from '@/components/VideoThumb';
import { compressImage } from '@/lib/imageCompress';
import { permissionState, showPermissionPopup } from '@/lib/permissionPopup';

/**
 * PublishMediaUploader — photos and one video, as a toolbar INSIDE the
 * description box.
 *
 * ── ONE ICON, THREE WAYS IN ─────────────────────────────────────────────────
 * There were three pills on this row (צילום / וידאו / העלאה) and they all
 * answered the same question — "how do I attach something?" — so the row read as
 * three competing buttons and ate the width the category needed. There is now
 * ONE MEDIA icon (a picture with a plus — the same language as an attach
 * control everywhere else, so it reads as "you can add media here" at a
 * glance), and the three ways in are the choices behind it: a photo from
 * the camera, a recorded video, or a file from the device. Nothing about the
 * upload, the limits or the camera changed.
 *
 * ── WHY THE CAMERA IS NOT A PLAIN FILE INPUT ────────────────────────────────
 * A single <input accept="image/*,video/*"> with no `capture` attribute only
 * ever opens the GALLERY on Android — "I can only choose an existing photo, I
 * cannot take one". Capacitor launches the camera intent when, and only when,
 * the input carries `capture`. So the camera is its own input with
 * `capture="environment"` (the rear camera, the one that photographs a job) and
 * the gallery keeps the plain input.
 *
 * `actions` and `trailing` let the description box put its own controls on the
 * same row (the dictation button, the category picker) instead of stacking a
 * second row of small buttons under this one.
 */
const MAX_IMAGES = 4;

export default function PublishMediaUploader({
  images = [], videoUrl = '', onImagesChange, onVideoChange,
  showUpload = true, actions = null, trailing = null,
}) {
  const [uploading, setUploading] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // Which attached item the viewer is showing (null = closed).
  const [viewerIndex, setViewerIndex] = useState(null);
  const galleryRef = useRef(null);
  const cameraRef = useRef(null);
  const videoRef = useRef(null);

  // ── WHY THE UPLOAD IS PARALLEL AND COMPRESSED ───────────────────────────────
  // A phone photo is 3–12 MB, so two photos used to mean two full uploads back to
  // back — the "upload takes forever" wait was almost entirely bytes in the
  // request body. Photos are downscaled to 1600px in the browser first (the same
  // helper the chat already uses), which typically cuts the body by 80–95% and is
  // visually identical everywhere a task photo is shown, and the files are
  // prepared and uploaded in PARALLEL, so two photos cost the time of the larger
  // one instead of the sum of both. What ends up attached is unchanged.
  const handleFiles = async (files) => {
    if (!files?.length) return;
    setUploading(true);
    try {
      const prepared = await Promise.all(Array.from(files).map((file) => (
        String(file.type || '').startsWith('image/') ? compressImage(file) : file
      )));
      const uploaded = await Promise.all(prepared.map(async (file) => {
        const { file_url } = await base44.integrations.Core.UploadFile({ file });
        return { file_url, isVideo: String(file.type || '').startsWith('video/') };
      }));

      const newImages = [...images];
      let newVideo = videoUrl;
      for (const { file_url, isVideo } of uploaded) {
        if (isVideo) newVideo = file_url;
        else if (newImages.length < MAX_IMAGES) newImages.push(file_url);
      }
      onImagesChange(newImages);
      onVideoChange(newVideo);
    } finally {
      setUploading(false);
    }
  };

  // ── THE TAP MUST OPEN THE CAMERA SYNCHRONOUSLY (iOS) ──────────────────────
  // This used to await the permission state BEFORE clicking the input. On iOS
  // that await is fatal: a file input may only be opened from inside the user's
  // own tap, and once the handler has awaited anything the gesture is over — so
  // WKWebView silently ignores the click and the button looks dead even though
  // the camera is allowed in Settings. (Safari also cannot answer a camera
  // permission query at all, so the wait bought nothing.)
  //
  // The click is therefore the FIRST thing that happens. The permission is then
  // checked in the background, purely to EXPLAIN a camera that is blocked —
  // it can no longer stand between the tap and the picker.
  const openCamera = (ref) => {
    ref.current?.click();
    permissionState('camera').then((state) => {
      if (state === 'denied') {
        showPermissionPopup({ kind: 'camera', mode: 'denied', onRetry: () => ref.current?.click() });
      }
    }).catch(() => {});
  };

  const removeImage = (idx) => onImagesChange(images.filter((_, i) => i !== idx));
  const hasMedia = images.length > 0 || !!videoUrl;

  // One list for the viewer: the photos in their order, then the video.
  const viewerItems = [
    ...images.map((url) => ({ url, type: 'image' })),
    ...(videoUrl ? [{ url: videoUrl, type: 'video' }] : []),
  ];

  // ── THE ONE ACTION ─────────────────────────────────────────────────────────
  // A 36px square holding a picture icon was the whole invitation to attach
  // something: half a row of empty width beside it, and no word saying what it
  // did. It is now the LEFT HALF of the row — the same height, fill and radius
  // as the dictation button beside it — carrying its own name, "העלאת מדיה".
  // Half the row each, so the pair is symmetrical; 46px tall, so it is a real
  // tap target without turning into the loudest thing in the field.
  const iconBtn = {
    flex: '1 1 0', minWidth: 0,
    display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 7,
    height: 46, padding: '0 10px', borderRadius: 12,
    background: 'var(--brand-primary-light)', border: '1px solid var(--border-2)',
    cursor: 'pointer',
    color: 'var(--brand-primary)',
    fontFamily: 'inherit', fontSize: 14, fontWeight: 800,
    WebkitTapHighlightColor: 'transparent',
  };

  // ── BIG ENOUGH TO SEE, AND OBVIOUSLY TAPPABLE ─────────────────────────────
  // A 46px square was a strip too small to recognise your own photo in, let
  // alone aim at — so the full-screen viewer existed while being hard to find.
  // The thumbnail is now the size of a thumbnail: 78px, the picture legible, the
  // tap target the whole square.
  const thumb = {
    position: 'relative', width: 78, height: 78, borderRadius: 14, overflow: 'hidden',
    border: '1px solid var(--border-2)', flexShrink: 0,
    boxShadow: 'var(--shadow-xs)',
  };

  const removeBtn = {
    position: 'absolute', top: 3, insetInlineEnd: 3, width: 22, height: 22, borderRadius: '50%',
    background: 'rgba(0,0,0,0.6)', border: 'none', cursor: 'pointer',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    minHeight: 'unset', minWidth: 'unset', zIndex: 1,
  };

  // The whole thumbnail is the button that opens the viewer.
  const thumbOpen = {
    position: 'absolute', inset: 0, padding: 0, border: 'none',
    background: 'transparent', cursor: 'zoom-in',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    minHeight: 'unset', minWidth: 'unset',
  };

  // The three ways in, behind the one icon.
  const choices = [
    { icon: Camera, label: 'צילום תמונה', run: () => openCamera(cameraRef) },
    { icon: Video, label: 'הקלטת וידאו', run: () => openCamera(videoRef) },
    { icon: ImagePlus, label: 'העלאה מהמכשיר', run: () => galleryRef.current?.click() },
  ];

  return (
    <div style={{ marginTop: 6, paddingTop: 8, borderTop: '1px solid var(--border-1)' }}>
      {/* ── ONE ROW, FILLED EDGE TO EDGE ─────────────────────────────────────
          The controls used to sit at the start of the row with a flexible spacer
          after them, so whatever width the category did not take was left as an
          empty band on one side. The category now GROWS into that space (see
          CategoryServiceSelector), so the two square actions and the category
          fill the row exactly, with one even gap between each of them. */}
      <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
        {showUpload && (
          <button
            type="button"
            onClick={() => setMenuOpen(true)}
            disabled={uploading}
            style={iconBtn}
            aria-label="העלאת מדיה"
            title="העלאת מדיה"
          >
            {uploading ? <Loader2 size={18} className="animate-spin" /> : <ImagePlus size={18} strokeWidth={2.2} />}
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>העלאת מדיה</span>
          </button>
        )}
        {actions}
        {trailing}
      </div>

      {/* The media the publisher actually attached — same row, under the text */}
      {hasMedia && (
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, overflowX: 'auto', marginTop: 10, paddingBottom: 2 }}>
          {images.map((url, i) => (
            <div key={url + i} style={thumb}>
              <button
                type="button"
                onClick={() => setViewerIndex(i)}
                style={thumbOpen}
                aria-label="צפייה בתמונה"
              >
                <img src={url} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
              </button>
              <button type="button" onClick={() => removeImage(i)} style={removeBtn} aria-label="הסרה">
                <X size={13} color="white" />
              </button>
            </div>
          ))}
          {videoUrl && (
            <div style={thumb}>
              <button
                type="button"
                onClick={() => setViewerIndex(images.length)}
                style={thumbOpen}
                aria-label="צפייה בווידאו"
              >
                {/* The video's OWN first frame, so the publisher recognises what
                    they attached instead of a black square. */}
                <VideoThumb src={videoUrl} playSize={22} />
              </button>
              <button type="button" onClick={() => onVideoChange('')} style={removeBtn} aria-label="הסרה">
                <X size={13} color="white" />
              </button>
            </div>
          )}
          <span style={{ fontSize: 10.5, fontWeight: 700, color: 'var(--text-3)', flexShrink: 0 }}>
            {images.length}/{MAX_IMAGES}
          </span>
        </div>
      )}

      <input
        ref={galleryRef}
        type="file"
        accept="image/*,video/*"
        multiple
        style={{ display: 'none' }}
        onChange={e => { handleFiles(e.target.files); e.target.value = ''; }}
      />
      <input
        ref={cameraRef}
        type="file"
        accept="image/*"
        capture="environment"
        style={{ display: 'none' }}
        onChange={e => { handleFiles(e.target.files); e.target.value = ''; }}
      />
      {/* Video capture — `capture` with a video type is what opens the camera in
          RECORDING mode; the gallery input can only ever offer existing files. */}
      <input
        ref={videoRef}
        type="file"
        accept="video/*"
        capture="environment"
        style={{ display: 'none' }}
        onChange={e => { handleFiles(e.target.files); e.target.value = ''; }}
      />

      {/* ── THE THREE WAYS IN ────────────────────────────────────────────────
          Closed in the same tap that opens the picker: the choice runs inside
          the tap handler, so the file input still opens from the visitor's own
          gesture (iOS refuses it otherwise). */}
      {menuOpen && createPortal(
        <div className="mobile-sheet-overlay" onClick={() => setMenuOpen(false)}>
          <div
            className="mobile-sheet"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: 440, padding: '0 16px 18px' }}
          >
            <div className="j-sheet-handle" />
            <div style={{ padding: '14px 4px 8px', fontSize: 15, fontWeight: 800, color: 'var(--text-1)' }}>
              הוספת מדיה למשימה
            </div>
            {choices.map(({ icon: Icon, label, run }) => (
              <button
                key={label}
                type="button"
                onClick={() => { setMenuOpen(false); run(); }}
                style={{
                  width: '100%', display: 'flex', alignItems: 'center', gap: 12,
                  padding: '11px 6px', background: 'none', border: 'none',
                  borderTop: '1px solid var(--border-1)', cursor: 'pointer', textAlign: 'start',
                }}
              >
                <span style={{
                  width: 38, height: 38, borderRadius: 12, flexShrink: 0,
                  background: 'var(--brand-primary-light)', color: 'var(--brand-primary)',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  <Icon size={18} strokeWidth={2.1} />
                </span>
                <span style={{ fontSize: 14.5, fontWeight: 700, color: 'var(--text-1)' }}>{label}</span>
              </button>
            ))}
          </div>
        </div>,
        document.body
      )}

      {/* Tapping an attached photo or video opens it full screen — the publisher
          can check what they actually attached instead of guessing from a small
          thumbnail, and swipe between the items. */}
      <MediaLightbox
        isOpen={viewerIndex !== null}
        items={viewerItems}
        initialIndex={viewerIndex || 0}
        onClose={() => setViewerIndex(null)}
      />
    </div>
  );
}