import test from 'node:test'; import a from 'node:assert/strict';
import { slots, dayOf, minuteOf, clock, youtubeId, csv, FLATS, addDays, slug, toMin } from '../public/lib.js';
test('India time', () => { const t = Date.parse('2027-01-01T19:00:00Z'); a.equal(dayOf(t), '2027-01-02'); a.equal(minuteOf(t), 30); a.equal(clock(0), '12:00 am'); a.equal(clock(780), '1:00 pm'); a.equal(clock(1440), '12:00 am'); a.equal(addDays('2026-12-31', 1), '2027-01-01'); });
test('24 flats', () => { a.equal(FLATS.length, 24); a.equal(FLATS[0], '101'); a.equal(FLATS.at(-1), '406'); });
test('slots', () => {
  const f = { open: 360, close: 600, slot: 60, capacity: 2, perFlat: 1 }, now = Date.parse('2027-01-01T01:45:00Z'); // 7:15 am
  const b = [{ start: 480, seat: 0, n: 0, flat: '101' }, { start: 480, seat: 1, n: 0, flat: '102' }];
  a.deepEqual(slots(f, '2027-01-01', b, '201', now).map(s => s.state), ['past', 'free', 'full', 'free']);
  a.deepEqual(slots(f, '2027-01-01', b, '101', now).map(s => s.state), ['past', 'limit', 'own', 'limit']);
});
test('youtube', () => { for (const u of ['https://youtu.be/dQw4w9WgXcQ?si=x', 'https://www.youtube.com/watch?app=x&v=dQw4w9WgXcQ', 'https://youtube.com/shorts/dQw4w9WgXcQ']) a.equal(youtubeId(u), 'dQw4w9WgXcQ');
  for (const u of ['https://evil.com/watch?v=dQw4w9WgXcQ', 'javascript:1', 'https://youtube.com.evil.com/watch?v=dQw4w9WgXcQ']) a.equal(youtubeId(u), ''); });
test('csv, slug', () => { a.ok(csv([['=1+1']]).includes(`"'=1+1"`)); a.equal(slug('Party Hall!'), 'party-hall'); a.equal(toMin('05:30'), 330); });
