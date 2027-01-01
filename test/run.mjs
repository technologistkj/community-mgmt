// npm test: starts the emulators, then runs the unit, rules and browser tests. Needs Java 21 and Chrome; no Firebase account.
import fs from 'node:fs'; import { spawnSync } from 'node:child_process';
import { configure } from '../tools/configure.mjs';
configure({ adminEmail: 'first.admin@example.com', project: 'demo-mailer', site: 'https://example.com' }, 'build/test');
const c = JSON.parse(fs.readFileSync('firebase.json')); c.firestore.rules = 'build/test/firestore.rules';
const h = c.hosting.headers[0].headers[0]; h.value = h.value.replace("connect-src 'self'", "connect-src 'self' http://127.0.0.1:9099 http://127.0.0.1:8080").replace("frame-src 'self'", "frame-src 'self' http://127.0.0.1:9099");
c.emulators = { auth: { port: 9099 }, firestore: { port: 8080 }, hosting: { port: 5055 }, ui: { enabled: false }, singleProjectMode: false };
fs.writeFileSync('firebase.emu.json', JSON.stringify(c));
const inner = process.argv[2] || 'node --test test/lib.test.mjs test/rules.test.mjs test/mailer.test.mjs test/browser.test.mjs';
process.exit(spawnSync('npx', ['firebase', 'emulators:exec', '--project', 'demo-springwoods', '--config', 'firebase.emu.json', `"${inner}"`], { stdio: 'inherit', shell: true }).status ?? 1);
