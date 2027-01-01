// Streams members-only videos. The film is stored in pieces that only a signed-in page may read, so for each
// piece this asks the page, keeps it on the device, and answers the player as an ordinary video server would.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (u.origin === location.origin && u.pathname.startsWith('/video/')) e.respondWith(video(e, u)); // nothing else is touched
});

const waiting = new Map();
/** One piece: from the device if it was watched before, otherwise from the page. */
function piece(client, id, i) {
  const key = `/video-part/${id}/${i}`;
  if (!waiting.has(key)) waiting.set(key, (async () => {
    const store = await caches.open('videos'), kept = await store.match(key);
    if (kept) return new Uint8Array(await kept.arrayBuffer());
    const page = await self.clients.get(client);
    if (!page) throw new Error('no page');
    const data = await new Promise((ok, no) => {
      const ch = new MessageChannel(), t = setTimeout(() => no(new Error('timeout')), 30000);
      ch.port1.onmessage = m => { clearTimeout(t); m.data ? ok(m.data) : no(new Error('refused')); };
      page.postMessage({ videoPart: { id, i } }, [ch.port2]);
    });
    await store.put(key, new Response(data)).catch(() => {}); // a full disk must not stop the film
    return new Uint8Array(data);
  })().finally(() => waiting.delete(key)));
  return waiting.get(key);
}
async function video(e, u) {
  const id = u.pathname.slice(7), total = +u.searchParams.get('size'), part = +u.searchParams.get('part');
  const m = /^bytes=(\d+)-(\d*)$/.exec(e.request.headers.get('range') || ''), from = m ? +m[1] : 0;
  let to = m && m[2] ? Math.min(+m[2], total - 1) : total - 1;
  if (!(total > 0) || !(part > 0) || from >= total) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${total}` } });
  // Chrome asks for "the rest" and is content with one piece at a time. Others want all they asked for.
  if (m && !m[2] && /Chrome\//.test(navigator.userAgent)) to = Math.min(to, (Math.floor(from / part) + 1) * part - 1);
  let at = from;
  const next = async () => { const i = Math.floor(at / part), b = (await piece(e.clientId, id, i)).subarray(at - i * part, to + 1 - i * part); at += b.length; return b; };
  try {
    const first = await next();
    const body = new ReadableStream({ start(c) { c.enqueue(first); if (at > to) c.close(); },
      async pull(c) { try { c.enqueue(await next()); if (at > to) c.close(); } catch (x) { c.error(x); } } }, { highWaterMark: 1 });
    return new Response(body, { status: m ? 206 : 200, headers: { 'Content-Type': u.searchParams.get('type') || 'video/mp4', 'Accept-Ranges': 'bytes',
      'Content-Length': String(to - from + 1), ...(m ? { 'Content-Range': `bytes ${from}-${to}/${total}` } : {}) } });
  } catch { return new Response(null, { status: 503 }); }
}
