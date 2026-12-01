import { useState } from 'react';
import { getCurrentPosition } from '@/lib/nativeGeolocation';
import { Button } from '@/components/ui/button';
import { Navigation, MapPin, CheckCircle2, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import useTaskStatusFlow from '@/hooks/useTaskStatusFlow';
import { nextCta } from '@/lib/taskStatusFlow';
import { dispatchTaskTransition } from '@/lib/taskTransition';

const CTA_ICONS = { navigation: Navigation, map_pin: MapPin, check: CheckCircle2 };

/**
 * WorkerStatusUpdater — the worker's single "advance the job" button.
 *
 * The button label, confirm copy and success toast all come from the task's
 * CATEGORY-AWARE status flow (GlobalCategory.status_flow), so a plumber and a DJ
 * each read their own language while advancing the SAME canonical backend state
 * (on_the_way → arrived → done).
 */
export default function WorkerStatusUpdater({ task, isWorker, onUpdate }) {
  const flow = useTaskStatusFlow(task?.category);
  const [loading, setLoading] = useState(false);

  if (!isWorker || !task.worker_id) return null;

  const cta = nextCta(flow, task.worker_status);
  if (!cta) return null;

  const Icon = CTA_ICONS[flow.steps.find((s) => s.key === cta.key)?.icon] || Navigation;

  // ── A POSITION THAT NEVER ARRIVES MUST NOT FREEZE THE BUTTON ──────────────
  // The location call has no ceiling of its own. On a device where the
  // permission prompt was dismissed, or the fix simply never came back, NEITHER
  // callback fired — so `loading` stayed true for ever, the button stayed
  // disabled, and the stage never advanced. That is the "the buttons didn't
  // respond and nothing updated" a worker reports, and it depends on the phone,
  // which is why it looked like different devices behaved differently.
  //
  // The stage is what the worker is pressing for; the coordinates are a bonus.
  // After a short wait the update goes ahead without them.
  const readPosition = () => new Promise((resolve) => {
    let done = false;
    const finish = (value) => { if (!done) { done = true; resolve(value); } };
    setTimeout(() => finish(null), 4000);
    try {
      getCurrentPosition(
        (pos) => finish(pos || null),
        () => finish(null),
      );
    } catch {
      finish(null);
    }
  });

  // The position, or null — never a promise that can stay open for ever.
  const getPosition = () => new Promise((resolve) => {
    let settled = false;
    const done = (value) => { if (!settled) { settled = true; resolve(value); } };
    const timer = setTimeout(() => done(null), 4000);
    try {
      getCurrentPosition(
        (pos) => { clearTimeout(timer); done(pos); },
        () => { clearTimeout(timer); done(null); },
      );
    } catch {
      clearTimeout(timer);
      done(null);
    }
  });

  const updateStatus = async (status) => {
    setLoading(true);
    try {
      const update = { worker_status: status };

      // Capture location when going on the way — never as a condition for it.
      if (status === 'on_the_way' && navigator.geolocation) {
        const pos = await getPosition();
        if (pos?.coords) {
          update.worker_lat = pos.coords.latitude;
          update.worker_lng = pos.coords.longitude;
        }
      }

      await onUpdate(update);
      // Fast lane: hand the stage to the server now instead of waiting for the
      // workflow engine, which is measured at 30–84 s under a burst.
      await dispatchTaskTransition(task.id, task.worker_status, { notifyStage: true });
      toast.success(cta.toast);
    } catch (err) {
      toast.error('שגיאה בעדכון הסטטוס');
    } finally {
      // Whatever happened, the button comes back — a stuck spinner is what made
      // the whole status row look dead.
      setLoading(false);
    }
  };

  const isLast = cta.key === 'done';

  return (
    <Button
      onClick={() => updateStatus(cta.key)}
      disabled={loading}
      className={`w-full rounded-xl text-white font-bold h-12 ${isLast ? 'bg-emerald-500 hover:bg-emerald-600' : cta.key === 'on_the_way' ? 'bg-blue-600 hover:bg-blue-700' : 'bg-green-600 hover:bg-green-700'}`}
    >
      {loading ? <Loader2 className="w-4 h-4 animate-spin ml-2" /> : <Icon className="w-4 h-4 ml-2" />}
      {cta.emoji} {cta.label}
    </Button>
  );
}