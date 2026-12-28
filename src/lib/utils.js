import { clsx } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs) {
  return twMerge(clsx(inputs))
} 


export const isIframe = window.self !== window.top;

/**
 * PUBLIC_BASE_URL — the canonical public domain for Joba24 (used for referral /
 * share links so they read "joba24.com" instead of the internal base44app host).
 * Falls back to window.location.origin when the custom domain isn't reachable
 * (e.g. local dev / preview), so links never break.
 */
export const PUBLIC_BASE_URL = 'https://joba24.com';

export function getPublicBaseUrl() {
  // In dev/preview (base44app origin), keep links working by using the current origin.
  const origin = (typeof window !== 'undefined' && window.location?.origin) || '';
  if (origin && /base44/i.test(origin)) return origin;
  return PUBLIC_BASE_URL;
}

/**
 * Detects the user's mobile platform from the UA.
 */
export function detectMobilePlatform() {
  if (typeof navigator === 'undefined') return 'other';
  const ua = navigator.userAgent || '';
  if (/iPad|iPhone|iPod/i.test(ua)) return 'ios';
  if (/android/i.test(ua)) return 'android';
  return 'other';
}

/**
 * isStandaloneApp — true when running as an installed PWA / wrapped app
 * (display-mode: standalone or iOS Safari navigator.standalone).
 * Used to hide "download the app" CTAs that are pointless inside the app itself.
 */
export const isStandaloneApp =
  (typeof window !== 'undefined' && window.matchMedia)
    ? (window.matchMedia('(display-mode: standalone)').matches ||
       window.navigator?.standalone === true)
    : false;

/**
 * isUserVerified — Single source of truth for whether a user is verified (KYC).
 *
 * IMPORTANT: `is_verified` is a PLATFORM-LEVEL field (email verification), NOT
 * app-level KYC verification. Base44 automatically sets `is_verified = true`
 * when a user verifies their email (via OTP or OAuth provider like Google/Apple).
 * It must NOT be used to determine KYC verification — only `kyc_status === 'approved'`
 * means the user passed identity verification.
 */
export function isUserVerified(user) {
  if (!user) return false;
  // `kyc_status` is only returned about yourself; another member's profile
  // carries `is_kyc_verified`, the boolean form of that same verdict without the
  // review state (see getPublicUserProfile). `is_verified` is the platform's
  // email flag and stays as the last fallback for older records that predate it.
  return user.kyc_status === 'approved' || user.is_kyc_verified === true || user.is_verified === true;
}

/**
 * hasSocialVerified — true when the user has at least one verified social network.
 * Used to decide whether to show the GoldBadge instead of the green VerifiedBadge.
 */
export function hasSocialVerified(user) {
  if (!user) return false;
  return !!(user.instagram_verified || user.facebook_verified || user.tiktok_verified);
}

/**
 * copyToClipboard — robust across native WebViews where the async Clipboard API
 * (navigator.clipboard) is unavailable or blocked. Falls back to a hidden
 * textarea + document.execCommand('copy'), which works in iOS/Android WebViews.
 * Returns true on success.
 */
export async function copyToClipboard(text) {
  if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
    try { await navigator.clipboard.writeText(text); return true; } catch {}
  }
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.contentEditable = 'true';
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.left = '0';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    const range = document.createRange();
    range.selectNodeContents(ta);
    const sel = window.getSelection();
    sel.removeAllRanges();
    sel.addRange(range);
    ta.setSelectionRange(0, ta.value.length);
    const ok = document.execCommand('copy');
    sel.removeAllRanges();
    document.body.removeChild(ta);
    return ok;
  } catch {
    return false;
  }
}

/**
 * downloadHtmlInvoice — saves an HTML invoice. In native iOS WKWebView the
 * <a download> attribute is ignored, so we prefer the Web Share API with a
 * File (native share sheet → "Save to Files" / AirDrop), falling back to a
 * blob download link (desktop / Android WebView).
 */
export async function downloadHtmlInvoice(filename, html) {
  const fullHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"/></head><body>${html}</body></html>`;
  // 1) Web Share API with a File — works in iOS Safari/WKWebView (native share sheet → Save to Files)
  if (typeof navigator !== 'undefined' && navigator.canShare) {
    try {
      const file = new File([fullHtml], filename, { type: 'text/html' });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file] });
        return true;
      }
    } catch (e) {
      if (e?.name === 'AbortError') return true;
    }
  }
  // 2) Blob download link — works in desktop browsers & Android Chrome
  try {
    const url = URL.createObjectURL(new Blob([fullHtml], { type: 'text/html' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return true;
  } catch {}
  // 3) Last resort — open the invoice HTML in a new tab so the browser can save it
  try {
    const url = URL.createObjectURL(new Blob([fullHtml], { type: 'text/html' }));
    window.open(url, '_blank');
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return true;
  } catch {}
  return false;
}