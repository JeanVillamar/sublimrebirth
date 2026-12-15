/** Shared client logic for the license result UI (/gracias and /descargar). Vanilla, no secrets logged or persisted. */

export interface LicenseData {
  status?: string;
  license_key?: string | null;
  plan?: string;
  expires_at?: number;
  download_url?: string | null;
}

const q = <T extends HTMLElement>(sel: string) => document.querySelector<T>(`[data-lr] ${sel}`);
const show = (el: HTMLElement | null, on: boolean) => { if (el) el.hidden = !on; };

const PLAN_NAMES: Record<string, string> = { free: 'Gratis', individual: 'Individual', workshop: 'Taller', taller: 'Taller', fabrica: 'Fábrica' };
export const planName = (p?: string) => (p ? PLAN_NAMES[p] ?? p.charAt(0).toUpperCase() + p.slice(1) : '—');
export const fmtDate = (ts?: number) =>
  ts ? new Date(ts * 1000).toLocaleDateString('es-EC', { day: 'numeric', month: 'long', year: 'numeric' }) : '—';

export interface StatusOpts {
  title: string;
  text?: string;
  spinner?: boolean;
  retry?: (() => void) | null;
  support?: boolean;
}

/** Shows the status panel (hides the success panel). */
export function showStatus(o: StatusOpts) {
  show(q('[data-lr-ok]'), false);
  show(q('[data-lr-status]'), true);
  show(q('[data-lr-spinner]'), !!o.spinner);
  const title = q('[data-lr-title]'); if (title) title.textContent = o.title;
  const text = q('[data-lr-text]'); if (text) { text.textContent = o.text ?? ''; text.hidden = !o.text; }
  const retry = q<HTMLButtonElement>('[data-lr-retry]');
  if (retry) {
    retry.hidden = !o.retry;
    retry.onclick = o.retry ?? null;
  }
  show(q('[data-lr-support]'), !!o.support);
}

export function hideStatus() { show(q('[data-lr-status]'), false); }

/** Renders the success panel. Returns false if the response is unusable. */
export function showResult(d: LicenseData): boolean {
  const extended = d.status === 'extended';
  if (!extended && !d.license_key) return false;
  hideStatus();
  show(q('[data-lr-ok]'), true);
  const set = (sel: string, v: string) => { const el = q(sel); if (el) el.textContent = v; };
  set('[data-lr-plan]', planName(d.plan));
  set('[data-lr-expiry]', fmtDate(d.expires_at));
  show(q('[data-lr-keybox]'), !extended);
  show(q('[data-lr-install]'), !extended);
  show(q('[data-lr-extended]'), extended);
  if (extended) {
    set('[data-lr-badge]', 'Pago confirmado');
    set('[data-lr-ok-title]', 'Licencia renovada');
    set('[data-lr-extended]', `Tu licencia fue renovada hasta ${fmtDate(d.expires_at)}. No necesitas hacer nada.`);
  } else {
    set('[data-lr-badge]', d.plan === 'free' ? 'Licencia gratis lista' : 'Pago confirmado');
    set('[data-lr-ok-title]', 'Tu licencia está lista');
    set('[data-lr-key]', d.license_key as string);
  }
  const a = q<HTMLAnchorElement>('[data-lr-download]');
  const url = d.download_url && /^https?:\/\//.test(d.download_url) ? d.download_url : null;
  if (a) { a.hidden = !url; if (url) a.href = url; }
  show(q('[data-lr-nodownload]'), !url);
  q('[data-lr-ok]')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  // The heading is visible in both branches (new key and renewal) and carries tabindex="-1" so it can take focus.
  q('[data-lr-ok-title]')?.focus?.({ preventScroll: true });
  return true;
}

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const range = document.createRange();
    const el = q('[data-lr-key]');
    if (!el) return false;
    range.selectNodeContents(el);
    const sel = getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    try { return document.execCommand('copy'); } catch { return false; }
  }
}

const copyBtn = q<HTMLButtonElement>('[data-lr-copy]');
copyBtn?.addEventListener('click', async () => {
  const label = q('[data-lr-copy-label]');
  const ok = await copyText(q('[data-lr-key]')?.textContent ?? '');
  if (label) {
    label.textContent = ok ? 'Copiado' : 'Selecciona y copia';
    setTimeout(() => { label.textContent = 'Copiar'; }, 2000);
  }
});

/** JSON fetch without credentials, never cached, no referrer (the checkout id travels in the URL). */
export const API_TIMEOUT_MS = 15000;

/** The deadline covers connecting AND reading the body; on expiry the abort rejects so callers show their network-error state. */
export async function api(url: string, init: RequestInit = {}): Promise<{ status: number; body: LicenseData & { error?: string } }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), API_TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' });
    let body: LicenseData & { error?: string } = {};
    try { body = await res.json(); } catch (e) {
      if (ctrl.signal.aborted) throw e; /* a stalled body is a timeout, not an empty body */
    }
    return { status: res.status, body };
  } finally {
    clearTimeout(timer);
  }
}
