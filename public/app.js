import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import { getAuth, GoogleAuthProvider, onAuthStateChanged, signInWithPopup, signInWithCredential, signOut, connectAuthEmulator }
  from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { getFirestore, connectFirestoreEmulator, collection, doc, getDoc, getDocs, setDoc, addDoc, updateDoc, deleteDoc, onSnapshot,
  query, where, orderBy, limit, startAfter, writeBatch, serverTimestamp, Timestamp, Bytes }
  from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';
import { FLATS, COMMON_AREA, h, slots, dayOf, addDays, dayLabel, stamp, clock, hhmm, toMin, youtubeId, csv, slug, linked, newCode } from './lib.js';

const LOCAL = ['localhost', '127.0.0.1'].includes(location.hostname);
const MAX_VIDEO = 40 * 1024 * 1024, CHUNK = 900000;
// Firebase Hosting serves the project's own settings, so none are written in this file.
const config = LOCAL ? { projectId: 'demo-springwoods', apiKey: 'demo', authDomain: 'localhost' }
  : await (await fetch('/__/firebase/init.json')).json();
const fb = initializeApp(config), auth = getAuth(fb), db = getFirestore(fb);
if (LOCAL) {
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  window.testSignIn = email => signInWithCredential(auth, GoogleAuthProvider.credential(
    JSON.stringify({ sub: email, email, email_verified: true, name: email.split('@')[0] })));
}

const root = document.getElementById('app');
let me = null;              // { email, name, flat, role }
let facilities = [];        // live, all of them
let subs = [], drawn = 0;   // listeners of the page on screen

// append() would print a skipped piece as the word "false"
const put = (el, ...kids) => el.append(...kids.flat(3).filter(k => k != null && k !== false));
const show = (...kids) => root.replaceChildren(...kids.flat(3).filter(Boolean));
let toastTimer;
function toast(text, bad) {
  const t = document.getElementById('toast');
  t.textContent = text; t.className = bad ? 'on bad' : 'on';
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.className = ''; }, 5000);
}
const why = e => e?.code === 'permission-denied' ? 'You do not have permission to do that.'
  : e?.code === 'resource-exhausted' ? 'The portal has reached its free limit for today. Please try again tomorrow.'
  : e?.code === 'unavailable' ? 'No connection. Check the internet and try again.' : (e?.message || 'Something went wrong.');
/** Runs a button's work once, with the button disabled meanwhile. */
const act = fn => async ev => {
  ev.preventDefault();
  const el = ev.currentTarget, b = el.tagName === 'FORM' ? el.querySelector('[type=submit]') : el;
  if (b.disabled) return;
  b.disabled = true;
  try { await fn(el); } catch (e) { console.error(e); toast(why(e), true); } finally { b.disabled = false; }
};
/** Two-tap confirmation, in place. */
const confirmBtn = (label, sure, fn, cls = 'quiet') => {
  const b = h(`button.${cls}`, { type: 'button' }, label); let armed = 0;
  b.addEventListener('click', ev => {
    if (Date.now() - armed < 4000) { armed = 0; b.textContent = label; return act(fn)(ev); }
    armed = Date.now(); b.textContent = sure; setTimeout(() => { if (armed) { armed = 0; b.textContent = label; } }, 4000);
  });
  return b;
};
const live = (q, fn) => subs.push(onSnapshot(q, s => fn(s.docs.map(d => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }))),
  e => { console.error(e); toast(why(e), true); }));
const field = (label, input, hint) => h('label.field', h('span', label), input, hint && h('small', hint));
const flatSelect = (value, blank, props = {}) => h('select', { name: 'flat', ...props },
  h('option', { value: '' }, blank), FLATS.map(f => h('option', { value: f, selected: f === value }, f)));
const val = (form, n) => form.elements[n].value.trim();
const empty = text => h('p.empty', text);
const fname = id => facilities.find(f => f.id === id)?.name || id;
const isAdmin = () => me?.role === 'admin', isStaff = () => me?.role === 'admin' || me?.role === 'security';

/* ---------- signing in ---------- */
function welcome(body) {
  show(h('main.welcome',
    h('div.welcome-in',
      h('img', { src: '/img/logo.webp', alt: 'Sri Mitra Spring Woods Owners Association', width: 600, height: 622 }),
      h('div.welcome-side', h('h1', 'Residents’ portal'), body))));
}
function signInPage() {
  welcome([h('p', 'Book the gym or the ladder, see who visited your flat, and find the association’s notices and how-to videos.'),
    h('button.primary', { type: 'button', onclick: act(async () => {
      const p = new GoogleAuthProvider(); p.setCustomParameters({ prompt: 'select_account' });
      try { await signInWithPopup(auth, p); } catch (e) {
        if (['auth/popup-closed-by-user', 'auth/cancelled-popup-request'].includes(e.code)) return;
        throw e.code === 'auth/popup-blocked' ? new Error('The browser blocked the Google window. Allow pop-ups for this site and try again.') : e;
      }
    }) }, 'Sign in with Google'),
    h('p.fine', 'For residents and staff of Srimitra Springwoods. The association approves each new account.')]);
}
async function askAccess(user) {
  const email = user.email.toLowerCase(), ref = doc(db, 'requests', email);
  // The association's own account goes straight in, without a flat. The rules refuse this for everybody else.
  try { return await setDoc(doc(db, 'members', email), { name: (user.displayName || 'Administrator').slice(0, 80), flat: '', role: 'admin', addedAt: serverTimestamp() }); }
  catch (e) { if (e.code !== 'permission-denied') throw e; }
  const sent = (await getDoc(ref)).data();
  const out = h('button.quiet', { type: 'button', onclick: () => signOut(auth) }, 'Use another account');
  if (sent) return welcome([h('p', `Your request for flat ${sent.flat} is with the association. This page opens by itself once it is approved.`),
    h('p.fine', `Signed in as ${email}`),
    h('div.row', h('button.quiet', { type: 'button', onclick: act(async () => { await deleteDoc(ref); await askAccess(user); }) }, 'Change my details or enter a code'), out)]);
  welcome([h('p', `Welcome. ${email} is not on the residents’ list yet. Tell the association who you are.`),
    h('form', { onsubmit: act(async f => {
      const name = val(f, 'name'), flat = val(f, 'flat'), code = val(f, 'code').toUpperCase();
      if (code) {
        try { return await setDoc(doc(db, 'members', email), { name, flat, role: 'resident', addedAt: serverTimestamp(), code }); }
        catch (e) { throw e.code !== 'permission-denied' ? e : new Error('That code is not right, or it has expired. Check it, or leave it empty to ask for approval.'); }
      }
      await setDoc(ref, { name, flat, at: serverTimestamp() }); await askAccess(user);
    }) },
      field('Your name', h('input', { name: 'name', required: true, maxLength: 80, autocomplete: 'name', value: user.displayName || '' })),
      field('Flat', flatSelect('', 'Choose your flat', { required: true })),
      field('Registration code', h('input', { name: 'code', maxLength: 40, autocomplete: 'off', autocapitalize: 'characters', spellcheck: false }), 'With this week’s code you get in at once. Leave it empty to ask the association for approval.'),
      h('div.row', h('button.primary', { type: 'submit' }, 'Continue'), out))]);
}
let stopMe, stopFac, asked;
onAuthStateChanged(auth, user => {
  stopMe?.(); stopFac?.(); stopFac = null; me = null; asked = false; facilities = []; clear();
  if (!user) { globalThis.caches?.delete('videos'); return signInPage(); }
  const email = user.email.toLowerCase();
  stopMe = onSnapshot(doc(db, 'members', email), { includeMetadataChanges: true }, s => {
    // Our own write shows here before the server has accepted it, and it may be refused. Wait for the answer.
    if (s.metadata.hasPendingWrites || s.metadata.fromCache) return;
    const was = me; me = s.exists() ? { email, ...s.data() } : null;
    if (!me) { if (asked && !was) return; asked = true; stopFac?.(); stopFac = null; clear(); return askAccess(user).catch(e => toast(why(e), true)); }
    if (!stopFac) {
      stopFac = onSnapshot(collection(db, 'facilities'), fs => {
        facilities = fs.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => a.name.localeCompare(b.name));
        if (fs.empty && !fs.metadata.fromCache && isAdmin()) return seed().catch(e => toast(why(e), true));
        route();
      }, e => toast(why(e), true));
    } else if (was && (was.role !== me.role || was.flat !== me.flat)) route();
  }, e => toast(why(e), true));
});
async function seed() {
  const b = writeBatch(db);
  b.set(doc(db, 'facilities', 'gym'), { name: 'Gym', note: 'For one flat or family at a time. Wipe the machines after use, and switch off the lights and fan when you leave.', active: true, open: 300, close: 1320, slot: 60, capacity: 1, perFlat: 1, daysAhead: 7 });
  b.set(doc(db, 'facilities', 'ladder'), { name: 'Ladder', note: 'Collect it from the previous flat and return it to its place when your time ends.', active: true, thing: true, open: 420, close: 1260, slot: 60, capacity: 1, perFlat: 3, daysAhead: 14 });
  await b.commit();
}

