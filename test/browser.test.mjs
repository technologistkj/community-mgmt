import test from 'node:test'; import a from 'node:assert/strict'; import puppeteer from 'puppeteer-core';
const SAMPLE = process.env.SAMPLE || 'test/sample.mp4', URL_ = 'http://127.0.0.1:5055/';
const exe = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
test('the whole journey', { timeout: 90000 }, async () => {
  const br = await puppeteer.launch({ executablePath: exe, headless: true, args: ['--no-sandbox'] }), errs = [];
  const open = async (email, mobile) => { const c = await br.createBrowserContext(), p = await c.newPage(); p.setDefaultTimeout(12000);
    await p.setViewport(mobile ? { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : { width: 1280, height: 850 });
    p.on('pageerror', e => errs.push(`${email}: ${e.message}`)); p.on('console', m => m.type() === 'error' && !/net::ERR_CONNECTION_TIMED_OUT/.test(m.text()) && !(m.text().includes('net::ERR_') && !m.location().url?.startsWith('http://127.0.0.1')) && errs.push(`${email}: ${m.text()} ${m.location().url || ''}`));
    await p.goto(URL_); await p.waitForFunction('window.testSignIn'); await p.waitForSelector('.welcome .primary'); 
    if (email) await p.evaluate(e => window.testSignIn(e), email); return p; };
  const has = (p, t) => p.waitForFunction(t => document.body.innerText.includes(t), {}, t).catch(async e => { throw new Error(`"${t}" not seen. Page: ${(await p.evaluate(() => document.body.innerText)).slice(0, 600)} ERR ${errs.join('|')}`); });
  const click = async (p, t, sel = 'button,a') => { const ok = await p.waitForFunction((t, s) => { const e = [...document.querySelectorAll(s)].find(x => x.innerText.trim() === t && !x.disabled); if (e) { e.click(); return true; } }, {}, t, sel); return ok; };
  const fill = (p, o, form = 'form') => p.evaluate((o, s) => { const f = document.querySelector(s); for (const [k, v] of Object.entries(o)) f.elements[k].value = v; }, o, form);
  const go = (p, h) => p.evaluate(h => { location.hash = h; }, h);
  const shot = async (p, n, full) => { await new Promise(r => setTimeout(r, 350)); 
    a.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${n} scrolls sideways`);
    a.doesNotMatch(await p.evaluate(() => document.body.innerText), /\b(false|undefined|null|NaN)\b|\[object/, `${n} prints a stray value`);
    await p.screenshot({ path: `test/shots/${n}.png`, fullPage: !!full }); };
  try {
    const anon = await open(null, true); await shot(anon, '1-signin-phone'); const anonD = await open(null); await shot(anonD, '1-signin');
    const admin = await open('first.admin@example.com'), res = await open('asha@example.com', true);
    await has(admin, 'Hello, first.admin'); // no form, no flat
    await has(res, 'not on the residents'); await fill(res, { name: 'Asha Rao', flat: '304' }); await click(res, 'Continue'); await has(res, 'request for flat 304');
    await go(admin, '#/manage'); await has(admin, 'Asha Rao, flat 304'); await shot(admin, '2-manage', true); await click(admin, 'Approve');
    await has(res, 'Hello, Asha'); // opens by itself
    a.ok(!(await admin.evaluate(() => document.body.innerText)).includes('Minutes per booking')); await go(admin, '#/manage/code');
    await admin.waitForFunction(() => /SPRINGWOODS-[A-Z2-9]{6}/.test(document.querySelector('.code')?.textContent)); // made by itself
    await fill(admin, { token: 'testcode@0000' }, '.setcode'); await click(admin, 'Set code'); await has(admin, 'Set by an administrator'); await shot(admin, '2-code', true); await go(admin, '#/manage'); await has(admin, 'Add a person');
    const self = await open('ravi@example.com', true); await has(self, 'not on the residents'); await fill(self, { name: 'Ravi', flat: '406', code: 'nope@0000' }); await shot(self, '1-register-phone', true); await click(self, 'Continue'); await has(self, 'That code is not right');
    await fill(self, { code: 'testcode@0000' }); await click(self, 'Continue'); await has(self, 'Hello, Ravi'); await has(admin, 'joined with the code');
    // he chose the wrong flat; an administrator puts it right and his page follows
    await admin.evaluate(() => [...[...document.querySelectorAll('.item')].find(x => x.innerText.includes('ravi@')).querySelectorAll('button')].find(b => b.textContent === 'Change').click());
    await has(admin, 'Change ravi@example.com'); await fill(admin, { flat: '405' }, 'form.panel'); await click(admin, 'Save', 'form.panel button'); await has(self, 'Flat 405’s bookings');
    a.ok(!(await res.evaluate(() => document.body.innerText)).includes('Manage'));
    await go(res, '#/book/ladder'); await has(res, 'Open 7:00 am'); await click(res, 'Tomorrow'); await click(res, 'Book', '.slot button'); await has(res, 'Yours'); await shot(res, '3-ladder-phone');
    await go(admin, '#/book/ladder'); await click(admin, 'Tomorrow'); await has(admin, 'Flat 304');
    await has(admin, 'Your account has no flat');
    await go(admin, '#/manage'); await click(admin, 'Add a person'); await fill(admin, { email: 'owner201@example.com', name: 'Sree', flat: '201', role: 'resident' }, 'form.panel'); await click(admin, 'Save', 'form.panel button'); await has(admin, 'owner201@example.com');
    const two = await open('owner201@example.com'); await has(two, 'Hello, Sree'); await go(two, '#/book/gym'); await click(two, 'Tomorrow'); await has(two, 'one flat or family at a time'); await click(two, 'Book', '.slot button'); await has(two, 'Yours'); await has(two, 'Each flat can book once a day'); await has(two, 'Flat 201 has its booking for this day'); a.equal(await two.$$eval('.slot .soft', b => b.length), 0, 'a second gym booking is offered'); await shot(two, '3-gym'); await go(res, '#/book/gym'); await click(res, 'Tomorrow'); await has(res, 'Flat 201'); // taken for everybody else
   
    await go(admin, '#/manage'); await click(admin, 'Add a person'); await fill(admin, { email: 'Guard@example.com', name: 'Ramesh', flat: '', role: 'security' }, 'form.panel'); await click(admin, 'Save', 'form.panel button'); await has(admin, 'guard@example.com');
    const guard = await open('guard@example.com', true); await has(guard, 'Hello, Ramesh'); await go(guard, '#/visitors'); await click(guard, 'Sign a visitor in'); await guard.waitForSelector('form.panel');
    for (const v of [{ name: 'Kiran Kumar', target: '304', purpose: 'Delivery', phone: '9800000001', vehicle: 'ka01ab1234' }, { name: 'Treadmill service', target: 'Gym', purpose: 'Facility maintenance' }, { name: 'Meena', target: '102', purpose: 'Guest' }]) { await fill(guard, v); await click(guard, 'Sign in', 'form button'); await has(guard, `${v.name} is signed in`); await guard.waitForFunction(n => [...document.querySelectorAll('.visit strong')].some(x => x.textContent === n), {}, v.name); }
    await shot(guard, '4-visitors-guard-phone', true);
    a.ok(!(await guard.evaluate(() => document.body.innerText)).includes('Pre-approve a visitor'));
    await go(res, '#/home'); await click(res, 'Pre-approve a visitor'); await has(res, 'Coming on'); await fill(res, { name: 'Uncle Mohan', purpose: 'Guest', phone: '9800000002' }); await shot(res, 'b-approve-phone', true); await click(res, 'Approve'); await has(res, 'Uncle Mohan');
    await has(guard, 'Expected'); await has(guard, 'Approved by Asha Rao, 304'); await shot(guard, 'b-gate-phone'); await click(guard, 'Arrived'); await has(guard, 'Uncle Mohan has arrived');
    await res.waitForFunction(() => !document.body.innerText.includes('Expected') && document.body.innerText.includes('Uncle Mohan')); await shot(res, 'b-visitors-phone');
    await guard.evaluate(() => [...[...document.querySelectorAll('.visit')].find(x => x.innerText.includes('Uncle Mohan')).querySelectorAll('button')].at(-1).click()); await has(res, 'Out Today');
    await go(res, '#/visitors'); await has(res, 'Kiran Kumar'); a.ok(!(await res.evaluate(() => document.querySelector('main').innerText)).includes('Treadmill service'), 'a resident starts with more than the own flat');
    const choices = (p, sel) => p.$$eval(sel + ' option', o => o.map(x => x.textContent)); a.ok(!(await choices(res, '.inline select')).includes('Ladder')); a.ok((await choices(res, '.inline select')).includes('Gym')); a.ok(!(await choices(guard, 'form.panel select')).includes('Ladder'), 'a visitor can visit the ladder');
    await go(res, '#/visitors/common'); await has(res, 'Treadmill service'); await go(res, '#/visitors'); await has(res, 'Kiran Kumar'); a.ok(!(await res.evaluate(() => document.body.innerText)).includes('Meena'), 'a resident saw another flat’s visitor');
    a.ok(!/Mark out|Arrived|Sign a visitor in/.test(await res.evaluate(() => document.body.innerText)), 'a resident is offered the gate’s work');
    await guard.evaluate(() => [...[...document.querySelectorAll('.visit')].find(x => x.innerText.includes('Kiran Kumar')).querySelectorAll('button')].at(-1).click()); await res.waitForFunction(() => document.body.innerText.split('Out Today').length === 3);
    await go(admin, '#/visitors/Gym'); await has(admin, 'Treadmill service'); await shot(admin, '4-visitors-admin');
    await go(admin, '#/info/new'); await has(admin, 'Or a video file'); await fill(admin, { title: 'How to use the treadmill', body: 'Watch this before your first session.\nManual: https://example.com/manual.' });
    await (await admin.$('input[type=file]')).uploadFile(SAMPLE); await click(admin, 'Post'); await admin.waitForSelector('.over', { timeout: 40000 });
    await go(res, '#/info'); await has(res, 'How to use the treadmill'); await shot(res, '5-info-phone'); await res.evaluate(() => document.querySelector('.post').click());
    await res.waitForSelector('.over'); await shot(res, '6-video-phone');
    const parts = () => res.evaluate(async () => (await (await caches.open('videos')).keys()).length), film = f => res.waitForFunction(f);
    a.equal(await parts(), 0, 'the film was fetched before anybody pressed Play');
    await res.click('.over'); await film(() => { const v = document.querySelector('video'); return v.currentTime > 1 && v.videoWidth > 0; });
    a.ok(await res.evaluate(() => document.querySelector('video').currentSrc.includes('/video/')), 'it fell back to downloading the whole film');
    console.log('pieces fetched after one second of watching:', await parts());
    await res.evaluate(() => { const v = document.querySelector('video'); v.currentTime = v.duration * .8; }); await film(() => { const v = document.querySelector('video'); return !v.seeking && v.currentTime > v.duration * .8 && v.readyState >= 2; }); await shot(res, '6-video-playing-phone');
    console.log('pieces after skipping ahead:', await parts(), 'largest piece shared by both:', await res.evaluate(() => document.querySelector('video').duration));
    // watched again: every piece already here, so the page is not asked for any
    if (!process.env.SAMPLE) { await go(res, '#/info'); await has(res, 'Information centre'); await res.waitForSelector('.post'); await res.evaluate(() => { window.asked = 0; navigator.serviceWorker.addEventListener('message', () => window.asked++); document.querySelector('.post').click(); });
      await res.waitForSelector('.over'); await res.click('.over'); await film(() => document.querySelector('video')?.currentTime > 1); a.equal(await res.evaluate(() => window.asked), 0, 'a second viewing used the allowance'); }
    await go(res, '#/complaints/new'); await has(res, 'What is the complaint'); a.ok((await choices(res, '[name=place]')).includes('Ladder')); await fill(res, { title: 'Water leaking near the lift', category: 'Plumbing', place: 'Common area', body: 'Since this morning.' }); await shot(res, 'a-ticket-new-phone', true); await click(res, 'Register'); await has(res, 'Since this morning.');
    await go(admin, '#/complaints'); await has(admin, 'Flat 304 · Plumbing'); await shot(admin, 'a-tickets'); await admin.evaluate(() => document.querySelector('.ticket').click());
    await click(admin, 'Start work'); await has(res, 'Being worked on'); await fill(admin, { text: 'The plumber comes at 4 pm.' }, 'main form'); await click(admin, 'Send reply'); await has(res, 'The plumber comes at 4 pm.');
    await fill(res, { text: 'Thank you.' }, 'main form'); await click(res, 'Send reply'); await has(admin, 'Thank you.'); await shot(admin, 'a-ticket'); await shot(res, 'a-ticket-phone', true);
    await go(two, '#/complaints'); await has(two, 'No open complaints'); const at = await res.evaluate(() => location.hash); await go(two, at); await has(two, 'belongs to another flat');
    await go(res, '#/home'); await has(res, 'Ladder'); await has(res, 'Water leaking'); await has(res, 'Your visitors inside now'); await shot(res, '7-home-phone', true); await go(admin, '#/home'); await has(admin, 'Gym'); await shot(admin, '7-home');
    const phone = await open('first.admin@example.com', true); await has(phone, 'Hello, first.admin'); await go(phone, '#/manage'); await has(phone, 'asha@example.com'); await shot(phone, '8-manage-phone'); await go(phone, '#/manage/facilities'); await phone.waitForSelector('details'); await phone.evaluate(() => { document.querySelector('details').open = true; }); await shot(phone, '9-facility-phone');
    await phone.setViewport({ width: 360, height: 740, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }); await go(phone, '#/home'); await has(phone, 'Open complaints'); await shot(phone, 'a-admin-360'); // menu words keep apart, and the bar stays one line
    a.ok(await phone.evaluate(() => { const r = [...document.querySelectorAll('nav a')].map(e => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); }); return r.every((x, i) => !i || x.left - r[i - 1].right >= 5) && document.querySelector('.top').offsetHeight < 75; }), 'the admin menu is cramped at 360');
    await go(admin, at); await click(admin, 'Mark as resolved'); await has(admin, 'Open it again'); await go(res, '#/complaints/closed'); await has(res, 'Water leaking'); await go(res, '#/home'); await has(res, 'No open complaints');
    await click(res, 'Cancel'); await click(res, 'Cancel it?'); await has(res, 'Nothing booked'); // and the flat's claim is released:
    await go(res, '#/book/ladder'); await click(res, 'Tomorrow'); await click(res, 'Book', '.slot button'); await has(res, 'Yours');
    await go(admin, '#/info/new'); await has(admin, 'YouTube link'); await fill(admin, { title: 'Link', youtube: 'https://youtu.be/dQw4w9WgXcQ' }); await click(admin, 'Post'); await admin.waitForSelector('iframe[src*="youtube-nocookie.com/embed/dQw4w9WgXcQ"]');
    await click(admin, 'Delete post'); await click(admin, 'Delete for everyone?'); await has(admin, 'Post deleted');
    await go(admin, '#/manage'); await admin.waitForFunction(() => document.querySelectorAll('.item').length > 2);
    await admin.evaluate(() => { const r = [...document.querySelectorAll('.item')].find(x => x.innerText.includes('asha@')); [...r.querySelectorAll('button')].at(-1).click(); }); await click(admin, 'Remove?'); await has(res, 'not on the residents'); // shut out at once
    // denied writes are expected: the one try at the first-administrator door
    a.deepEqual(errs.filter(e => !/permission|403|400|That code is not right/i.test(e)), []);
  } finally { await br.close(); }
});
