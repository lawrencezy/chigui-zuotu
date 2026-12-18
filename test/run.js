// Solves every preset, replays each solution from scratch and checks it on moved points.
// Usage: node test/run.js [presetId]
const E = require('../src/engine.js')();
const D = require('../src/dsl.js')();
const V = require('../src/verify.js')(E, D);
const PRESETS = require('../src/presets.js');

const E_TOOLS = { line: true, circle: true };
const L_TOOLS = { line: true, circle: true, pb: true, perp: true, par: true, abis: true };
const only = process.argv[2];
let failed = 0;

for (const p of PRESETS) {
  if (only && p.id !== only) continue;
  const comp = D.compile(p.text);
  if (comp.errors.length) { console.log(`✗ ${p.id}: ${JSON.stringify(comp.errors)}`); failed++; continue; }
  const tf = D.transformOf(comp);
  const prob = D.engineProblem(comp, tf, 3);
  if (p.id === 'center') {
    const capped = E.createSearcher(prob, { tools: { ...E_TOOLS, compass: true }, maxDepth: 8, maxSolutions: 200 });
    while (!capped.run(200)) {}
    const assert = require('node:assert/strict');
    assert.equal(capped.stats().reason, 'cap');
    assert.equal(capped.takeSolutions().length, 200);
    assert.equal(capped.stats().solutions, 200);
  }
  const S = E.createSearcher(prob, { tools: p.tools === 'L' ? L_TOOLS : E_TOOLS, maxDepth: 8, maxSolutions: 200 });
  const t0 = Date.now();
  let done = false;
  while (!done && Date.now() - t0 < 60000) done = S.run(200);
  const st = S.stats();
  const sols = S.takeSolutions();
  const counts = { ok: 0, special: 0, bad: 0 };
  for (const s of sols) counts[V.classify(s, p.text, tf, 3)]++;
  const good = done && st.reason === 'found' && sols.length > 0 && counts.bad === 0;
  if (!good) failed++;
  console.log(`${good ? '✓' : '✗'} ${p.name.padEnd(12, '　')} ${p.tools}  ${st.K} 步  ${sols.length} 种作法` +
    `（一般位置 ${counts.ok}，特殊位置 ${counts.special}，不成立 ${counts.bad}）  检查 ${st.nodes} 个局面  ${Date.now() - t0} ms`);
}
if (failed) { console.log(`\n${failed} 道题没有通过`); process.exit(1); }
console.log('\n全部通过');
