/* Replays a found construction symbolically on a (possibly perturbed) copy of the problem. */
function verifyFactory(E, D) {
  'use strict';
  function nearest(list, p) {
    let best = null, bd = Infinity;
    for (const q of list) { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < bd) { bd = d; best = q; } }
    return best;
  }
  // prob: engine problem in the same frame as the solution. Returns {ok, objs, pts}.
  function replay(sol, prob, tol) {
    tol = tol || 1e-7;
    const objs = prob.objects.map((o) => Object.assign({}, o));
    const cache = new Map();
    function P(i) {
      if (cache.has(i)) return cache.get(i);
      const p = sol.points[i];
      let v;
      if (p[5] >= 0) { const g = prob.points[p[5]]; v = [g.x, g.y]; }
      else {
        const A = objs[p[3]], B = objs[p[4]];
        if (!A || !B) throw new Error('src');
        const ins = E.intersect(A, B);
        if (!ins.length) throw new Error('lost');
        v = nearest(ins, p);
      }
      cache.set(i, v);
      return v;
    }
    try {
      for (const s of sol.steps) {
        const o = E.buildMove(s.tool, s.g, P, (i) => objs[i]);
        if (!isFinite(o.a) || !isFinite(o.b) || !isFinite(o.c)) return { ok: false };
        objs.push(o);
      }
    } catch (e) { return { ok: false }; }
    const moves = objs.slice(prob.objects.length);
    for (const t of prob.targets) {
      if (t.kind === 2) {
        let on = 0;
        for (const o of objs) if (E.onObj(o, t.a, t.b, tol)) on++;
        if (on < 2) return { ok: false };
      } else {
        const tt = { type: t.kind, a: t.a, b: t.b, c: t.c };
        if (!moves.some((o) => E.sameObj(o, tt, tol * 3))) return { ok: false };
      }
    }
    return { ok: true, objs, P };
  }
  function rng(seed) {
    let s = seed >>> 0;
    return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }
  // 'ok' = holds for moved starting points, 'special' = only for these exact positions, 'bad' = numerically false
  function classify(sol, text, tf, region, trials) {
    const base = D.engineProblem(D.compile(text), tf, region);
    if (!replay(sol, base).ok) return 'bad';
    for (let k = 0; k < (trials || 3); k++) {
      const comp = D.compile(text, { rng: rng(1234 + 977 * k), amp: 0.012 * tf.s });
      if (comp.errors.length) continue;
      if (!replay(sol, D.engineProblem(comp, tf, region)).ok) return 'special';
    }
    return 'ok';
  }
  return { replay, classify };
}
if (typeof module !== 'undefined') module.exports = verifyFactory;
