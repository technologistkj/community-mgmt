import test from 'node:test'; import fs from 'node:fs';
import { initializeTestEnvironment, assertFails as no, assertSucceeds as yes } from '@firebase/rules-unit-testing';
import { doc, setDoc, getDoc, getDocs, updateDoc, deleteDoc, writeBatch, collection, query, where, orderBy, limit, serverTimestamp, Timestamp } from 'firebase/firestore';
import { dayOf, addDays } from '../public/lib.js';
const env = await initializeTestEnvironment({ projectId: 'demo-rules', firestore: { host: '127.0.0.1', port: 8080, rules: fs.readFileSync('build/test/firestore.rules', 'utf8') } });
await env.clearFirestore();
const as = (e, v = true) => env.authenticatedContext(e, { email: e, email_verified: v }).firestore();
const A = as('a@x.com'), B = as('b@x.com'), A2 = as('a2@x.com'), G = as('guard@x.com'), M = as('admin@x.com'), X = as('stranger@x.com'), O = as('first.admin@example.com'), N = env.unauthenticatedContext().firestore();
const mem = (flat, role = 'resident') => ({ name: 'N', flat, role, addedAt: Timestamp.now() });
const day = addDays(dayOf(), 1);
await env.withSecurityRulesDisabled(async c => { const d = c.firestore();
  for (const [e, f, r] of [['a@x.com', '101'], ['a2@x.com', '101'], ['b@x.com', '102'], ['guard@x.com', '', 'security'], ['admin@x.com', '', 'admin']]) await setDoc(doc(d, 'members', e), mem(f, r));
  await setDoc(doc(d, 'facilities/ladder'), { name: 'Ladder', note: '', active: true, open: 420, close: 1260, slot: 60, capacity: 1, perFlat: 1, daysAhead: 7 });
  await setDoc(doc(d, 'facilities/gym'), { name: 'Gym', note: '', active: true, open: 300, close: 1320, slot: 60, capacity: 2, perFlat: 2, daysAhead: 7 });
  await setDoc(doc(d, 'facilities/shut'), { name: 'Shut', note: '', active: false, open: 300, close: 1320, slot: 60, capacity: 2, perFlat: 2, daysAhead: 7 });
  await setDoc(doc(d, 'visits/v1'), { kind: 'flat', target: '101', name: 'V', inAt: Timestamp.now(), outAt: null, by: 'guard@x.com' });
  await setDoc(doc(d, 'visits/v2'), { kind: 'common', target: 'Gym', name: 'W', inAt: Timestamp.now(), outAt: null, by: 'guard@x.com' });
  await setDoc(doc(d, 'posts/p'), { title: 't', body: '' }); });
const bk = (db, by, flat, o = {}, claim = {}) => { const b = { facility: 'ladder', date: day, start: 420, seat: 0, n: 0, flat, by, name: 'N', ...o }, id = `${b.facility}_${b.date}_${b.start}_${b.seat}`;
  const w = writeBatch(db); w.set(doc(db, 'bookings', id), b); if (claim) w.set(doc(db, 'claims', `${b.facility}_${b.date}_${flat}_${b.n}`), { booking: id, flat, ...claim }); return w.commit(); };
const unbk = (db, flat, o = {}) => { const b = { facility: 'ladder', date: day, start: 420, seat: 0, n: 0, ...o }, w = writeBatch(db);
  w.delete(doc(db, 'bookings', `${b.facility}_${b.date}_${b.start}_${b.seat}`)); w.delete(doc(db, 'claims', `${b.facility}_${b.date}_${flat}_${b.n}`)); return w.commit(); };

