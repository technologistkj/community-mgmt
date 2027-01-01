// Gives an uploaded video its picture and measurements: node tools/set-poster.mjs <post id> <picture.jpg> <width> <height> <seconds>
import { settings } from './configure.mjs'; const { project } = settings();
import fs from 'node:fs'; import os from 'node:os';
const [id, jpg, w, h, s] = process.argv.slice(2), T = JSON.parse(fs.readFileSync(os.homedir() + '/.config/configstore/firebase-tools.json')).tokens.access_token;
const mask = ['poster', 'w', 'h', 'seconds'].map(k => 'updateMask.fieldPaths=video.' + k).join('&');
const r = await fetch(`https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/posts/${id}?currentDocument.exists=true&${mask}`, { method: 'PATCH', headers: { Authorization: 'Bearer ' + T, 'Content-Type': 'application/json' },
  body: JSON.stringify({ fields: { video: { mapValue: { fields: { poster: { stringValue: 'data:image/jpeg;base64,' + fs.readFileSync(jpg).toString('base64') }, w: { integerValue: w }, h: { integerValue: h }, seconds: { integerValue: s } } } } } }) });
const f = (await r.json()).fields; console.log(r.status, f?.title.stringValue, Object.entries(f?.video.mapValue.fields || {}).map(([k, v]) => k + '=' + String(Object.values(v)[0]).slice(0, 24)).join(' '));
