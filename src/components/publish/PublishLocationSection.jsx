import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import SectionCard from '@/components/publish/SectionCard';
import AddressAutocomplete from '@/components/AddressAutocomplete';

/**
 * PublishLocationSection — "where does this happen?", and for a task that moves
 * something, "where is it going?".
 *
 * ── A TRANSPORT TASK HAS TWO PLACES ─────────────────────────────────────────
 * A moving, delivery or ride task names an origin and a destination. The
 * destination is one of the SERVICE's own questions, so it lived in the service
 * section — and the moment that section was switched off in the dashboard it
 * vanished, leaving a moving task that could say where the items were and never
 * where they had to go. The worker could not price the trip and the AI could not
 * estimate it.
 *
 * The destination is asked HERE, directly under the address it belongs to, with
 * both fields named. It is only shown while the service section is off, so a
 * form that already asks it there never asks it twice.
 *
 * The origin is the task's own address (`location_name`) — the same field, the
 * same autocomplete, the same validation the app has always had.
 */
export default function PublishLocationSection({
  form, set, t, isSliderForm, errors, setErrors, fieldOn,
  locationRef, addressConfirmed, setAddressConfirmed,
  destinationFields = [], destinationValues = {}, onDestinationChange,
}) {
  const showDestination = destinationFields.length > 0 && !fieldOn('category_form');

  return (
    <SectionCard>
      {!isSliderForm && <Label className="j-pubhead" style={{ display: 'block', marginBottom: 8 }}>{t('ct_location_req')}</Label>}

      {/* A task with a destination has TWO places, so the first one is named
          instead of being left to the step's title. */}
      {showDestination && (
        <p style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-2)', marginBottom: 6 }}>
          מאיפה יוצאים?
        </p>
      )}

      <div ref={locationRef}>
        <AddressAutocomplete
          value={form.location_name}
          initialConfirmed={!!form.location_name}
          error={!!errors.location_name}
          onBlur={() => {
            if (form.location_name && !addressConfirmed) {
              setErrors(p => ({ ...p, location_name: true }));
            }
          }}
          // An address filled in for the publisher (a restored draft, the link
          // they arrived on, the phone's own location) is confirmed the moment
          // it lands, so the step can move on without them having to retype it.
          onExternalConfirm={() => setAddressConfirmed(true)}
          onSelect={({ location_name, city, lat, lng }) => {
            if (location_name) {
              set('location_name', location_name);
              set('city', city || '');
              set('lat', lat);
              set('lng', lng);
              setAddressConfirmed(true);
              setErrors(p => ({ ...p, location_name: false }));
            } else {
              setAddressConfirmed(false);
            }
          }}
        />
      </div>

      {/* ── WHERE IT IS GOING ─────────────────────────────────────────────── */}
      {showDestination && destinationFields.map(f => (
        <div key={f.key} style={{ marginTop: 14 }}>
          <p style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-2)', marginBottom: 6 }}>
            {String(f.label || '').replace('*', '').trim()}
          </p>
          <AddressAutocomplete
            value={destinationValues[f.key] || ''}
            initialConfirmed={!!destinationValues[f.key]}
            onSelect={({ location_name }) => {
              if (location_name) onDestinationChange?.(f.key, location_name);
            }}
          />
        </div>
      ))}

      {/* No second red line here: AddressAutocomplete already prints the full,
          specific message under the field ("חובה לבחור כתובת מדויקת מתוך
          הרשימה…"). Two red lines saying the same thing made the field look
          broken twice over. */}
      {fieldOn('address_details') && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 10 }}>
          <div>
            <p style={{ fontSize: 11, color: 'var(--text-2)', fontWeight: 600, marginBottom: 4 }}>{t('ct_building')}</p>
            <Input placeholder={t('ct_building_ph')}
              value={form.address_building || ''}
              onChange={e => set('address_building', e.target.value)}
              style={{ background: 'var(--input-bg)', border: '1.5px solid var(--border-1)', borderRadius: 12, height: 42 }}
            />
          </div>
          <div>
            <p style={{ fontSize: 11, color: 'var(--text-2)', fontWeight: 600, marginBottom: 4 }}>{t('ct_floor')}</p>
            <Input placeholder={t('ct_floor_ph')}
              value={form.address_floor || ''}
              onChange={e => set('address_floor', e.target.value)}
              style={{ background: 'var(--input-bg)', border: '1.5px solid var(--border-1)', borderRadius: 12, height: 42 }}
            />
          </div>
          <div>
            <p style={{ fontSize: 11, color: 'var(--text-2)', fontWeight: 600, marginBottom: 4 }}>{t('ct_apartment')}</p>
            <Input placeholder={t('ct_apartment_ph')}
              value={form.address_apartment || ''}
              onChange={e => set('address_apartment', e.target.value)}
              style={{ background: 'var(--input-bg)', border: '1.5px solid var(--border-1)', borderRadius: 12, height: 42 }}
            />
          </div>
          <div>
            <p style={{ fontSize: 11, color: 'var(--text-2)', fontWeight: 600, marginBottom: 4 }}>{t('ct_nav_notes')}</p>
            <Input placeholder={t('ct_nav_notes_ph')}
              value={form.address_notes || ''}
              onChange={e => set('address_notes', e.target.value)}
              style={{ background: 'var(--input-bg)', border: '1.5px solid var(--border-1)', borderRadius: 12, height: 42 }}
            />
          </div>
        </div>
      )}
    </SectionCard>
  );
}