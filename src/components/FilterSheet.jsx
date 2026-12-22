import { useState } from 'react';
import { createPortal } from 'react-dom';
import { X, MapPin, Sparkles, DollarSign, Zap, ArrowUpDown, CreditCard, FileText } from 'lucide-react';
import { useLanguage } from '@/lib/LanguageContext';
import { getCityLabel } from '@/lib/cityLabels';
import { isTaskFormFieldOn } from '@/lib/taskFormFields';

const cities = ['תל אביב', 'ירושלים', 'חיפה', 'באר שבע', 'ראשון לציון', 'פתח תקווה', 'נתניה', 'הרצליה', 'חולון', 'בת ים'];

// Chip — grid-aware, full width of its cell
function Chip({ label, active, onClick }) {
  return (
    <button
      onClick={onClick}
      style={{
        width: '100%',
        padding: '9px 4px',
        borderRadius: 10,
        fontSize: 13,
        fontWeight: active ? 700 : 500,
        cursor: 'pointer',
        transition: 'all 0.15s',
        border: 'none',
        background: active ? '#2563EB' : '#F1F5F9',
        color: active ? 'white' : 'var(--text-2)',
        boxShadow: active ? '0 2px 8px rgba(37,99,235,0.25)' : 'none',
        textAlign: 'center',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      }}
    >
      {label}
    </button>
  );
}

function SectionLabel({ icon: Icon, children }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 7, marginBottom: 10 }}>
      {Icon && <Icon size={14} color="var(--text-3)" strokeWidth={1.8} />}
      <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--text-1)', letterSpacing: -0.1 }}>{children}</span>
    </div>
  );
}

