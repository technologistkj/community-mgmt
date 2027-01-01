// Opens the published site and presses "Sign in with Google", stopping at Google's own page.
import puppeteer from 'puppeteer-core'; import { settings } from '../tools/configure.mjs';
const b = await puppeteer.launch({ executablePath: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
const p = await b.newPage(), errs = []; await p.setViewport({ width: 390, height: 844, isMobile: true, deviceScaleFactor: 2 });
p.on('console', m => m.type() === 'error' && errs.push(m.text())); p.on('pageerror', e => errs.push(e.message));
await p.goto(settings().site + '/', { waitUntil: 'networkidle2', timeout: 30000 });
await p.waitForSelector('.welcome .primary', { timeout: 10000 }); await p.waitForFunction(() => [...document.images].every(i => i.complete && i.naturalWidth), { timeout: 15000 }); await p.screenshot({ path: 'test/shots/live.png' });
const pop = new Promise(r => p.once('popup', r)); await p.click('.welcome .primary');
const w = await Promise.race([pop, new Promise(r => setTimeout(() => r(null), 15000))]);
for (let i = 0; w && i < 30 && !w.isClosed() && !w.url().includes('accounts.google.com'); i++) await new Promise(r => setTimeout(r, 500));
console.log('popup:', w ? (w.isClosed() ? 'closed' : w.url().split('?')[0]) : 'none');
if (w && !w.isClosed()) { await new Promise(r => setTimeout(r, 2500)); console.log((await w.evaluate(() => document.body.innerText)).slice(0, 300)); }
console.log('toast:', await p.$eval('#toast', e => e.textContent), '| errors:', errs); await b.close();
