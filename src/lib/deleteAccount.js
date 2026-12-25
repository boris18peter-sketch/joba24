import { base44 } from '@/api/base44Client';

// ── THE DELETE THE PRIVACY PAGE PROMISES ────────────────────────────────────
// This used to call `base44.auth.deleteAccount()`, which the SDK does not have.
// The call always threw, the caller's catch set a flag on the profile, and
// nothing was deleted — the account stayed in App Users with every detail
// intact while the screen said it was gone. The deletion now happens on the
// server (deleteMyAccount), which removes the records and the account itself.
//
// Resolves only when the deletion really happened; any failure throws, so the
// screen can say "not deleted" instead of claiming success.
export async function deleteMyAccount() {
  const response = await base44.functions.invoke('deleteMyAccount', { confirm: true });
  const data = response?.data || {};
  if (!data?.ok) throw new Error(data?.error || 'delete_failed');

  // Any half-finished native login must not survive the account it belonged to.
  try {
    localStorage.removeItem('joba24_auth_sid');
    localStorage.removeItem('joba24_auth_key');
    localStorage.removeItem('joba24_auth_started');
    localStorage.removeItem('joba24_ref_code');
  } catch {}

  return data;
}