export default function FilterSheet({ open, onClose, filters, onApply, hasForYou = false, settings }) {
  const { t, isRTL, lang } = useLanguage();

  // ── THE FILTER OFFERS ONLY WHAT THE TASK FORM ACTUALLY ASKS ────────────────
  // The admin can switch a field off in the dashboard (Dashboard → Task Form),
  // and until now the filter kept offering it: a "payment method" filter over
  // tasks that never ask for a payment method could only ever return nothing,
  // or silently return everything. Each filter now follows the field it filters
  // on, read from the SAME switch the form reads, so the two can never disagree.
  const showPayment  = isTaskFormFieldOn(settings, 'payment_method');
  const showInvoice  = isTaskFormFieldOn(settings, 'requirements');
  const showUrgency  = isTaskFormFieldOn(settings, 'urgency');

  const URGENCY_FILTER_TAGS = [
    { value: 'immediate', label: t('urgency_immediate') },
    { value: 'few_hours', label: t('urgency_few_hours') },
    { value: 'evening',   label: t('urgency_evening') },
    { value: 'flexible',  label: t('urgency_flexible') },
  ];

  const PRICE_OPTIONS = [
    { label: t('price_all'),     min: '', max: '' },
    { label: t('price_upto_100'), min: '', max: '100' },
    { label: t('price_100_300'), min: '100', max: '300' },
    { label: t('price_300_600'), min: '300', max: '600' },
    { label: t('price_600_plus'),   min: '600', max: '' },
  ];

  const PAYMENT_METHODS = [
    { value: 'Cash',   label: t('cash') },
    { value: 'Bit',    label: t('bit') },
    { value: 'PayBox', label: t('paybox') },
  ];

  const SORT_OPTIONS = [
    { val: '',           label: t('sort_relevant') },
    { val: 'newest',     label: t('sort_newest') },
    { val: 'oldest',     label: t('sort_oldest', 'הוותיקות ביותר') },
    { val: 'price_desc', label: t('sort_price_high') },
    { val: 'price_asc',  label: t('sort_price_low') },
  ];

  const [local, setLocal] = useState({
    minPrice: '', maxPrice: '', city: '',
    approvalMode: '', sortBy: '', urgency_tag: '',
    payment_method: '', forYou: false, requires_invoice: false,
    ...filters,
  });

  const activePriceOption = PRICE_OPTIONS.find(o => o.min === (local.minPrice || '') && o.max === (local.maxPrice || '')) || null;

  const handleApply = () => { onApply(local); onClose(); };
  const handleReset = () => {
    const reset = { minPrice: '', maxPrice: '', city: '', approvalMode: '', sortBy: '', categories: [], urgency_tag: '', payment_method: '', forYou: false, requires_invoice: false };
    setLocal(reset); onApply(reset); onClose();
  };

  if (!open) return null;

  return createPortal(
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 999999,
        background: 'rgba(5,15,40,0.65)',
        display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
        backdropFilter: 'blur(6px)',
        touchAction: 'none',
      }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div
        dir={isRTL ? 'rtl' : 'ltr'}
        style={{
          background: 'var(--sheet-bg)',
          borderRadius: '28px 28px 0 0',
          width: '100%',
          maxWidth: 480,
          maxHeight: '90dvh',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 -16px 60px rgba(0,0,0,0.22)',
        }}
        onClick={e => e.stopPropagation()}
      >
        {/* Handle + Header */}
        <div style={{ padding: '14px 20px 12px', borderBottom: '1px solid var(--surface-3)', flexShrink: 0 }}>
          <div style={{ width: 40, height: 4, borderRadius: 99, background: 'var(--border-1)', margin: '0 auto 14px' }} />
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <div style={{ fontSize: 17, fontWeight: 800, color: '#0f172a' }}>{t('filter_title')}</div>
            <button onClick={onClose} style={{ width: 32, height: 32, borderRadius: 10, background: 'var(--surface-3)', border: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
              <X size={15} color="var(--text-2)" />
            </button>
          </div>
        </div>

        {/* Scrollable content */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: 22, overscrollBehavior: 'contain' }}>

          {/* For You */}
          {hasForYou && (
            <div
              style={{
                background: local.forYou ? '#fffbeb' : '#fafafa',
                border: `1.5px solid ${local.forYou ? '#f59e0b' : 'var(--border-1)'}`,
                borderRadius: 14, padding: '13px 16px',
                display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                cursor: 'pointer',
              }}
              onClick={() => setLocal(p => ({ ...p, forYou: !p.forYou }))}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <div style={{ width: 34, height: 34, borderRadius: 10, background: local.forYou ? 'linear-gradient(135deg,#f59e0b,#d97706)' : 'var(--surface-3)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Sparkles size={16} color={local.forYou ? 'white' : 'var(--text-3)'} strokeWidth={1.8} />
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: 13.5, color: local.forYou ? '#92400e' : 'var(--text-1)' }}>{t('filter_for_you_title')}</div>
                  <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 1 }}>{t('filter_for_you_sub')}</div>
                </div>
              </div>
              <div style={{
                width: 22, height: 22, borderRadius: '50%',
                background: local.forYou ? '#f59e0b' : 'var(--border-1)',
                border: 'none',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                transition: 'all 0.15s',
              }}>
                {local.forYou && <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'white' }} />}
              </div>
            </div>
          )}

          {/* Price — 3-col grid (skip "הכל" as separate row) */}
          <div>
            <SectionLabel icon={DollarSign}>{t('filter_price_range')}</SectionLabel>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 7 }}>
              {PRICE_OPTIONS.map(opt => (
                <Chip key={opt.label} label={opt.label}
                  active={activePriceOption?.label === opt.label}
                  onClick={() => setLocal(p => activePriceOption?.label === opt.label
                    ? { ...p, minPrice: '', maxPrice: '' }
                    : { ...p, minPrice: opt.min, maxPrice: opt.max }
                  )}
                />
              ))}
            </div>
          </div>

          {/* Urgency — 2-col grid. Only when the task form asks for urgency. */}
          {showUrgency && <div>
            <SectionLabel icon={Zap}>{t('filter_urgency')}</SectionLabel>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 7 }}>
              {URGENCY_FILTER_TAGS.map(tag => (
                <Chip key={tag.value} label={tag.label}
                  active={local.urgency_tag === tag.value}
                  onClick={() => setLocal(p => ({ ...p, urgency_tag: p.urgency_tag === tag.value ? '' : tag.value }))}
                />
              ))}
            </div>
          </div>}

          {/* Requires invoice toggle — the invoice is one of the requirements,
              so it is offered only while that part of the form is on. */}
          {showInvoice && <div
            style={{
              background: local.requires_invoice ? '#faf5ff' : '#fafafa',
              border: `1.5px solid ${local.requires_invoice ? '#a855f7' : 'var(--border-1)'}`,
              borderRadius: 14, padding: '13px 16px',
              display: 'flex', alignItems: 'center', justifyContent: 'space-between',
              cursor: 'pointer',
            }}
            onClick={() => setLocal(p => ({ ...p, requires_invoice: !p.requires_invoice }))}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div style={{ width: 34, height: 34, borderRadius: 10, background: local.requires_invoice ? 'linear-gradient(135deg,#7c3aed,#6d28d9)' : 'var(--surface-3)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                <FileText size={16} color={local.requires_invoice ? 'white' : 'var(--text-3)'} strokeWidth={1.8} />
              </div>
              <div>
                <div style={{ fontWeight: 700, fontSize: 13.5, color: local.requires_invoice ? '#6d28d9' : 'var(--text-1)' }}>{t('filter_invoice_title')}</div>
                <div style={{ fontSize: 11, color: 'var(--text-3)', marginTop: 1 }}>{t('filter_invoice_sub')}</div>
              </div>
            </div>
            <div style={{
              width: 22, height: 22, borderRadius: '50%',
              background: local.requires_invoice ? '#7c3aed' : 'var(--border-1)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              transition: 'all 0.15s',
            }}>
              {local.requires_invoice && <div style={{ width: 8, height: 8, borderRadius: '50%', background: 'white' }} />}
            </div>
          </div>}

          {/* Payment method — 3-col grid. Only when the form asks how the
              publisher will pay. */}
          {showPayment && <div>
            <SectionLabel icon={CreditCard}>{t('filter_payment')}</SectionLabel>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 7 }}>
              {PAYMENT_METHODS.map(pm => (
                <Chip key={pm.value} label={pm.label}
                  active={local.payment_method === pm.value}
                  onClick={() => setLocal(p => ({ ...p, payment_method: p.payment_method === pm.value ? '' : pm.value }))}
                />
              ))}
            </div>
          </div>}

          {/* Sort — 3-col + 1 row */}
          <div>
            <SectionLabel icon={ArrowUpDown}>{t('filter_sort_label')}</SectionLabel>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 7 }}>
              {SORT_OPTIONS.map(opt => (
                <Chip key={opt.val} label={opt.label}
                  active={local.sortBy === opt.val}
                  onClick={() => setLocal(p => ({ ...p, sortBy: p.sortBy === opt.val ? '' : opt.val }))}
                />
              ))}
            </div>
          </div>

          {/* City */}
          <div>
            <SectionLabel icon={MapPin}>{t('filter_location_label')}</SectionLabel>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 7, marginBottom: 10 }}>
              {cities.map(c => (
                <Chip key={c} label={getCityLabel(c, lang)}
                  active={local.city === c}
                  onClick={() => setLocal(p => ({ ...p, city: p.city === c ? '' : c }))}
                />
              ))}
            </div>
            <input
              placeholder={t('filter_other_city')}
              value={!cities.includes(local.city) ? local.city : ''}
              onChange={e => setLocal(p => ({ ...p, city: e.target.value }))}
              style={{ width: '100%', padding: '10px 14px', borderRadius: 12, border: '1.5px solid var(--border-1)', background: 'var(--input-bg)', fontSize: 16, outline: 'none', boxSizing: 'border-box', color: 'var(--text-1)' }}
            />
          </div>

        </div>

        {/* Sticky Footer */}
        <div style={{
          padding: '12px 20px',
          paddingBottom: 'max(16px, env(safe-area-inset-bottom))',
          display: 'flex', alignItems: 'center', gap: 12,
          flexShrink: 0,
          background: 'rgba(255,255,255,0.95)',
          backdropFilter: 'blur(10px)',
          borderTop: '1px solid var(--surface-3)',
        }}>
          {/* Reset — text button */}
          <button onClick={handleReset}
            style={{ flexShrink: 0, height: 48, padding: '0 16px', borderRadius: 12, background: 'none', border: 'none', color: 'var(--text-2)', fontWeight: 600, fontSize: 14, cursor: 'pointer', whiteSpace: 'nowrap' }}
          >
            {t('filter_reset')}
          </button>
          {/* Apply — full remaining width */}
          <button onClick={handleApply}
            style={{ flex: 1, height: 48, borderRadius: 12, background: '#2563EB', color: 'white', fontWeight: 700, fontSize: 15, border: 'none', cursor: 'pointer', boxShadow: '0 4px 14px rgba(37,99,235,0.3)' }}
          >
            {t('filter_apply')}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}