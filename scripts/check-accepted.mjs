// Behavioural check of the accepted-answers logic in src/utils/musicxml.ts
// (theoria accepted.json). Usage: generate <name>.{worksheet,answer}.musicxml +
// <name>.accepted.json for 'inner' and 'cadence' into a dir with theoria
// (theoria.exercises.accept.accepted_answers), bundle musicxml.ts there:
//   npx esbuild src/utils/musicxml.ts --bundle --format=esm --platform=node --outfile=<dir>/musicxml.mjs
// copy this file into <dir> and run: node <dir>/check-accepted.mjs
// Not part of the app build; kept as a dev check (written 2026-11-07).
import { readFileSync } from 'node:fs';
import { DOMParser, XMLSerializer } from '/home/flux/projects/midi-stroke/node_modules/@xmldom/xmldom/lib/index.js';
globalThis.DOMParser = DOMParser; globalThis.XMLSerializer = XMLSerializer;
// browser DOM nicety the app relies on; xmldom lacks it
const anyEl = new DOMParser().parseFromString('<a/>', 'text/xml').documentElement;
Object.defineProperty(Object.getPrototypeOf(anyEl), 'children', {
  get() { return Array.from(this.childNodes).filter(n => n.nodeType === 1); },
});
const m = await import('./musicxml.mjs');
const dir = new URL('.', import.meta.url).pathname;
let failures = 0;
const expect = (cond, msg) => { console.log((cond ? 'ok   ' : 'FAIL ') + msg); if (!cond) failures++; };
for (const name of ['inner', 'cadence']) {
  const p = m.parseExercise(readFileSync(dir + name + '.worksheet.musicxml', 'utf8'), readFileSync(dir + name + '.answer.musicxml', 'utf8'));
  const acc = m.acceptedFor(p, JSON.parse(readFileSync(dir + name + '.accepted.json', 'utf8')));
  expect(acc !== null, `${name}: accepted.json validates against ${p.slots.length} slots`);
  const model = new Map(p.slots.map(s => [s.index, s.answer.filter(a => !s.given.some(g => g.midi === a.midi)).map(a => a.midi)]));
  // 1. the model answer: all correct, with and without accepted.json
  const st1 = m.checkEntries(p, model, acc);
  expect([...st1.values()].every(v => v === 'correct'), `${name}: model answer all correct (with accepted)`);
  expect([...m.checkEntries(p, model).values()].every(v => v === 'correct'), `${name}: model answer all correct (exact mode)`);
  // 2. an alternative option in group 0 that is linked to the model of group 1
  const g0 = acc.groups[0];
  const link = acc.links.find(l => l.from === 0);
  const alt = g0.options.findIndex((o, i) => i > 0 && (!link || link.pairs.some(([x, y]) => x === i && y === 0)));
  expect(alt > 0, `${name}: group 0 has an alternative compatible with the model next chord`);
  const entries = new Map(model);
  for (const si of g0.slots) {
    const slot = p.slots[si];
    const pitches = g0.options[alt][slot.staff ?? '1'] ?? [];
    entries.set(si, pitches.filter(x => !slot.given.some(g => g.midi === x)));
  }
  const st2 = m.checkEntries(p, entries, acc);
  expect(g0.slots.every(si => st2.get(si) === 'correct'), `${name}: the alternative is accepted`);
  expect(g0.slots.some(si => m.checkEntries(p, entries).get(si) === 'wrong'), `${name}: …and was (partly) rejected before (exact mode)`);
  expect(g0.slots.every(si => m.slotRemaining(p.slots[si], entries, acc) === 0), `${name}: the alternative counts as complete`);
  // 3. a wrong chord stays wrong
  const bad = new Map(model);
  const s0 = p.slots[g0.slots[0]];
  bad.set(s0.index, (model.get(s0.index) ?? []).map(x => x + 1));
  expect(m.checkEntries(p, bad, acc).get(s0.index) === 'wrong', `${name}: a wrong chord is still wrong`);
  // 4. a forbidden connection marks the arrival chord wrong
  const l = acc.links.find(l => l.pairs.length < acc.groups[l.from].options.length * acc.groups[l.to].options.length);
  if (l) {
    const gA = acc.groups[l.from], gB = acc.groups[l.to];
    let pair = null;
    for (let x = 0; x < gA.options.length && !pair; x++) for (let y = 0; y < gB.options.length && !pair; y++)
      if (!l.pairs.some(([a, b]) => a === x && b === y)) pair = [x, y];
    const e = new Map(model);
    for (const [grp, opt] of [[gA, pair[0]], [gB, pair[1]]]) for (const si of grp.slots) {
      const slot = p.slots[si];
      e.set(si, (grp.options[opt][slot.staff ?? '1'] ?? []).filter(x => !slot.given.some(g => g.midi === x)));
    }
    const st = m.checkEntries(p, e, acc);
    expect(gB.slots.every(si => st.get(si) === 'wrong') && gA.slots.every(si => st.get(si) === 'correct'),
      `${name}: forbidden connection ${pair} marks the arrival chord wrong`);
  }
  // 5. capacity/routing: a pitch only in an alternative routes to its slot
  const slotStaffs = new Set(g0.slots.map(si => p.slots[si].staff ?? '1'));
  const extra = g0.options.flatMap(o => Object.entries(o)).filter(([staff]) => slotStaffs.has(staff)).find(([staff, ps]) => ps.some(x => !p.slots.find(s => g0.slots.includes(s.index) && (s.staff ?? '1') === staff).answer.some(a => a.midi === x)));
  if (extra) {
    const [staff, ps] = extra; const slot = p.slots.find(s => g0.slots.includes(s.index) && (s.staff ?? '1') === staff);
    const x = ps.find(v => !slot.answer.some(a => a.midi === v));
    expect(m.slotAcceptsPitch(slot, x, acc) && !m.slotAcceptsPitch(slot, x, null), `${name}: pitch ${x} routes to its slot only with accepted.json`);
  }
}
console.log(failures ? `${failures} FAILED` : 'all passed');
process.exit(failures ? 1 : 0);
