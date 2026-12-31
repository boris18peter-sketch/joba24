import { Loader2, Mic, MicOff } from 'lucide-react';
import CategoryServiceSelector from '@/components/CategoryServiceSelector';
import { useLanguage } from '@/lib/LanguageContext';

/**
 * PublishDescriptionTools — the two controls that belong to the WORDS:
 * dictation, and which category this task is.
 *
 * ── A BUTTON WITH A WORD ON IT, NOT A LONE ICON ────────────────────────────
 * Dictation used to be a 36px square holding a microphone, beside another 36px
 * square holding a picture, on a row that had half a screen of empty width left
 * over. Two small symbols at one edge read as an afterthought: nobody could tell
 * what they did without pressing one, and the width they were given said they
 * did not matter.
 *
 * They are now TWO EQUAL BUTTONS that share the row exactly — half each, the
 * same height, the same fill, an icon and its word. Dictation says "הקלטת תיאור"
 * and the attach button beside it says "העלאת מדיה" (see PublishMediaUploader),
 * so both are understood at a glance, the row is symmetrical, and the pair sits
 * in the field like it belongs to it. The size is deliberately restrained — a
 * field's tools must stay quieter than the field itself.
 *
 * ── THE CATEGORY TAKES ITS OWN LINE ────────────────────────────────────────
 * The category picker used to share this row and competed with the buttons for
 * the same width. It is a different question ("which trade is this?") from the
 * two tools, so when it is shown it wraps onto its own full-width line and the
 * buttons keep their symmetry. The step-by-step form asks the category on the
 * tiles above the field and switches it off here entirely.
 */
export default function PublishDescriptionTools({
  recording, transcribing, onToggleRecording,
  // The step-by-step form asks the category on its own tiles above the field, so
  // it switches the inline picker off rather than asking the same thing twice.
  showCategory = true,
  category, onCategoryChange, allowHistorical, onRootChange, resolveRoot,
}) {
  const { t } = useLanguage();
  const label = transcribing ? t('processing') : recording ? t('stop_recording') : t('record_description');

  return (
    <>
      <button
        type="button"
        onClick={onToggleRecording}
        disabled={transcribing}
        aria-label={label}
        title={label}
        style={{
          flex: '1 1 0', minWidth: 0,
          display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 7,
          height: 46, padding: '0 10px', borderRadius: 12,
          border: `1px solid ${recording ? 'var(--color-danger-border)' : 'var(--border-2)'}`,
          background: recording ? 'var(--color-danger-bg)' : 'var(--brand-primary-light)',
          color: recording ? 'var(--color-danger)' : 'var(--brand-primary)',
          fontFamily: 'inherit', fontSize: 14, fontWeight: 800,
          cursor: transcribing ? 'default' : 'pointer',
          WebkitTapHighlightColor: 'transparent',
        }}
      >
        {transcribing
          ? <Loader2 size={18} className="animate-spin" />
          : recording ? <MicOff size={18} strokeWidth={2.2} /> : <Mic size={18} strokeWidth={2.2} />}
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
      </button>

      {showCategory && (
        <div style={{ flex: '1 0 100%', minWidth: 0 }}>
          <CategoryServiceSelector
            compact
            value={category}
            allowHistorical={allowHistorical}
            onRootChange={onRootChange}
            resolveRoot={resolveRoot}
            onChange={onCategoryChange}
          />
        </div>
      )}
    </>
  );
}