// Runs the real Apps Script file against the Firestore emulator, with Google's services stood in for.
import test from 'node:test'; import a from 'node:assert/strict'; import vm from 'node:vm'; import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { randomUUID } from 'node:crypto';
const mails = [], props = {}, triggers = [];
const ctx = vm.createContext({ Date, JSON, Error, encodeURIComponent, parseInt,
  PropertiesService: { getScriptProperties: () => ({ getProperty: k => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) }, LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }) },
  ScriptApp: { getOAuthToken: () => 'owner', getProjectTriggers: () => [], newTrigger: f => ({ timeBased: () => ({ everyHours: () => ({ create: () => triggers.push(f) }), everyMinutes: n => ({ create: () => triggers.push(f + n) }) }) }) }, MailApp: { sendEmail: (...m) => mails.push(m) }, Utilities: { getUuid: randomUUID, formatDate: d => d.toISOString() },
  UrlFetchApp: { fetch: (u, o) => { const out = execFileSync('curl', ['-s', '-w', '\n%{http_code}', '-X', o.method.toUpperCase(), '-H', `Authorization: ${o.headers.Authorization}`, '-H', 'Content-Type: application/json',
    ...(o.payload ? ['-d', o.payload] : []), u.replace('https://firestore.googleapis.com', 'http://127.0.0.1:8080')]).toString(), i = out.lastIndexOf('\n');
    return { getResponseCode: () => +out.slice(i + 1), getContentText: () => out.slice(0, i) }; } } });
vm.runInContext(fs.readFileSync('build/test/Code.gs', 'utf8'), ctx);
const set = (token, ms, auto, mailed) => vm.runInContext(`call('patch', DOC, {fields:{token:{stringValue:'${token}'},expiresAt:{timestampValue:'${new Date(Date.now() + ms).toISOString()}'},auto:{booleanValue:${auto}},mailed:{booleanValue:${mailed}}}})`, ctx);
const now = () => vm.runInContext(`call('get', DOC).fields`, ctx), tick = () => vm.runInContext('hourly()', ctx);
test('the weekly code', () => {
  tick(); a.equal(mails.length, 1); const first = now().token.stringValue; a.match(first, /^SPRINGWOODS-[A-Z2-9]{6}$/); a.ok(mails[0][2].includes(first)); a.equal(mails[0][0], 'first.admin@example.com');
  tick(); a.equal(mails.length, 1, 'emailed twice'); a.equal(now().token.stringValue, first);
  set('MINE@1234', 1e6, false, false); tick(); a.equal(mails.length, 1, 'an administrator’s own code needs no email'); a.equal(now().token.stringValue, 'MINE@1234');
  set('MINE@1234', -1000, false, false); tick(); a.equal(mails.length, 2); a.notEqual(now().token.stringValue, 'MINE@1234'); a.ok(Date.parse(now().expiresAt.timestampValue) - Date.now() > 6.99 * 864e5);
  set('SPRINGWOODS-PAGE22', 1e6, true, false); tick(); a.equal(mails.length, 3); a.ok(mails[2][2].includes('SPRINGWOODS-PAGE22')); // made by the Manage page
  const old = vm.runInContext(`call('get', DOC)`, ctx); set('RACE@1234', 1e6, false, false); ctx.old = old; a.equal(vm.runInContext(`save(old,'LOSER',Date.now(),false)`, ctx), null); a.equal(now().token.stringValue, 'RACE@1234');
});

test('emails about complaints', () => {
  const B = 'http://127.0.0.1:8080/v1/projects/demo-mailer/databases/(default)/documents/';
  const put = (path, ago, f) => { const fields = { at: { timestampValue: new Date(Date.now() - ago).toISOString() } }; for (const [k, v] of Object.entries(f)) fields[k] = typeof v === 'boolean' ? { booleanValue: v } : { stringValue: v };
    const r = execFileSync('curl', ['-s', '-X', 'PATCH', '-H', 'Authorization: Bearer owner', '-H', 'Content-Type: application/json', '-d', JSON.stringify({ fields }), B + path]).toString(); a.ok(!r.includes('"error"'), r); };
  const look = () => { mails.length = 0; vm.runInContext('complaints()', ctx); return mails.map(m => m[1]); }, back = ms => { props.complaintsSeen = new Date(Date.now() - ms).toISOString(); };
  const T = { title: 'Water leaking', body: 'Near the lift', category: 'Plumbing', place: 'Common area', flat: '304', byName: 'Asha', status: 'open' }, N = { text: 'Any news?', status: '', byName: 'Asha', admin: false };
  put('tickets/old', 3 * 864e5, { ...T, title: 'Old one' }); put('tickets/t1', 60000, T);
  a.deepEqual(look(), ['New complaint, flat 304: Water leaking']); a.equal(mails[0][0], 'first.admin@example.com'); a.ok(mails[0][2].includes('Near the lift') && mails[0][2].includes('https://example.com/#/complaints/t1'));
  a.deepEqual(look(), [], 'sent twice');
  back(50000); put('tickets/t1/notes/a', 40000, N); put('tickets/t1/notes/b', 39000, { ...N, text: 'Coming at 4', admin: true }); put('tickets/t1/notes/c', 38000, { ...N, text: '', status: 'done' });
  a.deepEqual(look(), ['Reply, flat 304: Water leaking']); a.ok(mails[0][2].includes('Asha wrote:\nAny news?') && !mails[0][2].includes('Coming at 4'));
  back(35000); put('tickets/t1/notes/d', 30000, { ...N, text: '', status: 'open' }); put('tickets/t1/notes/e', 29000, { ...N, text: 'Still leaking' });
  a.deepEqual(look(), ['Opened again, flat 304: Water leaking']); a.ok(mails[0][2].includes('opened this again') && mails[0][2].includes('Still leaking')); // one email for both
  back(25000); put('tickets/gone/notes/x', 20000, N); a.deepEqual(look(), [], 'a deleted complaint');
  back(18000); put('tickets/t2', 15000, { ...T, title: 'Lift stuck' }); const seen = props.complaintsSeen, real = ctx.MailApp; ctx.MailApp = { sendEmail() { throw new Error('mail limit'); } };
  a.throws(() => vm.runInContext('complaints()', ctx)); a.equal(props.complaintsSeen, seen); ctx.MailApp = real; a.deepEqual(look(), ['New complaint, flat 304: Lift stuck'], 'a failed email was lost');
  put('tickets/t3', 1000, { ...T, title: 'Just now' }); a.deepEqual(look(), []); // too fresh: next time
  mails.length = 0; vm.runInContext('setup()', ctx); a.deepEqual(triggers, ['hourly', 'complaints5']); a.ok(mails.at(-1)[1].includes('switched on'));
});