test('strangers see nothing', async () => { for (const d of [X, N, as('a@x.com', false)]) for (const p of ['members/b@x.com', 'facilities/gym', 'visits/v2', 'posts/p', 'posts/p/chunks/0']) await no(getDoc(doc(d, p))); });
test('access requests', async () => {
  const r = { name: 'S', flat: '203', at: serverTimestamp() };
  await yes(setDoc(doc(X, 'requests/stranger@x.com'), r)); await no(setDoc(doc(X, 'requests/other@x.com'), r)); await no(setDoc(doc(X, 'requests/stranger@x.com'), { ...r, flat: '999' }));
  await no(setDoc(doc(X, 'members/stranger@x.com'), mem('203'))); await no(setDoc(doc(A, 'members/a@x.com'), mem('101', 'admin'))); await no(getDocs(collection(A, 'members')));
  await yes(setDoc(doc(M, 'members/stranger@x.com'), mem('203'))); await yes(deleteDoc(doc(M, 'members/stranger@x.com')));
  await yes(setDoc(doc(O, 'members/first.admin@example.com'), mem('', 'admin'))); });
test('self-registration', async () => {
  const S = as('s@x.com'), j = (o = {}) => ({ name: 'S', flat: '203', role: 'resident', addedAt: serverTimestamp(), code: 'GOOD@1234', ...o }), me = d => doc(d, 'members/s@x.com');
  const set = (ms, token = 'GOOD@1234') => ({ token, auto: false, mailed: false, expiresAt: Timestamp.fromMillis(Date.now() + ms) }), R = d => doc(d, 'settings/registration');
  await no(setDoc(me(S), j())); // no code exists yet
  await yes(setDoc(R(M), set(6e8))); await no(setDoc(R(M), set(30 * 864e5))); await no(setDoc(R(M), set(6e8, 'x'))); for (const d of [A, G, S, N]) { await no(getDoc(R(d))); await no(setDoc(R(d), set(6e8))); }
  await no(setDoc(me(S), j({ code: 'WRONG@123' }))); await no(setDoc(me(S), j({ role: 'admin' }))); await no(setDoc(me(S), j({ role: 'security' }))); await no(setDoc(me(S), j({ flat: '' }))); await no(setDoc(doc(S, 'members/z@x.com'), j()));
  const { code, ...bare } = j(); await no(setDoc(me(S), bare)); await no(setDoc(me(as('s@x.com', false)), j()));
  await yes(setDoc(R(M), set(-1000))); await no(setDoc(me(S), j())); await yes(setDoc(R(M), set(6e8))); await yes(setDoc(me(S), j()));
  await no(setDoc(me(S), j({ flat: '101' }))); await no(updateDoc(me(S), { role: 'admin' })); }); // once in, nothing can be changed
test('booking', async () => {
  await yes(bk(A, 'a@x.com', '101')); await no(bk(B, 'b@x.com', '102')); // same slot
  await no(bk(A, 'a@x.com', '101', { start: 480 })); await no(bk(A2, 'a2@x.com', '101', { start: 480 })); // flat's limit
  await no(bk(A, 'a@x.com', '101', { start: 480, n: 1 })); await no(bk(B, 'b@x.com', '102', { start: 480 }, null)); // over limit, no claim
  await no(bk(B, 'b@x.com', '101', { start: 540, facility: 'gym' })); await no(bk(B, 'a@x.com', '102', { start: 540 })); // someone else's flat or name
  await no(bk(B, 'b@x.com', '102', { start: 435 })); await no(bk(B, 'b@x.com', '102', { start: 1260 })); await no(bk(B, 'b@x.com', '102', { start: 480, seat: 1 }));
  await no(bk(B, 'b@x.com', '102', { date: addDays(dayOf(), -1) })); await no(bk(B, 'b@x.com', '102', { date: addDays(dayOf(), 9) })); await no(bk(B, 'b@x.com', '102', { facility: 'shut' }));
  await no(bk(G, 'guard@x.com', '')); });
