/* Problem description language for the construction searcher. */
function dslFactory() {
  'use strict';
  const DEG = Math.PI / 180;
  const KW = {
    let: 'let', hidden: 'let', '辅助': 'let', '隐藏': 'let', '设': 'let',
    point: 'point', '点': 'point',
    line: 'line', '直线': 'line',
    segment: 'segment', seg: 'segment', '线段': 'segment',
    ray: 'ray', '射线': 'ray',
    circle: 'circle', '圆': 'circle',
    target: 'target', goal: 'target', '目标': 'target',
  };
  const CN_WORDS = ['目标', '直线', '线段', '射线', '辅助', '隐藏', '圆', '点', '设'];

  class DslError extends Error {}
  const fail = (m) => { throw new DslError(m); };
  const isNum = (v) => typeof v === 'number';
  const isPt = (v) => Array.isArray(v);

  function normalizeText(s) {
    return s.replace(/[！-～]/g, (ch) => String.fromCharCode(ch.charCodeAt(0) - 0xFEE0))
      .replace(/、/g, ',').replace(/[−–—]/g, '-').replace(/×/g, '*').replace(/÷/g, '/').replace(/　/g, ' ');
  }
  function splitWord(w) {
    if (!/^[一-鿿]/.test(w)) return [w];
    const out = [];
    let s = w;
    outer: while (s.length) {
      for (const k of CN_WORDS) if (s.startsWith(k)) { out.push(k); s = s.slice(k.length); continue outer; }
      out.push(s); break;
    }
    return out;
  }
  function tokenize(s) {
    const out = [];
    const re = /\s*(?:((?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)|([A-Za-z_π一-鿿][A-Za-z0-9_'一-鿿]*)|([()+\-*/^,=;°:]))/y;
    s = s.trim();
    let i = 0;
    while (i < s.length) {
      re.lastIndex = i;
      const m = re.exec(s);
      if (!m) fail('无法识别：“' + s.slice(i).trim().slice(0, 10) + '”');
      i = re.lastIndex;
      if (m[1] !== undefined) out.push({ t: 'num', v: parseFloat(m[1]) });
      else if (m[2] !== undefined) splitWord(m[2]).forEach((w) => out.push({ t: 'id', v: w }));
      else if (m[3] !== ';') out.push({ t: m[3] });
    }
    return out;
  }

  // ---------- expression parser ----------
  function Parser(tk) { this.tk = tk; this.pos = 0; }
  Parser.prototype = {
    peek() { return this.tk[this.pos]; },
    next() { return this.tk[this.pos++]; },
    is(t) { const k = this.tk[this.pos]; return k && k.t === t; },
    expect(t) { const k = this.next(); if (!k || k.t !== t) fail('这里应为 “' + t + '”'); },
    ident() { const k = this.next(); if (!k || k.t !== 'id') fail('这里应为名字'); return k.v; },
    end() { if (this.pos < this.tk.length) fail('多余的内容：“' + tokStr(this.tk[this.pos]) + '”'); },
    expr() {
      let l = this.term();
      while (this.is('+') || this.is('-')) { const op = this.next().t; l = { k: 'bin', op, l, r: this.term() }; }
      return l;
    },
    term() {
      let l = this.unary();
      while (this.is('*') || this.is('/')) { const op = this.next().t; l = { k: 'bin', op, l, r: this.unary() }; }
      return l;
    },
    unary() {
      if (this.is('-')) { this.next(); return { k: 'neg', e: this.unary() }; }
      if (this.is('+')) { this.next(); return this.unary(); }
      const b = this.primary();
      if (this.is('^')) { this.next(); return { k: 'bin', op: '^', l: b, r: this.unary() }; }
      return b;
    },
    primary() {
      const k = this.next();
      if (!k) fail('表达式不完整');
      if (k.t === 'num') { if (this.is('°')) this.next(); return { k: 'num', v: k.v }; }
      if (k.t === 'id') {
        if (this.is('(')) {
          this.next();
          const args = [];
          if (!this.is(')')) { args.push(this.expr()); while (this.is(',')) { this.next(); args.push(this.expr()); } }
          this.expect(')');
          return { k: 'call', name: k.v, args };
        }
        return { k: 'id', name: k.v };
      }
      if (k.t === '(') {
        const a = this.expr();
        if (this.is(',')) { this.next(); const b = this.expr(); this.expect(')'); return { k: 'tuple', a, b }; }
        this.expect(')');
        return a;
      }
      fail('意外的符号 “' + tokStr(k) + '”');
    },
  };
  function tokStr(k) { return k.t === 'num' || k.t === 'id' ? String(k.v) : k.t; }
  function hasRef(n) {
    if (n.k === 'id') return !(n.name === 'pi' || n.name === 'π');
    if (n.k === 'call') return n.args.some(hasRef);
    if (n.k === 'bin') return hasRef(n.l) || hasRef(n.r);
    if (n.k === 'neg') return hasRef(n.e);
    if (n.k === 'tuple') return hasRef(n.a) || hasRef(n.b);
    return false;
  }

  // ---------- geometry for definitions ----------
  function foot(P, A, B) {
    const dx = B[0] - A[0], dy = B[1] - A[1], L2 = dx * dx + dy * dy;
    if (L2 < 1e-24) fail('直线的两个点重合');
    const t = ((P[0] - A[0]) * dx + (P[1] - A[1]) * dy) / L2;
    return [A[0] + t * dx, A[1] + t * dy];
  }
  function lineInter(A, B, C, D) {
    const d1x = B[0] - A[0], d1y = B[1] - A[1], d2x = D[0] - C[0], d2y = D[1] - C[1];
    const den = d1x * d2y - d1y * d2x;
    if (Math.abs(den) < 1e-14) fail('两直线平行，没有交点');
    const t = ((C[0] - A[0]) * d2y - (C[1] - A[1]) * d2x) / den;
    return [A[0] + t * d1x, A[1] + t * d1y];
  }
  const dist = (P, Q) => Math.hypot(Q[0] - P[0], Q[1] - P[1]);
  const FN = {};
  function def(names, sig, f) { for (const n of names) FN[n] = { sig, f }; }
  def(['mid', 'midpoint', '中点'], 'pp', (P, Q) => [(P[0] + Q[0]) / 2, (P[1] + Q[1]) / 2]);
  def(['rot', 'rotate', '旋转'], 'ppn', (P, O, d) => {
    const c = Math.cos(d * DEG), s = Math.sin(d * DEG), x = P[0] - O[0], y = P[1] - O[1];
    return [O[0] + c * x - s * y, O[1] + s * x + c * y];
  });
  def(['refl', 'reflect', '对称'], 'ppp', (P, A, B) => { const f = foot(P, A, B); return [2 * f[0] - P[0], 2 * f[1] - P[1]]; });
  def(['foot', '垂足'], 'ppp', foot);
  def(['inter', 'intersect', '交点'], 'pppp', lineInter);
  def(['along', 'lerp'], 'ppn', (A, B, t) => [A[0] + t * (B[0] - A[0]), A[1] + t * (B[1] - A[1])]);
  def(['scale', 'homothety', '位似'], 'ppn', (P, O, k) => [O[0] + k * (P[0] - O[0]), O[1] + k * (P[1] - O[1])]);
  def(['polar'], 'pnn', (O, r, d) => [O[0] + r * Math.cos(d * DEG), O[1] + r * Math.sin(d * DEG)]);
  def(['centroid', '重心'], 'ppp', (A, B, C) => [(A[0] + B[0] + C[0]) / 3, (A[1] + B[1] + C[1]) / 3]);
  def(['circumcenter', '外心'], 'ppp', (A, B, C) => {
    const d = 2 * (A[0] * (B[1] - C[1]) + B[0] * (C[1] - A[1]) + C[0] * (A[1] - B[1]));
    if (Math.abs(d) < 1e-14) fail('三点共线，没有外心');
    const a2 = A[0] ** 2 + A[1] ** 2, b2 = B[0] ** 2 + B[1] ** 2, c2 = C[0] ** 2 + C[1] ** 2;
    return [(a2 * (B[1] - C[1]) + b2 * (C[1] - A[1]) + c2 * (A[1] - B[1])) / d, (a2 * (C[0] - B[0]) + b2 * (A[0] - C[0]) + c2 * (B[0] - A[0])) / d];
  });
  def(['incenter', '内心'], 'ppp', (A, B, C) => {
    const a = dist(B, C), b = dist(A, C), c = dist(A, B), s = a + b + c;
    if (s < 1e-14) fail('三点重合');
    return [(a * A[0] + b * B[0] + c * C[0]) / s, (a * A[1] + b * B[1] + c * C[1]) / s];
  });
  def(['orthocenter', '垂心'], 'ppp', (A, B, C) => lineInter(A, foot(A, B, C), B, foot(B, A, C)));
  def(['lci'], 'ppppn', (A, B, O, P, k) => {
    const r = dist(O, P), dx = B[0] - A[0], dy = B[1] - A[1], L = Math.hypot(dx, dy);
    if (L < 1e-14) fail('直线的两个点重合');
    const ux = dx / L, uy = dy / L, fx = A[0] - O[0], fy = A[1] - O[1];
    const bb = fx * ux + fy * uy, cc = fx * fx + fy * fy - r * r, disc = bb * bb - cc;
    if (disc < -1e-12) fail('直线与圆没有交点');
    const s = Math.sqrt(Math.max(0, disc)), t = k >= 2 ? -bb + s : -bb - s;
    return [A[0] + t * ux, A[1] + t * uy];
  });
  def(['cci'], 'ppppn', (O1, P1, O2, P2, k) => {
    const r1 = dist(O1, P1), r2 = dist(O2, P2), dx = O2[0] - O1[0], dy = O2[1] - O1[1], d = Math.hypot(dx, dy);
    if (d < 1e-14 || d > r1 + r2 + 1e-12 || d < Math.abs(r1 - r2) - 1e-12) fail('两圆没有交点');
    const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, r1 * r1 - a * a));
    const mx = O1[0] + a * dx / d, my = O1[1] + a * dy / d, sg = k >= 2 ? -1 : 1;
    return [mx - sg * h * dy / d, my + sg * h * dx / d];
  });
  def(['tangent', '切点'], 'pppn', (P, O, A, k) => {
    const r = dist(O, A), d = dist(O, P);
    if (d <= r + 1e-12) fail('点不在圆外，没有切线');
    const ang = Math.atan2(P[1] - O[1], P[0] - O[0]), al = Math.acos(r / d) * (k >= 2 ? -1 : 1);
    return [O[0] + r * Math.cos(ang + al), O[1] + r * Math.sin(ang + al)];
  });
  def(['dist', '距离'], 'pp', dist);
  def(['angle', '角'], 'ppp', (A, O, B) => {
    const u = Math.atan2(A[1] - O[1], A[0] - O[0]), v = Math.atan2(B[1] - O[1], B[0] - O[0]);
    let x = Math.abs(u - v) / DEG; if (x > 180) x = 360 - x; return x;
  });
  def(['sqrt'], 'n', Math.sqrt);
  def(['abs'], 'n', Math.abs);
  def(['sin'], 'n', (x) => Math.sin(x * DEG));
  def(['cos'], 'n', (x) => Math.cos(x * DEG));
  def(['tan'], 'n', (x) => Math.tan(x * DEG));
  def(['asin'], 'n', (x) => Math.asin(x) / DEG);
  def(['acos'], 'n', (x) => Math.acos(x) / DEG);
  def(['atan'], 'n', (x) => Math.atan(x) / DEG);
  def(['atan2'], 'nn', (y, x) => Math.atan2(y, x) / DEG);
  def(['x'], 'p', (P) => P[0]);
  def(['y'], 'p', (P) => P[1]);

  // ---------- compile ----------
  function compile(text, opt) {
    opt = opt || {};
    const rng = opt.rng || null, amp = opt.amp || 0;
    const pts = new Map(), order = [];
    const objects = [], targets = [], errors = [];
    function ev(n) {
      switch (n.k) {
        case 'num': return n.v;
        case 'id': {
          if (n.name === 'pi' || n.name === 'π') return Math.PI;
          const p = pts.get(n.name);
          if (!p) fail('未定义的点：' + n.name);
          return [p.x, p.y];
        }
        case 'tuple': {
          const a = ev(n.a), b = ev(n.b);
          if (!isNum(a) || !isNum(b)) fail('坐标应为数字');
          return [a, b];
        }
        case 'neg': { const v = ev(n.e); return isNum(v) ? -v : [-v[0], -v[1]]; }
        case 'bin': {
          const a = ev(n.l), b = ev(n.r);
          if (n.op === '+' || n.op === '-') {
            const s = n.op === '+' ? 1 : -1;
            if (isNum(a) && isNum(b)) return a + s * b;
            if (isPt(a) && isPt(b)) return [a[0] + s * b[0], a[1] + s * b[1]];
            fail('不能把点和数相加减');
          }
          if (n.op === '*') {
            if (isNum(a) && isNum(b)) return a * b;
            if (isNum(a) && isPt(b)) return [a * b[0], a * b[1]];
            if (isPt(a) && isNum(b)) return [a[0] * b, a[1] * b];
            fail('两个点不能相乘');
          }
          if (n.op === '/') {
            if (!isNum(b)) fail('除数应为数字');
            if (Math.abs(b) < 1e-300) fail('除以零');
            return isNum(a) ? a / b : [a[0] / b, a[1] / b];
          }
          if (n.op === '^') { if (!isNum(a) || !isNum(b)) fail('乘方只用于数字'); return Math.pow(a, b); }
          break;
        }
        case 'call': {
          const f = FN[n.name.toLowerCase()] || FN[n.name];
          if (!f) fail('未知函数：' + n.name);
          if (n.args.length !== f.sig.length) fail(n.name + ' 需要 ' + f.sig.length + ' 个参数');
          const args = n.args.map(ev);
          for (let i = 0; i < args.length; i++) {
            if (f.sig[i] === 'p' && !isPt(args[i])) fail(n.name + ' 的第 ' + (i + 1) + ' 个参数应为点');
            if (f.sig[i] === 'n' && !isNum(args[i])) fail(n.name + ' 的第 ' + (i + 1) + ' 个参数应为数字');
          }
          const v = f.f.apply(null, args);
          if (isNum(v) ? !isFinite(v) : !(isFinite(v[0]) && isFinite(v[1]))) fail(n.name + ' 的结果无效');
          return v;
        }
      }
      fail('无法计算');
    }
    function definePoint(name, ast, hidden) {
      if (pts.has(name)) fail('点 ' + name + ' 重复定义');
      if (KW[name.toLowerCase()] || KW[name]) fail('不能用关键字 ' + name + ' 作点名');
      if (FN[name.toLowerCase()] && name.length > 1) fail('不能用函数名 ' + name + ' 作点名');
      let v = ev(ast);
      if (!isPt(v)) fail('点 ' + name + ' 的值应为坐标');
      const free = ast.k === 'tuple' && !hasRef(ast);
      if (free && rng && amp) v = [v[0] + (rng() * 2 - 1) * amp, v[1] + (rng() * 2 - 1) * amp];
      pts.set(name, { x: v[0], y: v[1], hidden, free });
      order.push(name);
    }
    function label(ast) { return ast.k === 'id' ? ast.name : null; }
    function splitNames(s, k) {
      // split an identifier like "AB" into k defined point names
      const res = [];
      function go(i, left) {
        if (i === s.length) return left === 0;
        if (left === 0) return false;
        for (let j = s.length; j > i; j--) {
          const n = s.slice(i, j);
          if (pts.has(n)) { res.push(n); if (go(j, left - 1)) return true; res.pop(); }
        }
        return false;
      }
      return go(0, k) ? res : null;
    }
    function pointArg(P) {
      if (P.is(',')) P.next();
      if (!P.peek()) fail('缺少点');
      const ast = P.expr();
      const v = ev(ast);
      if (!isPt(v)) fail('这里应为点');
      return { v, name: label(ast) };
    }
    function pointArgs(P, k) {
      const t = P.peek();
      if (t && t.t === 'id' && !pts.has(t.v) && P.pos === P.tk.length - 1) {
        const parts = splitNames(t.v, k);
        if (parts) { P.next(); return parts.map((n) => ({ v: [pts.get(n).x, pts.get(n).y], name: n })); }
      }
      const out = [];
      for (let i = 0; i < k; i++) out.push(pointArg(P));
      return out;
    }
    function circleArgs(P) {
      const t = P.peek();
      let c, thr = null, r;
      if (t && t.t === 'id' && !pts.has(t.v) && P.pos === P.tk.length - 1) {
        const parts = splitNames(t.v, 2);
        if (parts) {
          P.next();
          c = { v: [pts.get(parts[0]).x, pts.get(parts[0]).y], name: parts[0] };
          thr = { v: [pts.get(parts[1]).x, pts.get(parts[1]).y], name: parts[1] };
          return { c: c.v, r: dist(c.v, thr.v), cname: c.name, tname: thr.name };
        }
      }
      c = pointArg(P);
      if (P.is(',')) P.next();
      const k = P.peek();
      if (k && k.t === 'id' && /^(r|radius|半径)$/i.test(k.v) && P.tk[P.pos + 1] && (P.tk[P.pos + 1].t === '=' || P.tk[P.pos + 1].t === ':')) {
        P.pos += 2;
        r = ev(P.expr());
        if (!isNum(r)) fail('半径应为数字');
      } else {
        if (!P.peek()) fail('圆需要圆心和经过的点（或 r=半径）');
        const ast = P.expr(), v = ev(ast);
        if (isNum(v)) r = v;
        else { thr = { v, name: label(ast) }; r = dist(c.v, v); }
      }
      if (!(r > 1e-12)) fail('半径应大于 0');
      return { c: c.v, r, cname: c.name, tname: thr ? thr.name : null };
    }
    const KIND_CN = { line: '直线', segment: '线段', ray: '射线' };
    function statement(tk) {
      const P = new Parser(tk);
      const w0 = tk[0];
      if (w0.t !== 'id') fail('每行应以点名或关键字开头');
      const kw = KW[w0.v.toLowerCase()] || KW[w0.v];
      if (kw === 'let') {
        P.pos = 1; const name = P.ident(); P.expect('='); const ast = P.expr(); P.end(); definePoint(name, ast, true); return;
      }
      if (!kw && tk[1] && tk[1].t === '=') { P.pos = 2; const ast = P.expr(); P.end(); definePoint(w0.v, ast, false); return; }
      if (kw === 'point') { P.pos = 1; const name = P.ident(); P.expect('='); const ast = P.expr(); P.end(); definePoint(name, ast, false); return; }
      if (kw === 'line' || kw === 'segment' || kw === 'ray') {
        P.pos = 1;
        const [a, b] = pointArgs(P, 2); P.end();
        if (dist(a.v, b.v) < 1e-12) fail('两个点重合');
        const nm = a.name && b.name ? a.name + b.name : '';
        objects.push({ kind: kw, p1: a.v, p2: b.v, label: KIND_CN[kw] + (nm ? ' ' + nm : '') });
        return;
      }
      if (kw === 'circle') {
        P.pos = 1;
        const c = circleArgs(P); P.end();
        objects.push({ kind: 'circle', c: c.c, r: c.r, label: '⊙' + (c.cname || '') });
        return;
      }
      if (kw === 'target') {
        P.pos = 1;
        const s = P.peek();
        const sub = s && s.t === 'id' ? (KW[s.v.toLowerCase()] || KW[s.v]) : null;
        if (sub === 'line' || sub === 'segment' || sub === 'ray') {
          P.next();
          const [a, b] = pointArgs(P, 2); P.end();
          if (dist(a.v, b.v) < 1e-12) fail('两个点重合');
          const nm = a.name && b.name ? a.name + b.name : '';
          targets.push({ kind: 'line', p1: a.v, p2: b.v, label: (sub === 'segment' ? '线段 ' : '直线 ') + nm });
          return;
        }
        if (sub === 'circle') {
          P.next();
          const c = circleArgs(P); P.end();
          targets.push({ kind: 'circle', c: c.c, r: c.r, label: '⊙' + (c.cname || '') });
          return;
        }
        if (sub === 'point') {
          P.next();
          const a = pointArg(P); P.end();
          targets.push({ kind: 'point', p: a.v, label: '点 ' + (a.name || ''), name: a.name });
          return;
        }
        fail('target 后应写 line、segment、circle 或 point');
      }
      fail('不认识的开头：' + w0.v);
    }
    const lines = text.split(/\r?\n/);
    for (let li = 0; li < lines.length; li++) {
      let raw = normalizeText(lines[li]);
      const h = raw.indexOf('#'); if (h >= 0) raw = raw.slice(0, h);
      const sl = raw.indexOf('//'); if (sl >= 0) raw = raw.slice(0, sl);
      if (!raw.trim()) continue;
      try { statement(tokenize(raw)); }
      catch (e) { if (e instanceof DslError) errors.push({ line: li + 1, msg: e.message }); else throw e; }
    }
    if (!errors.length) {
      if (!targets.length) errors.push({ line: 0, msg: '还没有目标：用 target 写出要作的直线、圆或点' });
      if (![...pts.values()].some((p) => !p.hidden)) errors.push({ line: 0, msg: '至少需要一个可用的已知点' });
    }
    return {
      points: order.map((n) => Object.assign({ name: n }, pts.get(n))),
      objects, targets, errors,
    };
  }

  // ---------- normalisation for the engine ----------
  function transformOf(comp) {
    const xy = [];
    comp.points.forEach((p) => xy.push([p.x, p.y]));
    const ext = (c, r) => { xy.push([c[0] - r, c[1]], [c[0] + r, c[1]], [c[0], c[1] - r], [c[0], c[1] + r]); };
    comp.objects.forEach((o) => { if (o.kind === 'circle') ext(o.c, o.r); else xy.push(o.p1, o.p2); });
    comp.targets.forEach((t) => {
      if (t.kind === 'line') xy.push(t.p1, t.p2);
      else if (t.kind === 'circle') ext(t.c, t.r);
      else xy.push(t.p);
    });
    let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
    xy.forEach(([x, y]) => { minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y); });
    const cx = (minx + maxx) / 2, cy = (miny + maxy) / 2;
    let s = 0;
    xy.forEach(([x, y]) => { s = Math.max(s, Math.hypot(x - cx, y - cy)); });
    if (!(s > 1e-12)) s = 1;
    return { cx, cy, s };
  }
  function lineObj(p1, p2) {
    const dx = p2[0] - p1[0], dy = p2[1] - p1[1], L = Math.hypot(dx, dy);
    const a = -dy / L, b = dx / L;
    return { a, b, c: a * p1[0] + b * p1[1], t1: -b * p1[0] + a * p1[1], t2: -b * p2[0] + a * p2[1] };
  }
  function engineProblem(comp, tf, region) {
    const N = (p) => [(p[0] - tf.cx) / tf.s, (p[1] - tf.cy) / tf.s];
    const points = comp.points.filter((p) => !p.hidden).map((p) => { const v = N([p.x, p.y]); return { x: v[0], y: v[1], name: p.name }; });
    const objects = comp.objects.map((o) => {
      if (o.kind === 'circle') { const c = N(o.c); return { type: 1, a: c[0], b: c[1], c: o.r / tf.s, bounded: 0, t0: -Infinity, t1: Infinity, label: o.label, kind: o.kind }; }
      const L = lineObj(N(o.p1), N(o.p2));
      let t0 = -Infinity, t1 = Infinity, bounded = 0;
      if (o.kind === 'segment') { t0 = Math.min(L.t1, L.t2); t1 = Math.max(L.t1, L.t2); bounded = 1; }
      if (o.kind === 'ray') { bounded = 1; if (L.t2 > L.t1) t0 = L.t1; else t1 = L.t1; }
      return { type: 0, a: L.a, b: L.b, c: L.c, bounded, t0, t1, label: o.label, kind: o.kind };
    });
    const targets = comp.targets.map((t) => {
      if (t.kind === 'line') { const L = lineObj(N(t.p1), N(t.p2)); return { kind: 0, a: L.a, b: L.b, c: L.c, label: t.label }; }
      if (t.kind === 'circle') { const c = N(t.c); return { kind: 1, a: c[0], b: c[1], c: t.r / tf.s, label: t.label }; }
      const p = N(t.p); return { kind: 2, a: p[0], b: p[1], c: 0, label: t.label };
    });
    return { points, objects, targets, region };
  }

  return { compile, transformOf, engineProblem, tokenize };
}
if (typeof module !== 'undefined') module.exports = dslFactory;