/* ---------- frame and routes ---------- */
const ICONS = { home: 'M4 11l8-7 8 7v8a1 1 0 0 1-1 1h-4v-6H9v6H5a1 1 0 0 1-1-1z', book: 'M5 6h14v14H5zM5 10.5h14M9 3.5V7M15 3.5V7M9 15l2 2 4-4', visitors: 'M12 11.5a3.75 3.75 0 1 0 0-7.5 3.75 3.75 0 0 0 0 7.500M4.5 20c.6-3.7 3.6-5.5 7.5-5.500s6.9 1.8 7.5 5.5',
  complaints: 'M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-6l-4.5 4v-4H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM12 8v3.200M12 13.400v.1', info: 'M4 5.500h16v13H4zM10 9.200v5.600l4.8-2.800z', manage: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.800v4.400M9 14.800v4.4' };
function icon(name) {
  const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'icon'); s.setAttribute('aria-hidden', 'true'); p.setAttribute('d', ICONS[name]); s.append(p); return s;
}
function clear() { subs.forEach(f => f()); subs = []; drawn++; }
const PAGES = { home: ['Home', homePage], book: ['Book', bookPage], visitors: ['Visitors', visitorsPage], complaints: ['Complaints', ticketsPage], info: ['Information', infoPage], manage: ['Manage', managePage] };
function route() {
  if (!me) return;
  clear();
  let [page, arg] = location.hash.replace(/^#\/?/, '').split('/');
  if (!PAGES[page] || (page === 'manage' && !isAdmin())) page = 'home';
  const main = h('main', { id: 'main' });
  show(h('header.top',
    h('a.brand', { href: '#/home' }, h('img', { src: '/img/emblem-s.webp', alt: '', width: 38, height: 38 }), h('span', 'Srimitra Springwoods')),
    h(isAdmin() ? 'nav.many' : 'nav', { 'aria-label': 'Pages' }, Object.entries(PAGES).filter(([k]) => k !== 'manage' || isAdmin()).map(([k, [label]]) =>
      h('a', { href: `#/${k}`, 'aria-current': k === page ? 'page' : null }, icon(k), label))),
    h('div.who', h('span', me.flat ? `${me.name}, ${me.flat}` : me.name), h('button.quiet', { type: 'button', onclick: () => signOut(auth) }, 'Sign out'))), main);
  PAGES[page][1](main, arg && decodeURIComponent(arg));
}
addEventListener('hashchange', () => { route(); scrollTo(0, 0); });
// A page left open overnight must not go on calling yesterday "Today".
let openedOn = dayOf();
document.addEventListener('visibilitychange', () => { if (!document.hidden && dayOf() !== openedOn) { openedOn = dayOf(); route(); } });

/* ---------- home ---------- */
function homePage(main) {
  const tix = h('div.list', empty('Loading…')), mine = h('div.list', empty('Loading…')), inside = h('div.list', empty('Loading…')), news = h('div.list', empty('Loading…'));
  const quick = [me.role !== 'security' && (me.flat || isAdmin()) && ['#/visitors/approve', 'visitors', 'Pre-approve a visitor'], me.flat && ['#/book', 'book', 'Book the gym or ladder'],
    me.flat && ['#/complaints/new', 'complaints', 'Register a complaint'], me.role === 'security' && ['#/visitors', 'visitors', 'Sign a visitor in'],
    !me.flat && isAdmin() && ['#/complaints', 'complaints', 'Act on complaints'], isAdmin() && ['#/manage', 'manage', 'Residents and facilities'], ['#/info', 'info', 'Notices and how-to videos']].filter(Boolean);
  put(main, h('h1', `Hello, ${me.name.split(' ')[0]}`),
    h('div.quick', quick.map(([href, i, label]) => h('a', { href }, icon(i), label))),
    h('div.home',
      me.flat && h('section', h('h2', `Flat ${me.flat}’s bookings`), mine, h('a.more', { href: '#/book' }, 'Book a facility')),
      h(me.flat ? 'section' : 'section.wide', h('h2', isStaff() ? 'Visitors inside now' : 'Your visitors inside now'), inside, h('a.more', { href: '#/visitors' }, 'Open the visitor log')),
      (me.flat || isAdmin()) && h('section.wide', h('h2', isAdmin() ? 'Open complaints and issues' : `Flat ${me.flat}’s complaints and issues`), tix, h('a.more', { href: '#/complaints' }, isAdmin() ? 'See all complaints' : 'Register a complaint or see old ones')),
      h('section.wide', h('h2', 'Latest information'), news, h('a.more', { href: '#/info' }, 'See everything'))));
  if (me.flat) live(query(collection(db, 'bookings'), where('flat', '==', me.flat), where('date', '>=', dayOf())), list => {
    const now = Date.now(), t = (now + 330 * 60000) / 60000 % 1440;
    list = list.filter(b => b.date > dayOf() || b.start + (facilities.find(f => f.id === b.facility)?.slot || 60) > t)
      .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
    mine.replaceChildren(...(list.length ? list.map(b => h('div.item', h('div', h('strong', fname(b.facility)),
      h('span', `${dayLabel(b.date)}, ${clock(b.start)}`)), confirmBtn('Cancel', 'Cancel it?', () => cancel(b)))) : [empty('Nothing booked.')]));
  });
  if (me.flat || isAdmin()) watchTickets(list => tix.replaceChildren(...(list.length ? list.map(ticketLink) : [empty('No open complaints.')])), false, 5);
  watchVisits(list => {
    list = list.filter(v => !v.outAt);
    inside.replaceChildren(...(list.length ? list.slice(0, 8).map(visitRow) : [empty('Nobody is signed in.')]));
  }, '', 50);
  live(query(collection(db, 'posts'), orderBy('at', 'desc'), limit(4)), list =>
    news.replaceChildren(...(list.length ? list.map(postLink) : [empty('Nothing posted yet.')])));
}

/* ---------- booking ---------- */
async function book(f, day, start, flatBookings) {
  // The seat shown free may be taken by the time we write; try the other seats before giving up.
  let bookings = flatBookings;
  for (let i = 0; i < 4; i++) {
    const s = slots(f, day, bookings, me.flat).find(x => x.start === start);
    if (s?.state !== 'free') break;
    const id = `${f.id}_${day}_${start}_${s.seat}`, b = writeBatch(db);
    b.set(doc(db, 'bookings', id), { facility: f.id, date: day, start, seat: s.seat, n: s.n, flat: me.flat, by: me.email, name: me.name });
    b.set(doc(db, 'claims', `${f.id}_${day}_${me.flat}_${s.n}`), { booking: id, flat: me.flat });
    try { await b.commit(); return toast(`${f.name} booked: ${dayLabel(day)}, ${clock(start)}`); }
    catch (e) { if (e.code !== 'permission-denied') throw e; }
    bookings = (await getDocs(query(collection(db, 'bookings'), where('facility', '==', f.id), where('date', '==', day)))).docs.map(d => d.data());
  }
  throw new Error('That time was just taken. Please choose another.');
}
async function cancel(b) {
  const w = writeBatch(db);
  w.delete(doc(db, 'bookings', `${b.facility}_${b.date}_${b.start}_${b.seat}`));
  w.delete(doc(db, 'claims', `${b.facility}_${b.date}_${b.flat}_${b.n}`));
  await w.commit(); toast('Booking cancelled');
}
function bookPage(main, arg) {
  const open = facilities.filter(f => f.active), f = open.find(x => x.id === arg) || open[0];
  put(main, h('h1', 'Book a facility'));
  if (!f) return put(main, empty('No facility can be booked at the moment.'));
  const today = dayOf(); let day = today, stop = null, list = [];
  const days = h('div.days', { role: 'group', 'aria-label': 'Day' }), grid = h('div.slots'), used = h('p.used', { hidden: true });
  const draw = () => {
    days.replaceChildren(...Array.from({ length: f.daysAhead }, (_, i) => addDays(today, i)).map(d =>
      h('button', { type: 'button', 'aria-pressed': String(d === day), onclick: () => { day = d; watch(); } }, dayLabel(d, today))));
    const all = slots(f, day, list, me.flat).filter(s => !s.past);
    used.hidden = !all.some(s => s.state === 'limit');
    used.textContent = `Flat ${me.flat} has ${f.perFlat === 1 ? 'its booking' : `all ${f.perFlat} bookings`} for this day. To change the time, cancel first.`;
    const row = s => {
      const flats = s.here.map(b => b.flat).join(', '), left = f.capacity - s.here.length;
      const note = s.state === 'own' ? 'Yours' : s.state === 'full' ? (f.capacity === 1 ? `Flat ${flats}` : 'Full')
        : s.state === 'limit' ? f.capacity === 1 ? 'Free' : `${left} of ${f.capacity} free` : f.capacity === 1 ? 'Free' : `${left} of ${f.capacity} free`;
      const label = [h('strong', `${clock(s.start)} – ${clock(s.end)}`), h('span', note), f.capacity > 1 && flats && h('small', `${s.here.length === 1 ? 'Flat' : 'Flats'} ${flats}`)];
      const extra = isAdmin() && s.here.filter(b => b !== s.own).map(b => confirmBtn(`Cancel ${b.flat}`, 'Sure?', () => cancel(b), 'tiny'));
      return h(`div.slot.${s.state}`, h('div', label),
        s.state === 'own' ? confirmBtn('Cancel', 'Cancel it?', () => cancel(s.own))
          : s.state === 'free' && me.flat ? h('button.soft', { type: 'button', onclick: act(() => book(f, day, s.start, list)) }, 'Book') : null, extra);
    };
    const parts = [['Morning', 0, 720], ['Afternoon', 720, 1020], ['Evening', 1020, 1441]].map(([t, a, b]) => [t, all.filter(s => s.start >= a && s.start < b)]).filter(x => x[1].length);
    grid.replaceChildren(...(parts.length ? parts.map(([t, l]) => h('section', h('h2', t), h('div.list', l.map(row)))) : [empty('No more times today. Choose another day.')]));
  };
  const watch = () => {
    stop?.(); list = []; draw();
    stop = onSnapshot(query(collection(db, 'bookings'), where('facility', '==', f.id), where('date', '==', day)),
      s => { list = s.docs.map(d => d.data()); draw(); }, e => toast(why(e), true));
  };
  subs.push(() => stop?.());
  put(main, h('div.tabs', open.map(x => h('a', { href: `#/book/${x.id}`, 'aria-current': x === f ? 'true' : null }, x.name))),
    h('p.lead', `Open ${clock(f.open)} to ${clock(f.close)}. Each flat can book ${f.perFlat === 1 ? 'once' : `${f.perFlat} times`} a day. `, f.note),
    !me.flat && empty('Your account has no flat, so you can look but not book.'), days, used, grid);
  watch();
}

/* ---------- visitors ---------- */
/** One place's visits, or 'common' for all shared places. With neither: everybody for staff, the resident's own flat for a resident. */
function watchVisits(fn, target, n) {
  const which = target === 'common' ? [where('kind', '==', 'common')] : target || !isStaff() ? [where('target', '==', target || me.flat)] : [];
  live(query(collection(db, 'visits'), ...which, orderBy('inAt', 'desc'), limit(n)), fn);
}
const place = v => v.kind === 'flat' ? `Flat ${v.target}` : v.target;
function visitRow(v) {
  const mayClose = !v.outAt && isStaff();
  return h('div.item.visit', h('div',
    h('strong', v.name), h('span', [place(v), v.purpose].filter(Boolean).join(' · ')),
    h('small', `In ${stamp(v.inAt.toMillis())}`, v.outAt ? ` · Out ${stamp(v.outAt.toMillis())}` : ''),
    (v.phone || v.vehicle) && h('small', v.phone && h('a', { href: `tel:${v.phone.replace(/[^\d+]/g, '')}` }, v.phone), v.phone && v.vehicle ? ' · ' : '', v.vehicle),
    h('small', v.approvedBy ? `Approved by ${v.approvedBy}` : `Entered by ${v.byName}`)),
    h('div.acts', mayClose ? h('button.quiet', { type: 'button', onclick: act(() => updateDoc(doc(db, 'visits', v.id), { outAt: serverTimestamp() })) }, 'Mark out')
      : !v.outAt ? h('span.tag', 'Inside') : null,
      isAdmin() && v.outAt && confirmBtn('Delete', 'Delete it?', () => deleteDoc(doc(db, 'visits', v.id)), 'tiny')));
}
const places = () => [...facilities.map(f => f.name), COMMON_AREA];
/** Where a visitor can go: a ladder can be booked, but nobody visits it. */
const visitable = () => [...facilities.filter(f => !f.thing).map(f => f.name), COMMON_AREA];
const signature = () => me.flat ? `${me.name}, ${me.flat}` : me.name;
/** Visitors approved in advance, from today on. A flat's own past ones are cleared away as it looks. */
function watchExpected(fn) {
  const col = collection(db, 'expected'), today = dayOf();
  live(isStaff() ? query(col, where('day', '>=', today), orderBy('day'), limit(200)) : query(col, where('target', '==', me.flat)), l => {
    if (!isStaff()) l.filter(v => v.day < today).forEach(v => deleteDoc(doc(db, 'expected', v.id)).catch(() => {}));
    fn(l.filter(v => v.day >= today).sort((a, b) => a.day.localeCompare(b.day) || a.name.localeCompare(b.name)));
  });
}
function expectedRow(v) {
  return h('div.item.visit', h('div', h('strong', v.name), h('span', [place(v), dayLabel(v.day), v.purpose].filter(Boolean).join(' · ')),
    (v.phone || v.vehicle) && h('small', v.phone && h('a', { href: `tel:${v.phone.replace(/[^\d+]/g, '')}` }, v.phone), v.phone && v.vehicle ? ' · ' : '', v.vehicle), h('small', `Approved by ${v.byName}`)),
    h('div.acts', isStaff() && v.day === dayOf() && h('button.primary', { type: 'button', onclick: act(async () => {
      const b = writeBatch(db); b.delete(doc(db, 'expected', v.id));
      b.set(doc(collection(db, 'visits')), { kind: v.kind, target: v.target, name: v.name, phone: v.phone, purpose: v.purpose, vehicle: v.vehicle,
        inAt: serverTimestamp(), outAt: null, by: me.email, byName: signature(), approvedBy: v.byName });
      await b.commit(); toast(`${v.name} has arrived`);
    }) }, 'Arrived'), confirmBtn('Cancel', 'Cancel it?', () => deleteDoc(doc(db, 'expected', v.id)))));
}
/** One small form for both uses: approving somebody who is coming, or signing in somebody at the gate. */
function visitorForm(ahead, close) {
  const today = dayOf(), anyFlat = isStaff();
  return h('form.panel', { onsubmit: act(async f => {
    const t = val(f, 'target'), flat = FLATS.includes(t), name = val(f, 'name');
    const v = { kind: flat ? 'flat' : 'common', target: t, name, phone: val(f, 'phone'), purpose: val(f, 'purpose'), vehicle: val(f, 'vehicle').toUpperCase(), by: me.email, byName: signature() };
    if (ahead) { await addDoc(collection(db, 'expected'), { ...v, day: val(f, 'day'), at: serverTimestamp() }); toast(`${name} is approved for ${dayLabel(val(f, 'day'))}`); close(); }
    else { await addDoc(collection(db, 'visits'), { ...v, inAt: serverTimestamp(), outAt: null }); toast(`${name} is signed in`); f.reset(); f.elements.name.focus(); }
  }) },
    h('h2', ahead ? 'Pre-approve a visitor' : 'Sign a visitor in'),
    h('div.fields',
      field('Visitor’s name', h('input', { name: 'name', required: true, maxLength: 80, autocomplete: 'off' })),
      ahead && field('Coming on', h('input', { name: 'day', type: 'date', required: true, min: today, max: addDays(today, 60), value: today })),
      anyFlat ? field('Visiting', h('select', { name: 'target', required: true }, h('option', { value: '' }, 'Choose'),
        h('optgroup', { label: 'Flats' }, FLATS.map(x => h('option', { value: x, selected: ahead && x === me.flat }, `Flat ${x}`))),
        h('optgroup', { label: 'Common facilities' }, visitable().map(x => h('option', { value: x }, x))))) : h('input', { type: 'hidden', name: 'target', value: me.flat }),
      field('Purpose', h('input', { name: 'purpose', maxLength: 120, list: 'purposes', placeholder: 'Guest, delivery, repair…', autocomplete: 'off' })),
      field('Phone', h('input', { name: 'phone', type: 'tel', maxLength: 20, pattern: '[0-9+ \\-]{6,20}', title: 'Digits only', autocomplete: 'off' })),
      field('Vehicle number', h('input', { name: 'vehicle', maxLength: 20, autocomplete: 'off' }))),
    h('datalist', { id: 'purposes' }, ['Guest', 'Delivery', 'Repair', 'Housekeeping', 'Cab', 'Facility maintenance'].map(x => h('option', { value: x }))),
    h('div.row', h('button.primary', { type: 'submit' }, ahead ? 'Approve' : 'Sign in'), h('button.quiet', { type: 'button', onclick: close }, 'Close')));
}
function visitorsPage(main, arg) {
  const log = h('div.list', empty('Loading…')), more = h('div'), slot = h('div'), coming = h('section');
  const close = () => slot.replaceChildren();
  const openForm = ahead => { slot.replaceChildren(visitorForm(ahead, close)); slot.querySelector('[name=name]').focus(); };
  const mayApprove = isAdmin() || (me.flat && me.role !== 'security'), approve = arg === 'approve'; if (approve) arg = '';
  const options = [['common', 'All common facilities'], ...visitable().map(x => [x, x]), ...(isStaff() ? FLATS.map(x => [x, `Flat ${x}`]) : [])];
  const go = v => { location.hash = `#/visitors/${encodeURIComponent(v)}`; };
  put(main, h('div.bar', h('h1', 'Visitors'), h('div.acts',
      isStaff() && h('button.quiet', { type: 'button', onclick: () => openForm(false) }, 'Sign a visitor in'),
      mayApprove && h('button.primary', { type: 'button', onclick: () => openForm(true) }, 'Pre-approve a visitor'))), slot, coming,
    h('div.bar', h('h2', 'Visitor log'), h('label.inline', h('span', 'Show'), h('select', { onchange: e => go(e.target.value) },
      h('option', { value: '' }, isStaff() ? 'Everyone' : `My flat (${me.flat})`),
      options.map(([v, l]) => h('option', { value: v, selected: v === arg }, l)))),
      isAdmin() && h('button.quiet', { type: 'button', onclick: act(() => exportVisits(arg)) }, 'Download (CSV)')), log, more);
  let n = 50;
  const start = () => { clear(); watchExpected(l => coming.replaceChildren(...(l.length ? [h('h2', 'Expected'), h('div.list', l.map(expectedRow))] : []))); watchVisits(list => {
    log.replaceChildren(...(list.length ? list.map(visitRow) : [empty('No visitors recorded.')]));
    more.replaceChildren(...(list.length >= n ? [h('button.quiet', { type: 'button', onclick: () => { n += 100; start(); } }, 'Show older')] : []));
  }, arg, n); };
  start();
  if (approve && mayApprove) { history.replaceState(null, '', '#/visitors'); openForm(true); }
}
async function exportVisits(target) {
  const rows = [['In', 'Out', 'Visiting', 'Name', 'Purpose', 'Phone', 'Vehicle', 'Entered by', 'Approved by']]; let last, page;
  do {
    page = await getDocs(query(collection(db, 'visits'), ...(target === 'common' ? [where('kind', '==', 'common')] : target ? [where('target', '==', target)] : []), orderBy('inAt', 'desc'), ...(last ? [startAfter(last)] : []), limit(500)));
    page.docs.forEach(d => { const v = d.data(), t = x => x ? `${dayOf(x.toMillis())} ${clock((x.toMillis() + 19800000) / 60000 % 1440 | 0)}` : '';
      rows.push([t(v.inAt), t(v.outAt), place(v), v.name, v.purpose, v.phone, v.vehicle, v.byName, v.approvedBy || '']); });
    last = page.docs.at(-1);
  } while (page.size === 500 && rows.length < 10000);
  const a = h('a', { href: URL.createObjectURL(new Blob([csv(rows)], { type: 'text/csv' })), download: `visitors-${dayOf()}.csv` });
  a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/* ---------- tickets ---------- */
const STATUS = { open: 'Open', progress: 'Being worked on', done: 'Resolved' };
const KINDS = ['Plumbing', 'Electrical', 'Water supply', 'Lift', 'Housekeeping', 'Security', 'Parking', 'Gym and facilities', 'Suggestion', 'Other'];
const state = s => h(`span.state.${s}`, STATUS[s]);
function watchTickets(fn, closed, n) {
  live(query(collection(db, 'tickets'), ...(isAdmin() ? [] : [where('flat', '==', me.flat)]),
    closed ? where('status', '==', 'done') : where('status', 'in', ['open', 'progress']), orderBy('changedAt', 'desc'), limit(n)), fn);
}
const ticketLink = t => h('a.item.ticket', { href: `#/complaints/${t.id}` }, h('div', h('strong', t.title),
  h('span', [isAdmin() && `Flat ${t.flat}`, t.category, t.place].filter(Boolean).join(' · ')), h('small', `Updated ${stamp(t.changedAt.toMillis())}`)), state(t.status));
function ticketsPage(main, arg) {
  if (arg === 'new' && me.flat) return newTicket(main);
  if (arg && arg !== 'closed') return oneTicket(main, arg);
  const closed = arg === 'closed', list = h('div.list', empty('Loading…')), more = h('div'); let n = 50;
  put(main, h('div.bar', h('h1', 'Complaints and issues'), me.flat && h('a.button', { href: '#/complaints/new' }, 'Register a complaint')));
  if (!me.flat && !isAdmin()) return put(main, empty('Complaints are registered by residents. Your account has no flat.'));
  put(main, h('div.tabs', h('a', { href: '#/complaints', 'aria-current': closed ? null : 'true' }, 'Open'), h('a', { href: '#/complaints/closed', 'aria-current': closed ? 'true' : null }, 'Resolved')), list, more);
  const start = () => { clear(); watchTickets(l => {
    list.replaceChildren(...(l.length ? l.map(ticketLink) : [empty(closed ? 'Nothing resolved yet.' : 'No open complaints.')]));
    more.replaceChildren(...(l.length >= n ? [h('button.quiet', { type: 'button', onclick: () => { n += 100; start(); } }, 'Show older')] : []));
  }, closed, n); };
  start();
}
function newTicket(main) {
  put(main, h('a.more', { href: '#/complaints' }, 'All complaints'), h('h1', 'Register a complaint or issue'), h('form.panel', { onsubmit: act(async f => {
    const ref = await addDoc(collection(db, 'tickets'), { title: val(f, 'title'), body: val(f, 'body'), category: val(f, 'category'), place: val(f, 'place'),
      flat: me.flat, by: me.email, byName: me.name, status: 'open', at: serverTimestamp(), changedAt: serverTimestamp() });
    toast('Complaint registered'); location.hash = `#/complaints/${ref.id}`;
  }) },
    field('What is the complaint or issue?', h('input', { name: 'title', required: true, maxLength: 120, autocomplete: 'off', placeholder: 'For example: water leaking near the lift' })),
    h('div.fields', field('Type', h('select', { name: 'category', required: true }, h('option', { value: '' }, 'Choose'), KINDS.map(k => h('option', { value: k }, k)))),
      field('Where', h('select', { name: 'place' }, [`Flat ${me.flat}`, ...places()].map(p => h('option', { value: p }, p))))),
    field('Details', h('textarea', { name: 'body', rows: 5, maxLength: 4000 }), 'Your flat and the administrators can read this. Other flats cannot.'),
    h('button.primary', { type: 'submit' }, 'Register')));
}
function oneTicket(main, id) {
  const head = h('div.ticket-head', empty('Loading…')), notes = h('div.list'), acts = h('div.row'), ref = doc(db, 'tickets', id); let t = null, reading = false;
  const say = (text, status) => { const b = writeBatch(db);
    b.set(doc(collection(ref, 'notes')), { text, status: status || '', by: me.email, byName: me.name, admin: isAdmin(), at: serverTimestamp() });
    b.update(ref, { status: status || t.status, changedAt: serverTimestamp() }); return b.commit(); };
  const to = (status, label, cls) => h(`button.${cls}`, { type: 'button', onclick: act(() => say('', status)) }, label);
  const form = h('form', { onsubmit: act(async f => { await say(val(f, 'text')); f.reset(); }) },
    field('Add a reply', h('textarea', { name: 'text', rows: 3, maxLength: 2000, required: true })), h('button.quiet', { type: 'submit' }, 'Send reply'));
  put(main, h('a.more', { href: '#/complaints' }, 'All complaints'), head, notes, form, acts);
  form.hidden = true;
  subs.push(onSnapshot(ref, s => {
    if (!s.exists()) { form.hidden = true; acts.replaceChildren(); return head.replaceChildren(empty('This complaint is no longer here.')); }
    t = s.data({ serverTimestamps: 'estimate' }); form.hidden = false;
    if (!reading) { reading = true; readNotes(); } // only once we know this complaint is ours to read
    head.replaceChildren(h('div.bar', h('h1', t.title), state(t.status)), h('p.fine', `Flat ${t.flat} · ${t.category} · ${t.place} · registered ${stamp(t.at.toMillis())} by ${t.byName}`), h('div.body', linked(t.body)));
    acts.replaceChildren(...[isAdmin() && t.status === 'open' && to('progress', 'Start work', 'primary'), t.status !== 'done' ? to('done', 'Mark as resolved', isAdmin() && t.status === 'progress' ? 'primary' : 'quiet') : to('open', 'Open it again', 'quiet'),
      isAdmin() && confirmBtn('Delete', 'Delete for good?', async () => {
        for (const n of (await getDocs(collection(ref, 'notes'))).docs) await deleteDoc(n.ref);
        await deleteDoc(ref); location.hash = '#/complaints'; toast('Complaint deleted'); }, 'tiny')].filter(Boolean));
  }, e => { head.replaceChildren(empty('This complaint is not here, or it belongs to another flat.')); console.warn(e.code); }));
  const readNotes = () => live(query(collection(ref, 'notes'), orderBy('at')), l => notes.replaceChildren(...l.map(n => h('div.item', h('div',
    h('small', `${n.byName}${n.admin ? ' (administrator)' : ''}, ${stamp(n.at.toMillis())}`), n.status && h('strong', `Marked as: ${STATUS[n.status]}`), n.text && h('div.body', linked(n.text)))))));
}

/* ---------- information ---------- */
const videoPart = async (id, i) => { const c = await getDoc(doc(db, 'posts', id, 'chunks', String(i))); return c.exists() ? c.data().data.toUint8Array() : null; };
// The service worker (sw.js) asks here for each piece of a film as it is watched.
navigator.serviceWorker?.addEventListener('message', async e => {
  const q = e.data?.videoPart; if (!q) return;
  const b = me && await videoPart(q.id, q.i).catch(err => { console.warn(err.code); return null; });
  if (b) { const a = b.slice().buffer; e.ports[0].postMessage(a, [a]); } else e.ports[0].postMessage(null);
});
/** True once the service worker is answering for this page. */
async function streaming() {
  const sw = navigator.serviceWorker; if (!sw) return false;
  try { await sw.register('/sw.js'); } catch { return false; }
  for (let i = 0; i < 30 && !sw.controller; i++) await new Promise(r => setTimeout(r, 100));
  return !!sw.controller;
}
const length = s => s ? `${s / 60 | 0}:${String(Math.round(s % 60)).padStart(2, '0')}` : '';
/** A player in the page. Nothing is fetched until Play; then only what is watched, and it stays on the device. */
function filmPlayer(box, id, v, title, turn) {
  const film = h('video', { controls: true, playsInline: true, preload: 'none', poster: v.poster || '', 'aria-label': title });
  if (v.w) film.style.aspectRatio = `${v.w} / ${v.h}`;
  const over = h('button.over', { type: 'button', 'aria-label': `Play ${title}` }, h('span.disc'), v.seconds && h('span.time', length(v.seconds)));
  let ready = null, whole = false;
  const start = () => ready ||= (async () => {
    if (!await streaming()) return fetchWhole();
    film.src = `/video/${id}?size=${v.size}&part=${CHUNK}&type=${encodeURIComponent(v.type)}`;
  })();
  // For a browser that cannot stream this way: fetch it all, then play.
  const fetchWhole = async () => {
    if (whole) return; whole = true; over.hidden = false; over.disabled = true;
    const parts = [], say = over.querySelector('.time') || over.appendChild(h('span.time'));
    for (let i = 0; i < v.chunks; i++) {
      say.textContent = `Loading ${Math.round(i / v.chunks * 100)}%`;
      const b = await videoPart(id, i); if (turn !== drawn) return;
      if (!b) { say.textContent = 'Not available'; throw new Error('Part of this video is missing. Ask the association to upload it again.'); }
      parts.push(b);
    }
    const url = URL.createObjectURL(new Blob(parts, { type: v.type })); subs.push(() => URL.revokeObjectURL(url));
    film.src = url; over.disabled = false; over.hidden = true;
  };
  film.addEventListener('error', () => { if (film.src && !whole) fetchWhole().then(() => film.play()).catch(e => toast(why(e), true)); });
  film.addEventListener('play', () => { over.hidden = true; });
  over.addEventListener('click', async () => { over.classList.add('busy'); try { await start(); over.hidden = true; await film.play(); } catch (e) { if (e.name !== 'AbortError' && e.name !== 'NotSupportedError') toast(why(e), true); } finally { over.classList.remove('busy'); } });
  subs.push(() => { film.pause(); film.removeAttribute('src'); film.load(); });
  box.append(film, over);
}
const postLink = p => h('a.item.post', { href: `#/info/${p.id}` },
  p.video && h('span.play', { 'aria-hidden': 'true' }, (p.video.youtube || p.video.poster) && h('img', { src: p.video.youtube ? `https://i.ytimg.com/vi/${p.video.youtube}/mqdefault.jpg` : p.video.poster, alt: '', loading: 'lazy' })),
  h('div', h('strong', p.title), p.body && h('span.clip', p.body), h('small', [p.video && `Video ${length(p.video.seconds)}`.trim(), stamp(p.at.toMillis())].filter(Boolean).join(' · '))));
function infoPage(main, id) {
  if (id === 'new' && isAdmin()) return editPost(main);
  if (id) return onePost(main, id);
  const list = h('div.list', empty('Loading…'));
  put(main, h('div.bar', h('h1', 'Information centre'), isAdmin() && h('a.button', { href: '#/info/new' }, 'Add a post')), list);
  live(query(collection(db, 'posts'), orderBy('at', 'desc'), limit(200)), all =>
    list.replaceChildren(...(all.length ? all.map(postLink) : [empty('Nothing posted yet.')])));
}
async function onePost(main, id) {
  const turn = drawn, s = await getDoc(doc(db, 'posts', id)).catch(e => toast(why(e), true));
  if (turn !== drawn) return;
  const back = h('a.more', { href: '#/info' }, 'All information');
  if (!s?.exists()) return put(main, back, empty('This post is no longer here.'));
  const p = s.data(), v = p.video;
  const player = h('div.player');
  if (v?.youtube) player.append(h('iframe', { src: `https://www.youtube-nocookie.com/embed/${v.youtube}?rel=0`, title: p.title, allow: 'fullscreen; encrypted-media; picture-in-picture', allowFullscreen: true }));
  else if (v) filmPlayer(player, id, v, p.title, turn);
  put(main, back, h('article', h('h1', p.title), h('p.fine', `${stamp(p.at.toMillis())} · ${p.byName}`), v && player, h('div.body', linked(p.body))),
    isAdmin() && h('div.row', h('button.quiet', { type: 'button', onclick: () => { clear(); main.replaceChildren(); editPost(main, id, p); } }, 'Edit text'),
      confirmBtn('Delete post', 'Delete for everyone?', async () => {
        await deleteDoc(doc(db, 'posts', id)); await dropChunks(id, v?.chunks || 0); location.hash = '#/info'; toast('Post deleted');
      })));
}
const dropChunks = (id, n) => Promise.all(Array.from({ length: n }, (_, i) => deleteDoc(doc(db, 'posts', id, 'chunks', String(i)))));
/** Checks that the browser can play the file and takes a small picture from it. Null when it cannot. */
function inspect(file) {
  return new Promise(ok => { const v = document.createElement('video'), url = URL.createObjectURL(file);
    const end = r => { clearTimeout(t); URL.revokeObjectURL(url); ok(r); }, t = setTimeout(() => end(null), 20000);
    v.onerror = () => end(null); v.muted = true; v.playsInline = true; v.preload = 'auto';
    v.onloadeddata = () => { if (!v.videoWidth) return end(null); v.currentTime = Math.min(2, (v.duration || 0) / 3); };
    v.onseeked = () => { const k = Math.min(1, 480 / Math.max(v.videoWidth, v.videoHeight)), c = h('canvas', { width: Math.round(v.videoWidth * k), height: Math.round(v.videoHeight * k) });
      c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
      end({ poster: c.toDataURL('image/jpeg', .7), w: v.videoWidth, h: v.videoHeight, seconds: Math.round(v.duration) || 0 }); };
    v.src = url; });
}
function editPost(main, id, p) {
  const note = h('p.fine', { role: 'status' });
  put(main, h('a.more', { href: id ? `#/info/${id}` : '#/info', onclick: id ? () => route() : null }, 'Back'), h('h1', id ? 'Edit post' : 'Add a post'),
    h('form.panel', { onsubmit: act(async f => {
      const title = val(f, 'title'), body = val(f, 'body');
      if (id) { await updateDoc(doc(db, 'posts', id), { title, body }); toast('Saved'); return route(); }
      const link = val(f, 'youtube'), file = f.elements.file.files[0]; let video = null;
      const ref = doc(collection(db, 'posts'));
      if (link && file) throw new Error('Choose either a YouTube link or a file, not both.');
      if (!body && !link && !file) throw new Error('Write something or add a video.');
      if (link) { const y = youtubeId(link); if (!y) throw new Error('That is not a YouTube video link.'); video = { youtube: y }; }
      if (file) {
        if (file.size > MAX_VIDEO) throw new Error(`This file is ${Math.round(file.size / 1048576)} MB. Files can be up to 40 MB; put longer videos on YouTube as “Unlisted” and paste the link.`);
        note.textContent = 'Checking the video…';
        const facts = await inspect(file);
        if (!facts) { note.textContent = ''; throw new Error('This video will not play in a browser. Save it as MP4 (H.264) or use YouTube.'); }
        const chunks = Math.ceil(file.size / CHUNK); let done = 0;
        try {
          for (; done < chunks; done++) {
            note.textContent = `Uploading ${Math.round(done / chunks * 100)}%. Keep this page open.`;
            await setDoc(doc(db, 'posts', ref.id, 'chunks', String(done)), { data: Bytes.fromUint8Array(new Uint8Array(await file.slice(done * CHUNK, (done + 1) * CHUNK).arrayBuffer())) });
          }
        } catch (e) { note.textContent = ''; await dropChunks(ref.id, done).catch(() => {}); throw e; }
        video = { chunks, size: file.size, type: file.type || 'video/mp4', ...facts };
      }
      await setDoc(ref, { title, body, video, at: serverTimestamp(), byName: me.name }); toast('Posted'); location.hash = `#/info/${ref.id}`;
    }) },
      field('Title', h('input', { name: 'title', required: true, maxLength: 140, value: p?.title || '' })),
      field('Text', h('textarea', { name: 'body', rows: 8, maxLength: 20000, value: p?.body || '' })),
      !id && field('YouTube link', h('input', { name: 'youtube', type: 'url', placeholder: 'https://youtu.be/…' }), 'Best for long videos. Set the video to “Unlisted” on YouTube so it does not show up in search.'),
      !id && field('Or a video file', h('input', { name: 'file', type: 'file', accept: 'video/mp4,video/webm,video/quicktime' }), 'MP4, up to 40 MB. Only signed-in members can see it.'),
      note, h('button.primary', { type: 'submit' }, id ? 'Save' : 'Post')));
}

/* ---------- manage ---------- */
const ROLES = { resident: 'Resident', security: 'Security', admin: 'Administrator' };
function managePage(main, arg) {
  const tab = ['code', 'facilities'].includes(arg) ? arg : 'people', waitingTag = h('span.count', { hidden: true });
  const link = (k, label, extra) => h('a', { href: k === 'people' ? '#/manage' : `#/manage/${k}`, 'aria-current': k === tab ? 'true' : null }, label, extra);
  const reg = h('div.panel'), reqs = h('div.list'), members = h('div.list', empty('Loading…')), editor = h('div');
  const roleSelect = v => h('select', { name: 'role' }, Object.entries(ROLES).map(([k, l]) => h('option', { value: k, selected: k === v }, l)));
  const edit = m => { editor.replaceChildren(h('form.panel', { onsubmit: act(async f => {
    const email = (m?.id || val(f, 'email')).toLowerCase(), flat = val(f, 'flat'), role = val(f, 'role');
    if (role === 'resident' && !flat) throw new Error('Choose the resident’s flat.');
    await setDoc(doc(db, 'members', email), { name: val(f, 'name'), flat, role, addedAt: m?.addedAt || serverTimestamp() });
    await deleteDoc(doc(db, 'requests', email)); editor.replaceChildren(); toast('Saved');
  }) }, h('h3', m ? `Change ${m.id}` : 'Add a person'), h('div.fields',
    !m && field('Google account (email)', h('input', { name: 'email', type: 'email', required: true, autocomplete: 'off' })),
    field('Name', h('input', { name: 'name', required: true, maxLength: 80, value: m?.name || '', autocomplete: 'off' })),
    field('Flat', flatSelect(m?.flat, 'No flat (staff)')), field('Role', roleSelect(m?.role || 'resident'))),
    h('div.row', h('button.primary', { type: 'submit' }, 'Save'), h('button.quiet', { type: 'button', onclick: () => editor.replaceChildren() }, 'Close'))));
    editor.scrollIntoView({ block: 'nearest' }); };
  put(main, h('h1', 'Manage'), h('div.tabs', link('people', 'Residents', waitingTag), link('code', 'Registration code'), link('facilities', 'Facilities')));
  if (tab === 'people') put(main, h('section', h('h2', 'Waiting for approval'), reqs), h('section', h('div.bar', h('h2', 'People'), h('button.quiet', { type: 'button', onclick: () => edit() }, 'Add a person')), editor, members));
  if (tab === 'code') put(main, h('p.lead', 'Residents who enter this code join at once, without waiting for approval. It changes every 7 days.'), reg);
  if (tab === 'facilities') put(main, h('div.stack', facilities.map(facilityForm), facilityForm(null)));
  const regRef = doc(db, 'settings', 'registration');
  const setCode = (token, auto) => setDoc(regRef, { token, auto, mailed: false, expiresAt: Timestamp.fromMillis(Date.now() + 7 * 86400000) });
  let renewing = false;
  subs.push(onSnapshot(regRef, s => {
    const r = s.data();
    // The mailer script renews an expired code every hour; an administrator looking at it need not wait.
    if (!r || r.expiresAt.toMillis() <= Date.now()) { if (!renewing && !s.metadata.fromCache) { renewing = true; setCode(newCode(), true).catch(e => toast(why(e), true)).finally(() => { renewing = false; }); } return; }
    reg.replaceChildren(h('div.item', h('div', h('strong.code', r.token), h('span', `Works until ${stamp(r.expiresAt.toMillis())}. ${r.auto ? 'Made automatically.' : 'Set by an administrator.'}`)),
      h('div.acts', h('button.quiet', { type: 'button', onclick: act(async () => { await navigator.clipboard.writeText(
        `Srimitra Springwoods residents’ portal: ${location.origin}\nSign in with Google, choose your flat and enter this registration code: ${r.token}\nThe code works until ${stamp(r.expiresAt.toMillis())}.`); toast('Invitation copied'); }) }, 'Copy invitation'),
        confirmBtn('Make a new one', 'Replace it?', () => setCode(newCode(), true)))),
      h('form.setcode', { onsubmit: act(async f => { const t = val(f, 'token').toUpperCase();
        if (!/^[A-Z0-9@#_-]{8,40}$/.test(t)) throw new Error('Use 8 to 40 letters, digits or @ # _ - without spaces.');
        await setCode(t, false); toast('New code set for 7 days'); }) },
        field('Set your own code for 7 days', h('input', { name: 'token', required: true, maxLength: 40, autocomplete: 'off' }),
          'Anyone with the code can join as any flat, so share it only with residents. Change it after removing somebody.'), h('button.quiet', { type: 'submit' }, 'Set code')));
  }, e => toast(why(e), true)));
  live(collection(db, 'requests'), l => { waitingTag.hidden = !l.length; waitingTag.textContent = l.length; reqs.replaceChildren(...(l.length ? l.map(r => h('div.item.person', h('div', h('strong', `${r.name}, flat ${r.flat}`), h('span', r.id)),
    h('div.acts', h('button.primary', { type: 'button', onclick: act(async () => {
      const b = writeBatch(db); b.set(doc(db, 'members', r.id), { name: r.name, flat: r.flat, role: 'resident', addedAt: serverTimestamp() });
      b.delete(doc(db, 'requests', r.id)); await b.commit(); toast(`${r.name} can now use the portal`); }) }, 'Approve'),
      confirmBtn('Decline', 'Decline?', () => deleteDoc(doc(db, 'requests', r.id)))))) : [empty('No requests.')])); });
  if (tab === 'people') live(collection(db, 'members'), l => members.replaceChildren(...l.sort((a, b) => (a.flat || '9').localeCompare(b.flat || '9') || a.name.localeCompare(b.name)).map(m =>
    h('div.item.person', h('div', h('strong', [m.flat, m.name].filter(Boolean).join('  ')), h('span', `${m.id} · ${ROLES[m.role]}${m.code ? ' · joined with the code' : ''}`)),
      h('div.acts', h('button.quiet', { type: 'button', onclick: () => edit(m) }, 'Change'),
        m.id !== me.email && confirmBtn('Remove', 'Remove?', () => deleteDoc(doc(db, 'members', m.id))))))));
}
function facilityForm(f) {
  const num = (name, v, min, max) => h('input', { name, type: 'number', required: true, min, max, value: v });
  return h('details.panel', h('summary', f ? [h('strong', f.name), h('span', [f.active ? `${clock(f.open)} – ${clock(f.close)}` : 'Closed for booking', f.thing && 'thing'].filter(Boolean).join(' · '))] : 'Add a facility'),
    h('form', { onsubmit: act(async el => {
      const name = val(el, 'name'), id = f?.id || slug(name), n = k => Number(val(el, k)), open = toMin(val(el, 'open')), close = toMin(val(el, 'close')) || 1440;
      if (!id) throw new Error('Use English letters in the name.');
      if (!f && facilities.some(x => x.id === id)) throw new Error('There is already a facility with that name.');
      if (open + n('slot') > close) throw new Error('The closing time must be after the opening time.');
      await setDoc(doc(db, 'facilities', id), { name, note: val(el, 'note'), active: el.elements.active.checked, thing: el.elements.thing.checked, open, close, slot: n('slot'), capacity: n('capacity'), perFlat: n('perFlat'), daysAhead: n('daysAhead') });
      toast(`${name} saved`);
    }) }, h('div.fields',
      field('Name', h('input', { name: 'name', required: true, maxLength: 40, value: f?.name || '' })),
      field('Opens', h('input', { name: 'open', type: 'time', required: true, value: hhmm(f?.open ?? 360) })),
      field('Closes', h('input', { name: 'close', type: 'time', required: true, value: hhmm((f?.close ?? 1320) % 1440) })),
      field('Minutes per booking', num('slot', f?.slot ?? 60, 15, 720)), field('Flats at the same time', num('capacity', f?.capacity ?? 1, 1, 50)),
      field('Bookings per flat per day', num('perFlat', f?.perFlat ?? 1, 1, 24)), field('Days ahead', num('daysAhead', f?.daysAhead ?? 7, 1, 60))),
      field('Rules shown to residents', h('textarea', { name: 'note', rows: 2, maxLength: 500, value: f?.note || '' })),
      h('label.check', h('input', { name: 'active', type: 'checkbox', checked: f?.active ?? true }), 'Open for booking'),
      h('label.check', h('input', { name: 'thing', type: 'checkbox', checked: f?.thing ?? false }), h('span', 'This is a thing, not a place ', h('small', '(like a ladder: it can be booked, but visitors cannot visit it)'))),
      h('button.primary', { type: 'submit' }, 'Save')));
}
