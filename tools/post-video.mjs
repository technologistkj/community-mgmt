// Posts a video to the information centre from this PC, as the project owner (npx firebase login).
// node tools/post-video.mjs <id> <file.mp4> "<title>" "<text>"
import { settings } from './configure.mjs'; const { project } = settings();
import fs from 'node:fs'; import os from 'node:os'; import { createHash } from 'node:crypto';
const [id, file, title, body] = process.argv.slice(2), buf = fs.readFileSync(file), SIZE = 900000;
const T = JSON.parse(fs.readFileSync(os.homedir() + '/.config/configstore/firebase-tools.json')).tokens.access_token;
const B = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/posts/` + id;
const go = async (u, o = {}) => { const r = await fetch(u, { ...o, headers: { Authorization: 'Bearer ' + T, 'Content-Type': 'application/json' } }); if (!r.ok) throw new Error(r.status + ' ' + (await r.text()).slice(0, 300)); return r.json(); };
const n = Math.ceil(buf.length / SIZE), part = i => buf.subarray(i * SIZE, (i + 1) * SIZE), sha = b => createHash('sha256').update(b).digest('hex');
if ((await fetch(B, { headers: { Authorization: 'Bearer ' + T } })).status !== 404) throw new Error('A post with this id already exists');
for (let i = 0; i < n; i++) await go(`${B}/chunks/${i}`, { method: 'PATCH', body: JSON.stringify({ fields: { data: { bytesValue: part(i).toString('base64') } } }) });
await go(B, { method: 'PATCH', body: JSON.stringify({ fields: { title: { stringValue: title }, body: { stringValue: body }, byName: { stringValue: 'Owners Association' }, at: { timestampValue: new Date().toISOString() },
  video: { mapValue: { fields: { chunks: { integerValue: n }, size: { integerValue: buf.length }, type: { stringValue: 'video/mp4' } } } } } }) });
const back = []; for (let i = 0; i < n; i++) back.push(Buffer.from((await go(`${B}/chunks/${i}`)).fields.data.bytesValue, 'base64'));
console.log(`${n} pieces, ${(buf.length / 1e6).toFixed(1)} MB, read back identical: ${sha(Buffer.concat(back)) === sha(buf)}; public read: ${(await fetch(B)).status}`);
