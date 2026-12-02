/**
 * Escaping and sanitising for the one place the app renders HTML it built
 * itself: the task invoice.
 *
 * The invoice is stored on a Task that both the worker and the publisher can
 * update, and it is rendered with dangerouslySetInnerHTML. Every value that
 * reaches it is therefore untrusted text: escape it when the invoice is built,
 * and sanitise whatever is already stored before it is shown.
 */

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ESCAPES[ch]);
}

const DANGEROUS_TAGS =
  'script,style,iframe,frame,frameset,object,embed,link,meta,base,form,input,button,textarea,select,svg,math';
const URL_ATTRS = ['href', 'src', 'xlink:href', 'action', 'formaction'];

/**
 * Keep the invoice's own markup (tables, rows, inline styles) and drop anything
 * that can execute: script/style/embed elements, every on* handler, and any
 * javascript:/data: URL. Used on render, so invoices stored before this fix are
 * safe too.
 */
export function sanitizeHtml(html) {
  if (typeof window === 'undefined' || !html) return '';
  const doc = new DOMParser().parseFromString(String(html), 'text/html');
  doc.querySelectorAll(DANGEROUS_TAGS).forEach((el) => el.remove());
  doc.querySelectorAll('*').forEach((el) => {
    for (const attr of Array.from(el.attributes)) {
      const name = attr.name.toLowerCase();
      const value = String(attr.value || '').replace(/[\s\u0000-\u001f]+/g, '').toLowerCase();
      if (name.startsWith('on') || name === 'srcdoc') {
        el.removeAttribute(attr.name);
      } else if (URL_ATTRS.includes(name) && /^(javascript|vbscript|data):/.test(value)) {
        el.removeAttribute(attr.name);
      }
    }
  });
  return doc.body.innerHTML;
}