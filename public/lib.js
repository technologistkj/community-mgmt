// Plain helpers: no Firebase, no page. All dates and times are India time, whatever the phone says.
export const FLATS = [1, 2, 3, 4].flatMap(f => [1, 2, 3, 4, 5, 6].map(n => `${f}0${n}`));
export const COMMON_AREA = 'Common area';
const IST = 330 * 60000, pad = n => String(n).padStart(2, '0');
const ist = ms => new Date(ms + IST);
export const dayOf = (ms = Date.now()) => ist(ms).toISOString().slice(0, 10);
export const minuteOf = (ms = Date.now()) => ist(ms).getUTCHours() * 60 + ist(ms).getUTCMinutes();
export const addDays = (day, n) => new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10);
const fmt = (ms, o) => new Date(ms).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', ...o });
export const dayLabel = (day, today = dayOf()) => day === today ? 'Today' : day === addDays(today, 1) ? 'Tomorrow'
  : fmt(Date.parse(day), { weekday: 'short', day: 'numeric', month: 'short' });
export const stamp = ms => `${dayOf(ms) === dayOf() ? 'Today' : fmt(ms, { day: 'numeric', month: 'short', year: dayOf(ms).slice(0, 4) === dayOf().slice(0, 4) ? undefined : 'numeric' })}, ${clock(minuteOf(ms))}`;
export const clock = m => `${((m / 60 | 0) + 11) % 12 + 1}:${pad(m % 60)} ${m % 1440 < 720 ? 'am' : 'pm'}`;
export const hhmm = m => `${pad(m / 60 | 0)}:${pad(m % 60)}`;
export const toMin = s => { const [h, m] = s.split(':').map(Number); return h * 60 + m; };

/** The day's slots for a facility, with who has them. */
export function slots(f, day, bookings, flat, now = Date.now()) {
  const out = [], today = dayOf(now), mine = bookings.filter(b => b.flat === flat);
  for (let s = f.open; s + f.slot <= f.close; s += f.slot) {
    const here = bookings.filter(b => b.start === s), own = here.find(b => b.flat === flat);
    const past = day < today || (day === today && s + f.slot <= minuteOf(now));
    const seat = Array.from({ length: f.capacity }, (_, i) => i).find(i => !here.some(b => b.seat === i));
    const n = Array.from({ length: f.perFlat }, (_, i) => i).find(i => !mine.some(b => b.n === i));
    out.push({ start: s, end: s + f.slot, here, own, past, seat, n,
      state: own ? 'own' : past ? 'past' : seat === undefined ? 'full' : n === undefined ? 'limit' : 'free' });
  }
  return out;
}
/** The id inside any usual YouTube address, or ''. */
export function youtubeId(url) {
  const m = String(url).trim().match(/^https?:\/\/(?:www\.|m\.)?(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/))([\w-]{11})(?![\w-])/);
  return m ? m[1] : '';
}
/** CSV that a spreadsheet will not run as a formula. */
export const csv = rows => '\uFEFF' + rows.map(r => r.map(v => {
  let s = String(v ?? ''); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`; }).join(',')).join('\r\n');
export const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30);

/** A code nobody can guess, from letters and digits that do not look alike. */
export const newCode = () => 'SPRINGWOODS-' + [...crypto.getRandomValues(new Uint8Array(6))].map(b => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]).join('');

/** h('div.card', {onclick}, ...children) — text is always text, never markup. */
export function h(tag, props, ...kids) {
  if (props instanceof Node || typeof props === 'string' || Array.isArray(props)) { kids.unshift(props); props = null; }
  const [name, ...cls] = tag.split('.'), el = document.createElement(name || 'div');
  if (cls.length) el.className = cls.join(' ');
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k in el && k !== 'list') el[k] = v; else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...kids.flat(3).filter(x => x != null && x !== false));
  return el;
}
/** Text with its web links made clickable. */
export const linked = text => String(text).split(/(https?:\/\/[^\s<>"]+[^\s<>".,;:!?)])/).map((t, i) =>
  i % 2 ? h('a', { href: t, target: '_blank', rel: 'noopener' }, t) : t);