test('cancelling', async () => {
  await no(unbk(B, '101')); await no(deleteDoc(doc(A, 'bookings', `ladder_${day}_420_0`))); await no(deleteDoc(doc(A, 'claims', `ladder_${day}_101_0`)));
  await yes(unbk(A2, '101')); await yes(bk(B, 'b@x.com', '102')); await yes(unbk(M, '102')); });
test('a race for the last place has one winner', async () => {
  const r = await Promise.allSettled([bk(A, 'a@x.com', '101', { start: 600 }), bk(B, 'b@x.com', '102', { start: 600 })]);
  if (r.filter(x => x.status === 'fulfilled').length !== 1) throw new Error(JSON.stringify(r)); });
const V = (o = {}) => ({ kind: 'flat', target: '101', name: 'V', phone: '', purpose: '', vehicle: '', inAt: serverTimestamp(), outAt: null, by: 'a@x.com', byName: 'N', ...o });
test('visitors', async () => {
  const q = (d, ...w) => getDocs(query(collection(d, 'visits'), ...w, orderBy('inAt', 'desc'), limit(5)));
  await yes(q(A, where('target', '==', '101'))); await yes(q(A, where('kind', '==', 'common'))); await no(q(B, where('target', '==', '101'))); await no(q(B)); await yes(q(G)); await yes(q(M)); await no(getDoc(doc(B, 'visits/v1')));
  await no(setDoc(doc(A, 'visits/n1'), V())); await yes(setDoc(doc(G, 'visits/n1'), V({ by: 'guard@x.com' }))); await no(setDoc(doc(A, 'visits/n2'), V({ target: '102' }))); await no(setDoc(doc(A, 'visits/n3'), V({ kind: 'common', target: '102' })));
  await no(setDoc(doc(A, 'visits/n4'), V({ kind: 'common', target: 'Gym' }))); await no(setDoc(doc(G, 'visits/n8'), V({ kind: 'common', target: '102', by: 'guard@x.com' }))); await yes(setDoc(doc(G, 'visits/n5'), V({ target: '304', by: 'guard@x.com' })));
  await no(setDoc(doc(G, 'visits/n6'), V({ by: 'guard@x.com', inAt: Timestamp.fromMillis(1) }))); await no(setDoc(doc(G, 'visits/n7'), V({ by: 'b@x.com' })));
  await no(updateDoc(doc(B, 'visits/v1'), { outAt: serverTimestamp() })); await no(updateDoc(doc(A, 'visits/v1'), { name: 'Z' })); await no(updateDoc(doc(A, 'visits/v1'), { outAt: serverTimestamp() })); await yes(updateDoc(doc(G, 'visits/v1'), { outAt: serverTimestamp() }));
  await no(updateDoc(doc(G, 'visits/v1'), { outAt: serverTimestamp() })); await no(deleteDoc(doc(G, 'visits/v1'))); await yes(deleteDoc(doc(M, 'visits/v1'))); });
test('visitors approved in advance', async () => {
  const e = (o = {}) => ({ kind: 'flat', target: '101', name: 'V', phone: '', purpose: '', vehicle: '', day, at: serverTimestamp(), by: 'a@x.com', byName: 'N, 101', ...o }), E = (d, i = 'e1') => doc(d, 'expected', i);
  await no(setDoc(E(A), e({ target: '102' }))); await no(setDoc(E(A), e({ kind: 'common', target: 'Gym' }))); await no(setDoc(E(A), e({ by: 'b@x.com' }))); await no(setDoc(E(X), e({ by: 'stranger@x.com' }))); await no(setDoc(E(A), e({ day: 'soon' }))); await no(setDoc(E(G), e({ by: 'guard@x.com' })));
  await yes(setDoc(E(A), e())); await yes(setDoc(E(M, 'e2'), e({ kind: 'common', target: 'Gym', by: 'admin@x.com' })));
  await yes(getDocs(query(collection(A, 'expected'), where('target', '==', '101')))); await no(getDocs(query(collection(B, 'expected'), where('target', '==', '101')))); await no(getDocs(collection(A, 'expected')));
  await yes(getDocs(query(collection(G, 'expected'), where('day', '>=', dayOf()), orderBy('day')))); await no(updateDoc(E(A), { name: 'X' })); await no(deleteDoc(E(B)));
  const w = writeBatch(G); w.delete(E(G)); w.set(doc(G, 'visits/arr'), V({ by: 'guard@x.com', approvedBy: 'N, 101' })); await yes(w.commit()); });
