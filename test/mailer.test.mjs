// Runs the real Apps Script file against the Firestore emulator, with Google's services stood in for.
import test from 'node:test'; import a from 'node:assert/strict'; import vm from 'node:vm'; import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { randomUUID } from 'node:crypto';
const mails = [];
const ctx = vm.createContext({ Date, JSON, Error, encodeURIComponent, parseInt,
  ScriptApp: { getOAuthToken: () => 'owner' }, MailApp: { sendEmail: (...m) => mails.push(m) }, Utilities: { getUuid: randomUUID, formatDate: d => d.toISOString() },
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
