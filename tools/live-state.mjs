// Shows the live facilities and how many people, complaints and bookings there are. Names are not printed.
import { settings } from './configure.mjs'; const { project } = settings();
import fs from 'node:fs'; import os from 'node:os';
const T = JSON.parse(fs.readFileSync(os.homedir() + '/.config/configstore/firebase-tools.json')).tokens.access_token, B = `https://firestore.googleapis.com/v1/projects/${project}/databases/(default)/documents/`;
for (const c of ['facilities', 'members', 'bookings', 'tickets']) { const r = await fetch(B + c + '?pageSize=300', { headers: { Authorization: 'Bearer ' + T } }), d = (await r.json()).documents || [];
  console.log(c, r.status, d.length, c === 'facilities' ? d.map(x => `${x.fields.name.stringValue}: ${x.fields.capacity.integerValue} at a time`) : c === 'members' ? d.map(x => x.fields.role.stringValue).join() : c === 'bookings' ? d.map(x => x.fields.facility.stringValue + ' seat ' + x.fields.seat.integerValue).join() : ''); }
