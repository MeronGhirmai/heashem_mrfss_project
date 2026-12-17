import { createHmac, randomBytes, timingSafeEqual, createHash } from 'node:crypto';

export const money = (n) => 'UGX ' + Number(n).toLocaleString('en-UG');
export const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const lines = (s) => String(s || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
export const token = () => randomBytes(18).toString('base64url');
export const slugify = (s) => String(s).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

// "## heading", "- bullet", blank line = new paragraph
export function richText(s) {
  return String(s || '').replace(/\r/g, '').split(/\n(?=## )|(?<=^## .*)\n|\n{2,}/m).map((b) => b.trim()).filter(Boolean).map((b) => {
    if (b.startsWith('## ')) return `<h2>${escapeHtml(b.slice(3))}</h2>`;
    const ls = lines(b);
    if (ls.every((l) => l.startsWith('- '))) return `<ul>${ls.map((l) => `<li>${escapeHtml(l.slice(2))}</li>`).join('')}</ul>`;
    return `<p>${ls.map(escapeHtml).join('<br>')}</p>`;
  }).join('\n');
}

export function cookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) { try { out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* ignore bad cookie */ } }
  }
  return out;
}

const sha = (s) => createHash('sha256').update(String(s)).digest();
export const safeEqual = (a, b) => timingSafeEqual(sha(a), sha(b));

export function sessions(secret, hours = 12) {
  const sign = (v) => createHmac('sha256', secret).update(v).digest('base64url');
  return {
    create() { const v = String(Date.now() + hours * 3600e3); return `${v}.${sign(v)}`; },
    valid(c) { const [v, s] = String(c || '').split('.'); return !!v && !!s && safeEqual(s, sign(v)) && Number(v) > Date.now(); },
  };
}

export function rateLimit(max, minutes) {
  const hits = new Map();
  return (key) => {
    const now = Date.now();
    if (hits.size > 5000) for (const [k, v] of hits) if (v.until < now) hits.delete(k);
    const h = hits.get(key);
    if (!h || h.until < now) { hits.set(key, { n: 1, until: now + minutes * 60e3 }); return true; }
    return ++h.n <= max;
  };
}
