import { Loader2, Mic, MicOff } from 'lucide-react';
import CategoryServiceSelector from '@/components/CategoryServiceSelector';
import { useLanguage } from '@/lib/LanguageContext';

/**
 * PublishDescriptionTools — the two controls that belong to the WORDS:
 * dictation, and which category this task is.
 *
 * Both used to sit somewhere else: dictation as a text link beside the heading
 * (above the box it writes into), and the category as a full-width row of its
 * own under the box with two lines of explanation beneath it. Neither needed a
 * line of its own, so both are here — on the same row as the attach button,
 * where a publisher already is while describing the job.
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
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          width: 36, height: 36, borderRadius: 10, flexShrink: 0,
          border: 'none', cursor: 'pointer',
          background: recording ? 'var(--color-danger-bg)' : 'var(--surface-3)',
          color: recording ? 'var(--color-danger)' : 'var(--brand-primary)',
          minHeight: 'unset', minWidth: 'unset',
          WebkitTapHighlightColor: 'transparent',
        }}
      >
        {transcribing
          ? <Loader2 size={16} className="animate-spin" />
          : recording ? <MicOff size={16} strokeWidth={2.2} /> : <Mic size={16} strokeWidth={2.2} />}
      </button>

      {showCategory && (
        <CategoryServiceSelector
          compact
          value={category}
          allowHistorical={allowHistorical}
          onRootChange={onRootChange}
          resolveRoot={resolveRoot}
          onChange={onCategoryChange}
        />
      )}
    </>
  );
}