test('tickets', async () => {
  const t = (o = {}) => ({ title: 'Leak', body: '', category: 'Plumbing', place: 'Flat 101', flat: '101', by: 'a@x.com', byName: 'N', status: 'open', at: serverTimestamp(), changedAt: serverTimestamp(), ...o });
  const n = (o = {}) => ({ text: 'hi', status: '', by: 'a@x.com', byName: 'N', admin: false, at: serverTimestamp(), ...o }), T = (d, p = '') => doc(d, 'tickets/t1' + p), ch = s => ({ status: s, changedAt: serverTimestamp() });
  const list = (d, ...w) => getDocs(query(collection(d, 'tickets'), ...w, where('status', 'in', ['open', 'progress']), orderBy('changedAt', 'desc'), limit(5)));
  await no(setDoc(T(A), t({ flat: '102' }))); await no(setDoc(T(A), t({ by: 'b@x.com' }))); await no(setDoc(T(A), t({ status: 'done' }))); await no(setDoc(T(G), t({ flat: '', by: 'guard@x.com' }))); await no(setDoc(T(X), t({ by: 'stranger@x.com' })));
  await yes(setDoc(T(A), t()));
  for (const d of [A, A2, M, O]) await yes(getDoc(T(d))); for (const d of [B, G, X, N]) await no(getDoc(T(d)));
  await yes(list(A, where('flat', '==', '101'))); await no(list(A)); await no(list(B, where('flat', '==', '101'))); await yes(list(M));
  await no(updateDoc(T(A), ch('progress'))); await no(updateDoc(T(B), ch('done'))); await no(updateDoc(T(M), { ...ch('done'), title: 'x' })); await yes(updateDoc(T(M), ch('progress'))); await yes(updateDoc(T(A), ch('progress'))); await yes(updateDoc(T(A), ch('done'))); await yes(updateDoc(T(A2), ch('open')));
  await yes(setDoc(T(A, '/notes/1'), n())); await no(setDoc(T(A, '/notes/2'), n({ admin: true }))); await no(setDoc(T(B, '/notes/3'), n({ by: 'b@x.com' }))); await no(setDoc(T(A, '/notes/4'), n({ text: '' })));
  await yes(setDoc(T(M, '/notes/5'), n({ by: 'admin@x.com', admin: true }))); await yes(getDocs(collection(A, 'tickets/t1/notes'))); await no(getDocs(collection(B, 'tickets/t1/notes'))); await no(updateDoc(T(A, '/notes/1'), { text: 'x' }));
  await no(deleteDoc(T(A))); await yes(deleteDoc(T(M))); });
test('posts and facilities', async () => {
  const p = { title: 'T', body: 'b', video: null, at: serverTimestamp(), byName: 'N' };
  await yes(getDoc(doc(A, 'posts/p'))); for (const d of [A, G]) { await no(setDoc(doc(d, 'posts/q'), p)); await no(updateDoc(doc(d, 'facilities/gym'), { capacity: 9 })); }
  await yes(setDoc(doc(M, 'posts/q'), p)); await yes(updateDoc(doc(M, 'facilities/gym'), { capacity: 9 })); await no(updateDoc(doc(M, 'facilities/gym'), { capacity: 0 })); await yes(updateDoc(doc(M, 'facilities/ladder'), { thing: true })); await no(updateDoc(doc(M, 'facilities/ladder'), { thing: 'yes' })); });
test.after(() => env.cleanup());
