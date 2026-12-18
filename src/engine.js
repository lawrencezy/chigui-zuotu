/* Ruler-and-compass brute-force search engine.
   Iterative deepening DFS over sequences of drawn objects, with:
   - canonical (lexicographic) ordering of independent moves, so each set of objects is tried once
   - admissible lower bounds from the targets
   - goal-directed last two levels
   - explicit stack, so the search can be sliced in time and resumed */
function engineFactory() {
  'use strict';
  const EPS_P = 1e-9;   // two points closer than this are the same point
  const EPS_ON = 1e-9;  // incidence tolerance
  const QK = 1e-8;      // quantum for object keys
  const SLACK = 1e-9;   // tangency slack
  const MAXO = 32;      // objects are tracked in 32-bit masks
  const PMAX = 4096;
  const SDEP = 40;
  const T = { GIVEN: 0, LINE: 1, CIRCLE: 2, PB: 3, PERP: 4, PAR: 5, ABIS: 6, COMPASS: 7 };
  const now = (typeof performance !== 'undefined' && performance.now) ? () => performance.now() : () => Date.now();

  function mix(h, v) {
    h = Math.imul(h ^ v, 0x9E3779B1);
    h ^= h >>> 16;
    h = Math.imul(h, 0x85EBCA6B);
    h ^= h >>> 13;
    return h | 0;
  }

  // ---------- plain geometry (allocating) for replay / display ----------
  function lineThrough(x1, y1, x2, y2) {
    const dx = x2 - x1, dy = y2 - y1, L = Math.sqrt(dx * dx + dy * dy);
    const a = -dy / L, b = dx / L;
    return { type: 0, a, b, c: a * x1 + b * y1 };
  }
  function intersect(o1, o2) {
    const out = [];
    if (o1.type === 0 && o2.type === 0) {
      const det = o1.a * o2.b - o2.a * o1.b;
      if (Math.abs(det) < 1e-9) return out;
      out.push([(o1.c * o2.b - o2.c * o1.b) / det, (o1.a * o2.c - o2.a * o1.c) / det]);
    } else if (o1.type === 0 || o2.type === 0) {
      const l = o1.type === 0 ? o1 : o2, k = o1.type === 0 ? o2 : o1;
      const dist = l.a * k.a + l.b * k.b - l.c;
      if (Math.abs(dist) > k.c + SLACK) return out;
      const fx = k.a - dist * l.a, fy = k.b - dist * l.b, h2 = k.c * k.c - dist * dist;
      if (h2 < 1e-12) out.push([fx, fy]);
      else { const h = Math.sqrt(h2); out.push([fx - h * l.b, fy + h * l.a], [fx + h * l.b, fy - h * l.a]); }
    } else {
      const dx = o2.a - o1.a, dy = o2.b - o1.b, d2 = dx * dx + dy * dy, d = Math.sqrt(d2);
      if (d < 1e-9) return out;
      if (d > o1.c + o2.c + SLACK || d < Math.abs(o1.c - o2.c) - SLACK) return out;
      const a = (o1.c * o1.c - o2.c * o2.c + d2) / (2 * d), h2 = o1.c * o1.c - a * a;
      const ux = dx / d, uy = dy / d, mx = o1.a + a * ux, my = o1.b + a * uy;
      if (h2 < 1e-12) out.push([mx, my]);
      else { const h = Math.sqrt(h2); out.push([mx - h * uy, my + h * ux], [mx + h * uy, my - h * ux]); }
    }
    return out.filter(p => inBoundsObj(o1, p[0], p[1]) && inBoundsObj(o2, p[0], p[1]));
  }
  function inBoundsObj(o, x, y) {
    if (o.type !== 0 || !o.bounded) return true;
    const t = -o.b * x + o.a * y;
    return t >= o.t0 - EPS_ON && t <= o.t1 + EPS_ON;
  }
  function onObj(o, x, y, eps) {
    eps = eps || EPS_ON;
    if (o.type === 0) return Math.abs(o.a * x + o.b * y - o.c) < eps && inBoundsObj(o, x, y);
    return Math.abs(Math.hypot(x - o.a, y - o.b) - o.c) < eps;
  }
  function sameObj(o, t, eps) {
    eps = eps || 1e-8;
    if (o.type !== t.type) return false;
    if (o.type === 0) {
      return (Math.abs(o.a - t.a) + Math.abs(o.b - t.b) + Math.abs(o.c - t.c) < eps) ||
        (Math.abs(o.a + t.a) + Math.abs(o.b + t.b) + Math.abs(o.c + t.c) < eps);
    }
    return Math.abs(o.a - t.a) + Math.abs(o.b - t.b) + Math.abs(o.c - t.c) < eps;
  }
  // Build the object a move draws. P(i) -> [x,y] of point i, O(i) -> object i.
  function buildMove(tool, g, P, O) {
    if (tool === T.LINE) { const p = P(g[0]), q = P(g[1]); return lineThrough(p[0], p[1], q[0], q[1]); }
    if (tool === T.CIRCLE) { const o = P(g[0]), q = P(g[1]); return { type: 1, a: o[0], b: o[1], c: Math.hypot(q[0] - o[0], q[1] - o[1]) }; }
    if (tool === T.PB) {
      const p = P(g[0]), q = P(g[1]), dx = q[0] - p[0], dy = q[1] - p[1], L = Math.hypot(dx, dy);
      const a = dx / L, b = dy / L;
      return { type: 0, a, b, c: a * (p[0] + q[0]) / 2 + b * (p[1] + q[1]) / 2 };
    }
    if (tool === T.PERP) { const l = O(g[0]), p = P(g[1]); const a = -l.b, b = l.a; return { type: 0, a, b, c: a * p[0] + b * p[1] }; }
    if (tool === T.PAR) { const l = O(g[0]), p = P(g[1]); return { type: 0, a: l.a, b: l.b, c: l.a * p[0] + l.b * p[1] }; }
    if (tool === T.ABIS) {
      const p = P(g[0]), v = P(g[1]), q = P(g[2]);
      let ux = p[0] - v[0], uy = p[1] - v[1]; const lu = Math.hypot(ux, uy); ux /= lu; uy /= lu;
      let wx = q[0] - v[0], wy = q[1] - v[1]; const lw = Math.hypot(wx, wy); wx /= lw; wy /= lw;
      let dx = ux + wx, dy = uy + wy; const ld = Math.hypot(dx, dy);
      if (ld < 1e-9) { dx = -uy; dy = ux; } else { dx /= ld; dy /= ld; }
      const a = -dy, b = dx;
      return { type: 0, a, b, c: a * v[0] + b * v[1] };
    }
    if (tool === T.COMPASS) {
      const p = P(g[0]), q = P(g[1]), o = P(g[2]);
      return { type: 1, a: o[0], b: o[1], c: Math.hypot(q[0] - p[0], q[1] - p[1]) };
    }
    throw new Error('unknown tool ' + tool);
  }

  // ======================================================================
  function createSearcher(prob, opts) {
    opts = opts || {};
    const tools = Object.assign({ line: true, circle: true, pb: false, perp: false, par: false, abis: false, compass: false }, opts.tools || {});
    const eOnly = !(tools.pb || tools.perp || tools.par || tools.abis || tools.compass);
    const R = prob.region;
    const R2 = (R && isFinite(R)) ? R * R : Infinity;
    const maxDepth = Math.max(1, Math.min(opts.maxDepth || 6, SDEP - 4));
    const maxSol = opts.maxSolutions || 200;
    const G = prob.objects.length;
    if (G + maxDepth > MAXO) throw new Error('已知对象数加最大步数不能超过 32');

    // ---------- keys ----------
    let HK1 = 0, HK2 = 0;
    function keyLine(a, b, c) {
      let qa = Math.round(a / QK), qb = Math.round(b / QK), qc = Math.round(c / QK);
      if (qa < 0 || (qa === 0 && qb < 0)) { qa = -qa; qb = -qb; qc = -qc; }
      HK1 = mix(mix(mix(0x1B873593, qa), qb), qc);
      HK2 = mix(mix(mix(0x5BD1E995, qc), qa), qb);
    }
    function keyCircle(x, y, r) {
      const qx = Math.round(x / QK), qy = Math.round(y / QK), qr = Math.round(r / QK);
      HK1 = mix(mix(mix(0x27D4EB2F, qx), qy), qr);
      HK2 = mix(mix(mix(0x165667B1, qr), qx), qy);
    }
    const keyOf = (h1, h2) => (h1 >>> 0) * 2097152 + (h2 >>> 11);

    // ---------- objects ----------
    const oType = new Int8Array(MAXO), oBnd = new Int8Array(MAXO);
    const oA = new Float64Array(MAXO), oB = new Float64Array(MAXO), oC = new Float64Array(MAXO);
    const oT0 = new Float64Array(MAXO), oT1 = new Float64Array(MAXO);
    const oH1 = new Int32Array(MAXO), oH2 = new Int32Array(MAXO), oKey = new Float64Array(MAXO);
    const oStep = new Int32Array(MAXO), oTool = new Int8Array(MAXO);
    const oG0 = new Int32Array(MAXO), oG1 = new Int32Array(MAXO), oG2 = new Int32Array(MAXO);
    let nO = 0, fullBits = 0;

    // ---------- points ----------
    const pX = new Float64Array(PMAX), pY = new Float64Array(PMAX);
    const pStep = new Int32Array(PMAX), pMask = new Int32Array(PMAX), pCM = new Int32Array(PMAX);
    const pSA = new Int16Array(PMAX), pSB = new Int16Array(PMAX), pGiv = new Int16Array(PMAX);
    let nP = 0;

    // ---------- targets ----------
    const NT = prob.targets.length;
    const tKind = new Int8Array(NT), tA = new Float64Array(NT), tB = new Float64Array(NT), tC = new Float64Array(NT);
    const tSat = new Int32Array(NT).fill(-1);
    for (let i = 0; i < NT; i++) { const t = prob.targets[i]; tKind[i] = t.kind; tA[i] = t.a; tB[i] = t.b; tC[i] = t.c || 0; }

    // ---------- save / undo ----------
    const sNP = new Int32Array(SDEP), sNO = new Int32Array(SDEP), sFB = new Int32Array(SDEP);
    function save(s) { sNP[s] = nP; sNO[s] = nO; sFB[s] = fullBits; }
    function undo(s) {
      nP = sNP[s]; nO = sNO[s]; fullBits = sFB[s];
      for (let t = 0; t < NT; t++) if (tSat[t] === s) tSat[t] = -1;
    }

    // ---------- candidate pool ----------
    let PC = 1 << 15;
    let cTool = new Int8Array(PC), cType = new Int8Array(PC);
    let cG0 = new Int32Array(PC), cG1 = new Int32Array(PC), cG2 = new Int32Array(PC);
    let cA = new Float64Array(PC), cB = new Float64Array(PC), cC = new Float64Array(PC);
    let cH1 = new Int32Array(PC), cH2 = new Int32Array(PC), cKey = new Float64Array(PC), cD = new Int32Array(PC);
    function growPool(need) {
      let n = PC; while (n < need) n *= 2;
      const g = (A) => { const B = new A.constructor(n); B.set(A); return B; };
      cTool = g(cTool); cType = g(cType); cG0 = g(cG0); cG1 = g(cG1); cG2 = g(cG2);
      cA = g(cA); cB = g(cB); cC = g(cC); cH1 = g(cH1); cH2 = g(cH2); cKey = g(cKey); cD = g(cD);
      PC = n;
    }
    let poolTop = 0, genBase = 0, genCnt = 0, overflow = false;

    // ---------- hash table (generation-stamped, cleared in O(1)) ----------
    const HB = 19, HS = 1 << HB, HM = HS - 1, HLIM = (HS * 0.7) | 0;
    const hGen = new Int32Array(HS), hK1 = new Int32Array(HS), hK2 = new Int32Array(HS), hVal = new Int32Array(HS);
    let curGen = 0, hSlot = 0, hCount = 0;
    function hFind(h1, h2) {
      let s = (h1 ^ Math.imul(h2, 0x2545F491)) & HM;
      while (hGen[s] === curGen) {
        if (hK1[s] === h1 && hK2[s] === h2) { hSlot = s; return hVal[s]; }
        s = (s + 1) & HM;
      }
      hSlot = s; return -2;
    }
    function hPut(h1, h2, v) { const s = hSlot; hGen[s] = curGen; hK1[s] = h1; hK2[s] = h2; hVal[s] = v; hCount++; }
    function hClear() { curGen++; hCount = 0; if (curGen > 0x7FFFFFF0) { hGen.fill(0); curGen = 1; } }

    function offer(tool, type, g0, g1, g2, a, b, c, d) {
      const v = hFind(HK1, HK2);
      if (v === -2) {
        if (hCount >= HLIM) { overflow = true; return; }
        hPut(HK1, HK2, genCnt);
        const i = genBase + genCnt;
        if (i >= PC) growPool(i + 1);
        cTool[i] = tool; cType[i] = type; cG0[i] = g0; cG1[i] = g1; cG2[i] = g2;
        cA[i] = a; cB[i] = b; cC[i] = c; cH1[i] = HK1; cH2[i] = HK2; cKey[i] = keyOf(HK1, HK2); cD[i] = d;
        genCnt++;
      } else if (v >= 0) {
        const i = genBase + v;
        if (d < cD[i]) cD[i] = d;
      }
    }
    function copyC(r, w) {
      cTool[w] = cTool[r]; cType[w] = cType[r]; cG0[w] = cG0[r]; cG1[w] = cG1[r]; cG2[w] = cG2[r];
      cA[w] = cA[r]; cB[w] = cB[r]; cC[w] = cC[r]; cH1[w] = cH1[r]; cH2[w] = cH2[r]; cKey[w] = cKey[r]; cD[w] = cD[r];
    }

    // ---------- geometry on state ----------
    const IX = new Float64Array(2), IY = new Float64Array(2);
    function interLL(a1, b1, c1, a2, b2, c2) {
      const det = a1 * b2 - a2 * b1;
      if (Math.abs(det) < 1e-9) return 0;
      IX[0] = (c1 * b2 - c2 * b1) / det; IY[0] = (a1 * c2 - a2 * c1) / det; return 1;
    }
    function interLC(a, b, c, cx, cy, r) {
      const dist = a * cx + b * cy - c;
      if (Math.abs(dist) > r + SLACK) return 0;
      const fx = cx - dist * a, fy = cy - dist * b, h2 = r * r - dist * dist;
      if (h2 < 1e-12) { IX[0] = fx; IY[0] = fy; return 1; }
      const h = Math.sqrt(h2);
      IX[0] = fx - h * b; IY[0] = fy + h * a; IX[1] = fx + h * b; IY[1] = fy - h * a; return 2;
    }
    function interCC(x1, y1, r1, x2, y2, r2) {
      const dx = x2 - x1, dy = y2 - y1, d2 = dx * dx + dy * dy, d = Math.sqrt(d2);
      if (d < 1e-9) return 0;
      if (d > r1 + r2 + SLACK || d < Math.abs(r1 - r2) - SLACK) return 0;
      const a = (r1 * r1 - r2 * r2 + d2) / (2 * d), h2 = r1 * r1 - a * a;
      const ux = dx / d, uy = dy / d, mx = x1 + a * ux, my = y1 + a * uy;
      if (h2 < 1e-12) { IX[0] = mx; IY[0] = my; return 1; }
      const h = Math.sqrt(h2);
      IX[0] = mx - h * uy; IY[0] = my + h * ux; IX[1] = mx + h * uy; IY[1] = my - h * ux; return 2;
    }
    function inBnd(o, x, y) {
      const t = -oB[o] * x + oA[o] * y;
      return t >= oT0[o] - EPS_ON && t <= oT1[o] + EPS_ON;
    }
    function interObj(o1, o2) {
      let n;
      const t1 = oType[o1], t2 = oType[o2];
      if (t1 === 0 && t2 === 0) n = interLL(oA[o1], oB[o1], oC[o1], oA[o2], oB[o2], oC[o2]);
      else if (t1 === 0) n = interLC(oA[o1], oB[o1], oC[o1], oA[o2], oB[o2], oC[o2]);
      else if (t2 === 0) n = interLC(oA[o2], oB[o2], oC[o2], oA[o1], oB[o1], oC[o1]);
      else n = interCC(oA[o1], oB[o1], oC[o1], oA[o2], oB[o2], oC[o2]);
      if (n && (oBnd[o1] || oBnd[o2])) {
        let k = 0;
        for (let i = 0; i < n; i++) {
          if (oBnd[o1] && !inBnd(o1, IX[i], IY[i])) continue;
          if (oBnd[o2] && !inBnd(o2, IX[i], IY[i])) continue;
          IX[k] = IX[i]; IY[k] = IY[i]; k++;
        }
        n = k;
      }
      return n;
    }
    function isOn(o, x, y) {
      if (oType[o] === 0) {
        const a = oA[o], b = oB[o];
        if (Math.abs(a * x + b * y - oC[o]) > EPS_ON) return false;
        if (oBnd[o]) { const t = -b * x + a * y; if (t < oT0[o] - EPS_ON || t > oT1[o] + EPS_ON) return false; }
        return true;
      }
      const dx = x - oA[o], dy = y - oB[o];
      return Math.abs(Math.sqrt(dx * dx + dy * dy) - oC[o]) <= EPS_ON;
    }
    function onParams(type, a, b, c, x, y) {
      if (type === 0) return Math.abs(a * x + b * y - c) < EPS_ON;
      const dx = x - a, dy = y - b;
      return Math.abs(Math.sqrt(dx * dx + dy * dy) - c) < EPS_ON;
    }
    function onAnyObj(x, y) { for (let o = 0; o < nO; o++) if (isOn(o, x, y)) return true; return false; }
    function findPoint(x, y) {
      for (let p = 0; p < nP; p++) if (Math.abs(pX[p] - x) < EPS_P && Math.abs(pY[p] - y) < EPS_P) return p;
      return -1;
    }
    function addPoint(x, y, step, sa, sb, given) {
      if (given < 0 && x * x + y * y > R2) return -1;
      if (findPoint(x, y) >= 0) return -1;
      if (nP >= PMAX) return -1;
      const p = nP++;
      pX[p] = x; pY[p] = y; pStep[p] = step; pSA[p] = sa; pSB[p] = sb; pGiv[p] = given;
      let m = 0, cm = 0;
      for (let o = 0; o < nO; o++) {
        if (isOn(o, x, y)) m |= (1 << o);
        if (oType[o] === 1 && Math.abs(oA[o] - x) < EPS_P && Math.abs(oB[o] - y) < EPS_P) cm |= (1 << o);
      }
      pMask[p] = m; pCM[p] = cm;
      for (let t = 0; t < NT; t++) {
        if (tKind[t] === 2 && tSat[t] < 0 && Math.abs(tA[t] - x) < EPS_P && Math.abs(tB[t] - y) < EPS_P) tSat[t] = step;
      }
      return p;
    }
    function sameAsTarget(t, type, a, b, c) {
      if (tKind[t] !== type) return false;
      if (type === 0) {
        return (Math.abs(a - tA[t]) + Math.abs(b - tB[t]) + Math.abs(c - tC[t]) < 1e-8) ||
          (Math.abs(a + tA[t]) + Math.abs(b + tB[t]) + Math.abs(c + tC[t]) < 1e-8);
      }
      return Math.abs(a - tA[t]) + Math.abs(b - tB[t]) + Math.abs(c - tC[t]) < 1e-8;
    }
    let nodes = 0;
    function addObject(type, a, b, c, bnd, t0, t1, step, tool, g0, g1, g2, h1, h2) {
      const o = nO++;
      oType[o] = type; oA[o] = a; oB[o] = b; oC[o] = c; oBnd[o] = bnd; oT0[o] = t0; oT1[o] = t1;
      oH1[o] = h1; oH2[o] = h2; oKey[o] = keyOf(h1, h2); oStep[o] = step;
      oTool[o] = tool; oG0[o] = g0; oG1[o] = g1; oG2[o] = g2;
      const bit = 1 << o, nb = ~bit;
      if (type === 0 && !bnd) fullBits |= bit; else fullBits &= nb;
      for (let p = 0; p < nP; p++) {
        if (isOn(o, pX[p], pY[p])) pMask[p] |= bit; else pMask[p] &= nb;
        if (type === 1 && Math.abs(a - pX[p]) < EPS_P && Math.abs(b - pY[p]) < EPS_P) pCM[p] |= bit; else pCM[p] &= nb;
      }
      for (let q = 0; q < o; q++) {
        const n = interObj(q, o);
        for (let i = 0; i < n; i++) addPoint(IX[i], IY[i], step, q, o, -1);
      }
      if (!bnd) {
        for (let t = 0; t < NT; t++) if (tSat[t] < 0 && tKind[t] === type && sameAsTarget(t, type, a, b, c)) tSat[t] = step;
      }
      return o;
    }
    function applyCand(ci, step) {
      nodes++;
      addObject(cType[ci], cA[ci], cB[ci], cC[ci], 0, -Infinity, Infinity, step, cTool[ci], cG0[ci], cG1[ci], cG2[ci], cH1[ci], cH2[ci]);
    }
    function allSat() { for (let t = 0; t < NT; t++) if (tSat[t] < 0) return false; return true; }

    // ---------- initial state ----------
    for (let i = 0; i < prob.points.length; i++) addPoint(prob.points[i].x, prob.points[i].y, 0, -1, -1, i);
    for (let i = 0; i < G; i++) {
      const ob = prob.objects[i];
      if (ob.type === 0) keyLine(ob.a, ob.b, ob.c); else keyCircle(ob.a, ob.b, ob.c);
      if (ob.bounded) {
        HK1 = mix(mix(HK1, 0x51ED27 + (isFinite(ob.t0) ? Math.round(ob.t0 / QK) : 7)), isFinite(ob.t1) ? Math.round(ob.t1 / QK) : 11);
        HK2 = mix(mix(HK2, 0x3C6EF3 + (isFinite(ob.t1) ? Math.round(ob.t1 / QK) : 13)), isFinite(ob.t0) ? Math.round(ob.t0 / QK) : 17);
      }
      addObject(ob.type, ob.a, ob.b, ob.c, ob.bounded ? 1 : 0, ob.bounded ? ob.t0 : -Infinity, ob.bounded ? ob.t1 : Infinity, 0, T.GIVEN, i, -1, -1, HK1, HK2);
    }
    const init = { nP, nO, fullBits, tSat: tSat.slice() };
    const initMasks = { m: pMask.slice(0, nP), c: pCM.slice(0, nP) };
    function restoreInitial() {
      nP = init.nP; nO = init.nO; fullBits = init.fullBits; tSat.set(init.tSat);
      pMask.set(initMasks.m); pCM.set(initMasks.c);
    }

    // ---------- candidate generation ----------
    const MK = new Float64Array(SDEP + 1);
    // Generate the moves available now. With must > 0, only moves through the first `must`
    // points of MPX/MPY (plus drawable target objects) are kept.
    function passMust(type, a, b, c, must) {
      for (let s = 0; s < must; s++) if (!onParams(type, a, b, c, MPX[s], MPY[s])) return false;
      return true;
    }
    function gen(depth, must) {
      must = must || 0;
      hClear();
      genBase = poolTop; genCnt = 0;
      for (let o = 0; o < nO; o++) if (hFind(oH1[o], oH2[o]) === -2) hPut(oH1[o], oH2[o], -1);
      const live = nO >= 32 ? -1 : ((1 << nO) - 1);
      const fl = fullBits & live;
      const n = nP;
      const mx = must ? MPX[0] : 0, my = must ? MPY[0] : 0;
      if (tools.line) {
        for (let j = 1; j < n; j++) {
          const xj = pX[j], yj = pY[j], mj = pMask[j] & fl, sj = pStep[j];
          for (let i = 0; i < j; i++) {
            if (pMask[i] & mj) continue;
            const dx = xj - pX[i], dy = yj - pY[i];
            const L = Math.sqrt(dx * dx + dy * dy);
            if (must && Math.abs(dx * (my - pY[i]) - dy * (mx - pX[i])) > EPS_ON * L) continue;
            const a = -dy / L, b = dx / L, c = a * xj + b * yj;
            if (must > 1 && !passMust(0, a, b, c, must)) continue;
            keyLine(a, b, c);
            const si = pStep[i];
            offer(T.LINE, 0, i, j, -1, a, b, c, sj > si ? sj : si);
          }
        }
      }
      if (tools.circle) {
        for (let i = 0; i < n; i++) {
          const xi = pX[i], yi = pY[i], cmi = pCM[i] & live, si = pStep[i];
          const rm = must ? Math.sqrt((mx - xi) * (mx - xi) + (my - yi) * (my - yi)) : 0;
          for (let j = 0; j < n; j++) {
            if (j === i || (cmi & pMask[j])) continue;
            const dx = pX[j] - xi, dy = pY[j] - yi;
            const r = Math.sqrt(dx * dx + dy * dy);
            if (must && (Math.abs(r - rm) > EPS_ON || (must > 1 && !passMust(1, xi, yi, r, must)))) continue;
            keyCircle(xi, yi, r);
            const sj = pStep[j];
            offer(T.CIRCLE, 1, i, j, -1, xi, yi, r, sj > si ? sj : si);
          }
        }
      }
      if (tools.pb) {
        for (let j = 1; j < n; j++) {
          const xj = pX[j], yj = pY[j], sj = pStep[j];
          for (let i = 0; i < j; i++) {
            const dx = xj - pX[i], dy = yj - pY[i];
            const L = Math.sqrt(dx * dx + dy * dy);
            const a = dx / L, b = dy / L, c = a * (xj + pX[i]) / 2 + b * (yj + pY[i]) / 2;
            if (must && !passMust(0, a, b, c, must)) continue;
            keyLine(a, b, c);
            const si = pStep[i];
            offer(T.PB, 0, i, j, -1, a, b, c, sj > si ? sj : si);
          }
        }
      }
      if (tools.perp || tools.par) {
        for (let o = 0; o < nO; o++) {
          if (oType[o] !== 0) continue;
          const la = oA[o], lb = oB[o], lc = oC[o], so = oStep[o];
          for (let p = 0; p < n; p++) {
            const x = pX[p], y = pY[p], sp = pStep[p], d = sp > so ? sp : so;
            if (tools.perp) {
              const a = -lb, b = la, c = a * x + b * y;
              if (!must || passMust(0, a, b, c, must)) { keyLine(a, b, c); offer(T.PERP, 0, o, p, -1, a, b, c, d); }
            }
            if (tools.par) {
              const c = la * x + lb * y;
              if (Math.abs(c - lc) > EPS_ON && (!must || passMust(0, la, lb, c, must))) { keyLine(la, lb, c); offer(T.PAR, 0, o, p, -1, la, lb, c, d); }
            }
          }
        }
      }
      if (tools.abis) {
        for (let v = 0; v < n; v++) {
          const vx = pX[v], vy = pY[v], sv = pStep[v];
          for (let p = 0; p < n; p++) {
            if (p === v) continue;
            let ux = pX[p] - vx, uy = pY[p] - vy; const lu = Math.sqrt(ux * ux + uy * uy); ux /= lu; uy /= lu;
            const sp = pStep[p] > sv ? pStep[p] : sv;
            for (let q = p + 1; q < n; q++) {
              if (q === v) continue;
              let wx = pX[q] - vx, wy = pY[q] - vy; const lw = Math.sqrt(wx * wx + wy * wy); wx /= lw; wy /= lw;
              let dx = ux + wx, dy = uy + wy; const ld = Math.sqrt(dx * dx + dy * dy);
              if (ld < 1e-9) { dx = -uy; dy = ux; } else { dx /= ld; dy /= ld; }
              const a = -dy, b = dx, c = a * vx + b * vy;
              if (must && !passMust(0, a, b, c, must)) continue;
              keyLine(a, b, c);
              const sq = pStep[q];
              offer(T.ABIS, 0, p, v, q, a, b, c, sq > sp ? sq : sp);
            }
          }
        }
      }
      if (tools.compass) {
        for (let p = 0; p < n; p++) {
          for (let q = p + 1; q < n; q++) {
            const dx = pX[q] - pX[p], dy = pY[q] - pY[p];
            const r = Math.sqrt(dx * dx + dy * dy);
            const spq = pStep[p] > pStep[q] ? pStep[p] : pStep[q];
            for (let o = 0; o < n; o++) {
              if (must && !passMust(1, pX[o], pY[o], r, must)) continue;
              keyCircle(pX[o], pY[o], r);
              offer(T.COMPASS, 1, p, q, o, pX[o], pY[o], r, pStep[o] > spq ? pStep[o] : spq);
            }
          }
        }
      }
      if (must) {
        // target objects stay allowed even when they miss the must-pass points
        for (let t = 0; t < NT; t++) {
          if (tSat[t] >= 0 || tKind[t] === 2 || !drawable(t)) continue;
          if (tKind[t] === 0) keyLine(tA[t], tB[t], tC[t]); else keyCircle(tA[t], tB[t], tC[t]);
          offer(DT, tKind[t], DG0, DG1, DG2, tA[t], tB[t], tC[t], depth);
        }
      }
      // canonical order: a move that could have been made right after step d must have a
      // larger key than every move made after step d
      MK[depth] = -1;
      for (let s = depth; s >= 1; s--) { const k = oKey[G + s - 1]; MK[s - 1] = k > MK[s] ? k : MK[s]; }
      let w = genBase;
      const end = genBase + genCnt;
      for (let r = genBase; r < end; r++) {
        if (cKey[r] > MK[cD[r]]) { if (w !== r) copyC(r, w); w++; }
      }
      return w - genBase;
    }

    // ---------- target helpers ----------
    const SX = new Float64Array(256), SY = new Float64Array(256);
    function countOnT(t) {
      let c = 0;
      if (tKind[t] === 0) {
        const a = tA[t], b = tB[t], cc = tC[t];
        for (let p = 0; p < nP; p++) if (Math.abs(a * pX[p] + b * pY[p] - cc) < EPS_ON) c++;
      } else {
        const x = tA[t], y = tB[t], r = tC[t];
        for (let p = 0; p < nP; p++) { const dx = pX[p] - x, dy = pY[p] - y; if (Math.abs(Math.sqrt(dx * dx + dy * dy) - r) < EPS_ON) c++; }
      }
      return c;
    }
    // points where target t meets an existing object but which are not points yet
    function potential(t, maxCount) {
      let ns = 0;
      const k = tKind[t];
      for (let o = 0; o < nO && ns < maxCount; o++) {
        let n;
        if (k === 0) n = oType[o] === 0 ? interLL(tA[t], tB[t], tC[t], oA[o], oB[o], oC[o]) : interLC(tA[t], tB[t], tC[t], oA[o], oB[o], oC[o]);
        else n = oType[o] === 0 ? interLC(oA[o], oB[o], oC[o], tA[t], tB[t], tC[t]) : interCC(tA[t], tB[t], tC[t], oA[o], oB[o], oC[o]);
        for (let i = 0; i < n && ns < maxCount; i++) {
          const x = IX[i], y = IY[i];
          if (oBnd[o] && !inBnd(o, x, y)) continue;
          if (x * x + y * y > R2) continue;
          if (findPoint(x, y) >= 0) continue;
          let dup = false;
          for (let s = 0; s < ns; s++) if (Math.abs(SX[s] - x) < EPS_P && Math.abs(SY[s] - y) < EPS_P) { dup = true; break; }
          if (dup) continue;
          SX[ns] = x; SY[ns] = y; ns++;
        }
      }
      return ns;
    }
    // Lower bound of moves for one target object, line and circle tools only.
    function bE(t) {
      if (tKind[t] === 0) {
        const c = countOnT(t);
        if (c >= 2) return 1;
        const s = potential(t, 2);
        if (c === 1) return s >= 1 ? 2 : 3;
        return s >= 2 ? 2 : 3;
      }
      const cen = findPoint(tA[t], tB[t]);
      const c = countOnT(t);
      if (cen >= 0) return c >= 1 ? 1 : (potential(t, 1) >= 1 ? 2 : 3);
      if (onAnyObj(tA[t], tB[t])) return (c >= 1 || potential(t, 1) >= 1) ? 2 : 3;
      return 3;
    }
    let DT = 0, DG0 = -1, DG1 = -1, DG2 = -1;
    // Can target object t be drawn with one move? Sets DT/DG* to a derivation.
    function drawable(t) {
      if (tKind[t] === 0) {
        const a = tA[t], b = tB[t], c = tC[t];
        let p1 = -1, p2 = -1;
        for (let p = 0; p < nP; p++) {
          if (Math.abs(a * pX[p] + b * pY[p] - c) < EPS_ON) { if (p1 < 0) p1 = p; else { p2 = p; break; } }
        }
        if (tools.line && p2 >= 0) { DT = T.LINE; DG0 = p1; DG1 = p2; DG2 = -1; return true; }
        if (p1 >= 0 && (tools.perp || tools.par)) {
          for (let o = 0; o < nO; o++) {
            if (oType[o] !== 0) continue;
            if (tools.perp && Math.abs(oA[o] * a + oB[o] * b) < 1e-9) { DT = T.PERP; DG0 = o; DG1 = p1; DG2 = -1; return true; }
            if (tools.par && Math.abs(oA[o] * b - oB[o] * a) < 1e-9 && Math.abs(oA[o] * pX[p1] + oB[o] * pY[p1] - oC[o]) > EPS_ON) {
              DT = T.PAR; DG0 = o; DG1 = p1; DG2 = -1; return true;
            }
          }
        }
        if (tools.pb) {
          for (let p = 0; p < nP; p++) {
            const dist = a * pX[p] + b * pY[p] - c;
            if (Math.abs(dist) < EPS_ON) continue;
            const q = findPoint(pX[p] - 2 * dist * a, pY[p] - 2 * dist * b);
            if (q >= 0) { DT = T.PB; DG0 = p < q ? p : q; DG1 = p < q ? q : p; DG2 = -1; return true; }
          }
        }
        if (tools.abis && p1 >= 0) {
          for (let v = 0; v < nP; v++) {
            if (Math.abs(a * pX[v] + b * pY[v] - c) >= EPS_ON) continue;
            const vx = pX[v], vy = pY[v];
            for (let p = 0; p < nP; p++) {
              if (p === v) continue;
              const dist = a * pX[p] + b * pY[p] - c;
              if (Math.abs(dist) < EPS_ON) continue;
              const rx = pX[p] - 2 * dist * a - vx, ry = pY[p] - 2 * dist * b - vy;
              const rl = Math.sqrt(rx * rx + ry * ry);
              for (let q = 0; q < nP; q++) {
                if (q === v || q === p) continue;
                const qx = pX[q] - vx, qy = pY[q] - vy;
                if (Math.abs(rx * qy - ry * qx) / rl < EPS_ON && rx * qx + ry * qy > 0) {
                  DT = T.ABIS; DG0 = p < q ? p : q; DG1 = v; DG2 = p < q ? q : p; return true;
                }
              }
            }
          }
        }
        return false;
      }
      const cx = tA[t], cy = tB[t], r = tC[t];
      const ci = findPoint(cx, cy);
      if (ci < 0) return false;
      if (tools.circle) {
        for (let p = 0; p < nP; p++) {
          const dx = pX[p] - cx, dy = pY[p] - cy;
          if (Math.abs(Math.sqrt(dx * dx + dy * dy) - r) < EPS_ON) { DT = T.CIRCLE; DG0 = ci; DG1 = p; DG2 = -1; return true; }
        }
      }
      if (tools.compass) {
        for (let p = 0; p < nP; p++) for (let q = p + 1; q < nP; q++) {
          const dx = pX[q] - pX[p], dy = pY[q] - pY[p];
          if (Math.abs(Math.sqrt(dx * dx + dy * dy) - r) < EPS_ON) { DT = T.COMPASS; DG0 = p; DG1 = q; DG2 = ci; return true; }
        }
      }
      return false;
    }
    // Points that must become intersections: unsat target points, and centres of unsat
    // target circles (a circle is drawn about an existing centre). Each needs two objects
    // through it. Fills MPX/MPY with points every remaining auxiliary move must pass through.
    let nMust = 0;
    const MPX = new Float64Array(64), MPY = new Float64Array(64);
    function reqBound(r, uo) {
      let h = 0;
      nMust = 0;
      for (let t = 0; t < NT; t++) {
        if (tSat[t] >= 0 || tKind[t] === 0) continue;
        const x = tA[t], y = tB[t];
        if (tKind[t] === 1 && findPoint(x, y) >= 0) continue;
        let k = 0;
        for (let o = 0; o < nO && k < 2; o++) if (isOn(o, x, y)) k++;
        const need = 2 - k;
        let uX = 0;
        for (let u = 0; u < NT; u++) {
          if (tSat[u] >= 0 || tKind[u] === 2 || u === t) continue;
          if (onParams(tKind[u], tA[u], tB[u], tC[u], x, y)) uX++;
        }
        const aux = need - uX;
        const b = uo + (aux > 0 ? aux : 0);
        if (b > h) h = b;
        if (aux > 0 && b === r && nMust < 64) { MPX[nMust] = x; MPY[nMust] = y; nMust++; }
      }
      return h;
    }
    function bound(r, detailed) {
      let uo = 0, ptB = 0, any = false;
      for (let t = 0; t < NT; t++) {
        if (tSat[t] >= 0) continue;
        any = true;
        if (tKind[t] === 2) { const b = onAnyObj(tA[t], tB[t]) ? 1 : 2; if (b > ptB) ptB = b; } else uo++;
      }
      nMust = 0;
      if (!any) return 0;
      let h = uo > ptB ? uo : ptB;
      if (uo > 0 && (detailed || r <= uo + 2)) {
        let anyDr = false, mb = 0;
        for (let t = 0; t < NT; t++) {
          if (tSat[t] >= 0 || tKind[t] === 2) continue;
          const b = eOnly ? bE(t) : (drawable(t) ? 1 : 2);
          if (b === 1) anyDr = true;
          if (b > mb) mb = b;
        }
        if (!anyDr && uo + 1 > h) h = uo + 1;
        if (mb > h) h = mb;
      }
      if (h <= r) { const rb = reqBound(r, uo); if (rb > h) h = rb; }
      return h;
    }
    // ---------- solutions ----------
    const seen = new Set();
    let pending = [], totalSol = 0;
    function record() {
      if (totalSol >= maxSol) return;
      const ks = [];
      for (let o = G; o < nO; o++) ks.push(oKey[o]);
      ks.sort((x, y) => x - y);
      const sig = ks.join(',');
      if (seen.has(sig)) return;
      seen.add(sig);
      totalSol++;
      const steps = [];
      for (let o = G; o < nO; o++) steps.push({ tool: oTool[o], type: oType[o], a: oA[o], b: oB[o], c: oC[o], g: [oG0[o], oG1[o], oG2[o]] });
      const points = new Array(nP);
      for (let p = 0; p < nP; p++) points[p] = [pX[p], pY[p], pStep[p], pSA[p], pSB[p], pGiv[p]];
      pending.push({ id: totalSol, steps, points });
    }

    // ---------- last move ----------
    function tryFinal(step, tool, type, g0, g1, g2, a, b, c, h1, h2) {
      for (let t = 0; t < NT; t++) {
        if (tSat[t] >= 0) continue;
        if (tKind[t] !== 2 || !onParams(type, a, b, c, tA[t], tB[t])) return;
      }
      nodes++;
      save(step);
      addObject(type, a, b, c, 0, -Infinity, Infinity, step, tool, g0, g1, g2, h1, h2);
      if (allSat()) record();
      undo(step);
    }
    function finishPointsE(d) {
      const step = d + 1;
      let t0 = -1;
      for (let t = 0; t < NT; t++) if (tSat[t] < 0) { t0 = t; break; }
      const X = tA[t0], Y = tB[t0];
      const live = nO >= 32 ? -1 : ((1 << nO) - 1);
      const fl = fullBits & live;
      hClear();
      if (tools.line) {
        for (let j = 1; j < nP; j++) {
          const xj = pX[j], yj = pY[j], mj = pMask[j] & fl;
          for (let i = 0; i < j; i++) {
            if (pMask[i] & mj) continue;
            const dx = xj - pX[i], dy = yj - pY[i];
            const L = Math.sqrt(dx * dx + dy * dy);
            if (Math.abs(dx * (Y - pY[i]) - dy * (X - pX[i])) / L > EPS_ON) continue;
            const a = -dy / L, b = dx / L, c = a * xj + b * yj;
            keyLine(a, b, c);
            if (hFind(HK1, HK2) !== -2) continue;
            hPut(HK1, HK2, 0);
            tryFinal(step, T.LINE, 0, i, j, -1, a, b, c, HK1, HK2);
          }
        }
      }
      if (tools.circle) {
        for (let i = 0; i < nP; i++) {
          const xi = pX[i], yi = pY[i], cmi = pCM[i] & live;
          const rx = Math.sqrt((X - xi) * (X - xi) + (Y - yi) * (Y - yi));
          for (let j = 0; j < nP; j++) {
            if (j === i || (cmi & pMask[j])) continue;
            const dx = pX[j] - xi, dy = pY[j] - yi, r = Math.sqrt(dx * dx + dy * dy);
            if (Math.abs(r - rx) > EPS_ON) continue;
            keyCircle(xi, yi, r);
            tryFinal(step, T.CIRCLE, 1, i, j, -1, xi, yi, r, HK1, HK2);
            break;
          }
        }
      }
    }
    function finishPointsGeneric(d) {
      const step = d + 1;
      const base = poolTop;
      const cnt = gen(d);
      poolTop = base + cnt;
      for (let ci = base; ci < base + cnt; ci++) {
        let ok = true;
        for (let t = 0; t < NT; t++) {
          if (tSat[t] >= 0) continue;
          if (!onParams(cType[ci], cA[ci], cB[ci], cC[ci], tA[t], tB[t])) { ok = false; break; }
        }
        if (!ok) continue;
        save(step); applyCand(ci, step);
        if (allSat()) record();
        undo(step);
      }
      poolTop = base;
    }
    // one move left
    function finishOne(d) {
      const step = d + 1;
      let nuo = 0, uo = -1, nup = 0;
      for (let t = 0; t < NT; t++) {
        if (tSat[t] >= 0) continue;
        if (tKind[t] === 2) nup++; else { nuo++; uo = t; }
      }
      if (nuo + nup === 0 || nuo >= 2) return;
      if (nuo === 1) {
        for (let t = 0; t < NT; t++) {
          if (tSat[t] >= 0 || tKind[t] !== 2) continue;
          const x = tA[t], y = tB[t];
          if (!onParams(tKind[uo], tA[uo], tB[uo], tC[uo], x, y) || !onAnyObj(x, y)) return;
        }
        if (!drawable(uo)) return;
        nodes++;
        save(step);
        if (tKind[uo] === 0) keyLine(tA[uo], tB[uo], tC[uo]); else keyCircle(tA[uo], tB[uo], tC[uo]);
        addObject(tKind[uo], tA[uo], tB[uo], tC[uo], 0, -Infinity, Infinity, step, DT, DG0, DG1, DG2, HK1, HK2);
        if (allSat()) record();
        undo(step);
        return;
      }
      for (let t = 0; t < NT; t++) if (tSat[t] < 0 && !onAnyObj(tA[t], tB[t])) return;
      if (eOnly) finishPointsE(d); else finishPointsGeneric(d);
    }
    function candIsTarget(ci, t) { return sameAsTarget(t, cType[ci], cA[ci], cB[ci], cC[ci]); }
    // two moves left: only moves that can still lead to the goal
    function r2(d, base, cnt) {
      const step = d + 1;
      let nuo = 0, nup = 0, t1 = -1, t2 = -1;
      for (let t = 0; t < NT; t++) {
        if (tSat[t] >= 0) continue;
        if (tKind[t] === 2) nup++; else { if (nuo === 0) t1 = t; else t2 = t; nuo++; }
      }
      if (nuo + nup === 0 || nuo >= 3) return;
      if (eOnly && nup === 0) {
        if (nuo === 2) {
          for (let ci = base; ci < base + cnt; ci++) {
            if (!candIsTarget(ci, t1) && !candIsTarget(ci, t2)) continue;
            save(step); applyCand(ci, step); finishOne(step); undo(step);
          }
          return;
        }
        const t = t1;
        if (tKind[t] === 0) {
          const c = countOnT(t);
          if (c >= 2) return;
          const ns = potential(t, 256);
          const need = 2 - c;
          if (ns < need) return;
          for (let ci = base; ci < base + cnt; ci++) {
            const ty = cType[ci], a = cA[ci], b = cB[ci], cc = cC[ci];
            let hits = 0;
            for (let s = 0; s < ns; s++) if (onParams(ty, a, b, cc, SX[s], SY[s])) { if (++hits >= need) break; }
            if (hits < need) continue;
            save(step); applyCand(ci, step); finishOne(step); undo(step);
          }
        } else {
          const cx = tA[t], cy = tB[t];
          const cen = findPoint(cx, cy);
          const c = countOnT(t);
          if (cen >= 0 && c >= 1) return;
          if (cen < 0 && !onAnyObj(cx, cy)) return;
          let ns = 0;
          if (c === 0) { ns = potential(t, 256); if (ns === 0) return; }
          for (let ci = base; ci < base + cnt; ci++) {
            const ty = cType[ci], a = cA[ci], b = cB[ci], cc = cC[ci];
            if (cen < 0 && !onParams(ty, a, b, cc, cx, cy)) continue;
            if (c === 0) {
              let hit = false;
              for (let s = 0; s < ns; s++) if (onParams(ty, a, b, cc, SX[s], SY[s])) { hit = true; break; }
              if (!hit) continue;
            }
            save(step); applyCand(ci, step); finishOne(step); undo(step);
          }
        }
        return;
      }
      // general case
      for (let ci = base; ci < base + cnt; ci++) {
        save(step); applyCand(ci, step); finishOne(step); undo(step);
      }
    }

    // ---------- iterative deepening driver ----------
    const LEAF = 0, NODE = 1;
    const fStart = new Int32Array(SDEP), fCur = new Int32Array(SDEP), fEnd = new Int32Array(SDEP);
    let K = 1, depth = 0, phase = 0, reason = '', iterNodes0 = 0;
    const depthLog = [];
    function enterNode(d) {
      const r = K - d;
      if (allSat()) return LEAF;   // solved with fewer moves: found in an earlier round
      if (r <= 0) return LEAF;
      if (bound(r, false) > r) return LEAF;
      if (r === 1) { finishOne(d); return LEAF; }
      const cnt = gen(d, nMust);
      if (r === 2) {
        const base = genBase;
        poolTop = base + cnt;
        r2(d, base, cnt);
        poolTop = base;
        return LEAF;
      }
      fStart[d] = genBase; fCur[d] = genBase; fEnd[d] = genBase + cnt;
      poolTop = genBase + cnt;
      return NODE;
    }
    function startIteration() {
      restoreInitial();
      poolTop = 0; depth = 0; iterNodes0 = nodes;
      if (enterNode(0) === LEAF) endIteration(); else phase = 1;
    }
    function endIteration() {
      depthLog.push({ K, nodes: nodes - iterNodes0, found: totalSol });
      if (totalSol > 0) { phase = 2; reason = 'found'; }
      else if (K >= maxDepth) { phase = 2; reason = 'exhausted'; }
      else { K++; phase = 0; }
    }
    // starting depth: admissible bound at the root
    {
      const h0 = bound(99, true);
      if (h0 === 0) { phase = 2; reason = 'trivial'; }
      else K = Math.max(1, h0);
      if (K > maxDepth) { phase = 2; reason = 'exhausted'; }
    }
    function run(ms) {
      const tEnd = now() + ms;
      let it = 0;
      while (phase !== 2) {
        if ((++it & 31) === 0 && now() > tEnd) break;
        if (phase === 0) { startIteration(); continue; }
        const d = depth;
        if (fCur[d] < fEnd[d]) {
          const ci = fCur[d]++;
          save(d + 1);
          applyCand(ci, d + 1);
          depth = d + 1;
          if (enterNode(d + 1) === LEAF) { undo(d + 1); depth = d; }
        } else {
          poolTop = fStart[d];
          if (d === 0) { endIteration(); continue; }
          undo(d); depth = d - 1;
        }
        if (totalSol >= maxSol) { phase = 2; reason = 'cap'; }
      }
      return phase === 2;
    }
    function stats() {
      return { K, nodes, solutions: totalSol, done: phase === 2, reason, depthLog: depthLog.slice(), overflow, initialPoints: init.nP };
    }
    function takeSolutions() { const s = pending; pending = []; return s; }
    return { run, stats, takeSolutions };
  }

  return { createSearcher, T, buildMove, intersect, lineThrough, onObj, sameObj };
}
if (typeof module !== 'undefined') module.exports = engineFactory;
