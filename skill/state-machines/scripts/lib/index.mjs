// src/formal/types.ts
var MAX_MICRO_STEPS = 64;
function isActive(regionsByName, c, ref) {
  if (!ref) return true;
  const dot = ref.indexOf(".");
  const region2 = ref.slice(0, dot);
  if (c[region2] !== ref.slice(dot + 1)) return false;
  return isActive(regionsByName, c, regionsByName.get(region2)?.parent);
}
function normalize(model, c) {
  const byName = new Map(model.regions.map((r) => [r.name, r]));
  const out = { ...c };
  for (const r of model.regions) if (r.parent && !isActive(byName, out, r.parent)) out[r.name] = r.initial;
  return out;
}
function react(model, pre, event) {
  const byName = new Map(model.regions.map((r) => [r.name, r]));
  const next = { ...pre };
  const fired = [];
  const emits = [];
  for (const r of model.regions) {
    if (!isActive(byName, next, r.parent)) continue;
    const ts = model.transitions.filter(
      (t2) => t2.region === r.name && t2.event === event && (t2.from === "*" || t2.from === next[r.name]) && (!t2.guard || t2.guard(pre))
    );
    if (ts.length > 1) throw new Error(`nondeterministic: ${ts.length} transitions in ${r.name} for ${event} at ${JSON.stringify(pre)}`);
    const t = ts[0];
    if (!t) continue;
    next[r.name] = t.to;
    fired.push(t);
    if (t.emits) emits.push(...t.emits);
  }
  return { config: normalize(model, next), fired, emits };
}
function step(model, config, event) {
  let c = config;
  const fired = [];
  const processed = [];
  const pending = [];
  const queue = [event];
  for (let n = 0; queue.length; n++) {
    if (n >= MAX_MICRO_STEPS) throw new Error(`endless S chain starting at ${event}`);
    const e = queue.shift();
    const r = react(model, c, e);
    if (r.fired.length) processed.push(e);
    c = r.config;
    fired.push(...r.fired);
    for (const em of r.emits) (em.channel === "S" ? queue : pending).push(em.event);
  }
  return { config: c, fired, processed, pending };
}
function enabledEvents(model, c, candidates = model.externalEvents) {
  return candidates.filter((e) => react(model, c, e).fired.length > 0);
}

// src/formal/build.ts
var region = (name, machine, states2, initial, parent) => ({ name, machine, states: states2, initial, ...parent ? { parent } : {} });
var is = (r, ...states2) => (c) => states2.includes(c[r]);
var and = (...gs) => (c) => gs.every((g) => g(c));
var or = (...gs) => (c) => gs.some((g) => g(c));
var not = (g) => (c) => !g(c);
var A = (...events) => events.map((event) => ({ event, channel: "A" }));
var S = (...events) => events.map((event) => ({ event, channel: "S" }));
function transitions() {
  const list = [];
  const t = (ids, region2, from, to, event, guard, emits) => {
    for (const e of [event].flat()) for (const f of [from].flat()) list.push({ ids, region: region2, from: f, to, event: e, guard, emits });
  };
  return { list, t };
}
function withExternalDeliveries(model) {
  return { ...model, transitions: model.transitions.map((t) => ({ ...t, emits: t.emits?.filter((e) => e.channel === "S") })) };
}
function machineTransitionIds(machineDocs) {
  const known = /* @__PURE__ */ new Set();
  for (const { nn: given, name, text } of machineDocs) {
    const nn = given ?? /(\d\d)-[^/\\]*$/.exec(name ?? "")?.[1];
    if (!nn) throw new Error(`machine without NN (pass { nn } or a name NN-element.md): ${name ?? "?"}`);
    for (const [, body] of text.matchAll(/^##+ [^\n]*Transi(?:[çc]|tion)[^\n]*$([\s\S]*?)(?=^## |(?![\s\S]))/gm))
      for (const line of body.split("\n")) {
        const m = /^\|\s*([A-Za-z]?\d+(?:\.[A-Za-z0-9]+)*)\s*\|/.exec(line);
        if (m) known.add(`${nn}#${m[1]}`);
      }
  }
  return known;
}
function missingModelIds(model, machineDocs) {
  const known = machineTransitionIds(machineDocs);
  return [.../* @__PURE__ */ new Set([...model.transitions.flatMap((t) => t.ids), ...model.ignoredIds ?? []])].filter((id) => !known.has(id)).sort();
}
function unmodeledMachineIds(model, machineDocs, outside = []) {
  const inModel = /* @__PURE__ */ new Set([...model.transitions.flatMap((t) => t.ids), ...model.ignoredIds ?? []]);
  const removed = new Set(machineDocs.flatMap((d) => [...machineTransitionIds([{ ...d, text: d.text.split("\n").filter((l) => /\((?:removed|removida)/.test(l) || /^#/.test(l)).join("\n") }])]));
  return [...machineTransitionIds(machineDocs)].filter((id) => !inModel.has(id) && !removed.has(id) && !outside.includes(id)).sort();
}

// src/formal/explore.ts
var qKey = (q) => q.map((i) => i.d ? `${i.e}*` : i.e).join(",");
var sortQ = (q) => q.sort((a, b) => a.e === b.e ? Number(a.d) - Number(b.d) : a.e < b.e ? -1 : 1);
function restrict(model, events) {
  const seen = new Set(events);
  for (let grew = true; grew; ) {
    grew = false;
    for (const t of model.transitions)
      if (seen.has(t.event)) {
        for (const em of t.emits || []) if (!seen.has(em.event)) {
          seen.add(em.event);
          grew = true;
        }
      }
  }
  return { ...model, transitions: model.transitions.filter((t) => seen.has(t.event)) };
}
function explore(model, scenario, opts) {
  const t0 = Date.now();
  const m = restrict(model, [...scenario.setup || [], ...scenario.alphabet]);
  const names = m.regions.map((r) => r.name);
  const cKey = (c) => names.map((n) => c[n]).join(",");
  const cache = /* @__PURE__ */ new Map();
  const cachedStep = (c, e) => {
    const k = `${cKey(c)}#${e}`;
    let r = cache.get(k);
    if (!r) {
      try {
        r = step(m, c, e);
      } catch (err) {
        r = err;
      }
      cache.set(k, r);
    }
    if (r instanceof Error) throw r;
    return r;
  };
  const project = (h, processed) => {
    let out = h;
    for (const e of processed) if (opts.historyEvents.has(e) && out[out.length - 1] !== e) out = [...out, e];
    return out;
  };
  const diff = (a, b) => names.filter((n) => a[n] !== b[n]).map((n) => `${n}: ${a[n]}\u2192${b[n]}`);
  const prefix = [];
  let c0 = m.initial();
  let h0 = [];
  for (const e of scenario.setup || []) {
    const fifo2 = [e];
    while (fifo2.length) {
      const ev = fifo2.shift();
      const r = step(m, c0, ev);
      prefix.push({ kind: "setup", event: ev, changes: diff(c0, r.config), emitted: r.pending });
      c0 = r.config;
      h0 = project(h0, r.processed);
      fifo2.push(...r.pending);
    }
  }
  const key = (n) => `${cKey(n.c)}|${qKey(n.q)}|${n.h.join(",")}|${n.ext}`;
  const nodes = /* @__PURE__ */ new Map();
  const rootKey = key({ c: c0, q: [], h: h0, ext: 0 });
  nodes.set(rootKey, { c: c0, q: [], h: h0, ext: 0, depth: 0, parent: null, action: null });
  const traceOf = (k) => {
    const steps = [];
    for (let n = nodes.get(k); n.parent; ) {
      const p = nodes.get(n.parent);
      const a = n.action;
      steps.unshift({ kind: a.kind, event: a.event, changes: diff(p.c, n.c), emitted: a.emitted });
      n = p;
    }
    return [...prefix, ...steps];
  };
  const violations = /* @__PURE__ */ new Map();
  const modelErrors = [];
  const causesOf = (k) => {
    const out = /* @__PURE__ */ new Set();
    for (let n = nodes.get(k); n.parent; n = nodes.get(n.parent)) if (n.action.kind !== "deliver") out.add(`${n.action.kind} ${n.action.event}`);
    return out;
  };
  const check = (k, n) => {
    for (const inv of m.invariants) {
      const found = violations.get(inv.id) || [];
      if (found.length >= (opts.maxPerInvariant ?? 1)) continue;
      if (inv.checkAt === "quiescent" && n.q.length) continue;
      if (inv.holds(n.c, n.h)) continue;
      const causes = causesOf(k);
      if (found.some((v) => v.causes.every((x) => causes.has(x)))) continue;
      found.push({ invariant: inv.id, length: n.depth, causes: [...causes], trace: traceOf(k), config: n.c, pendingAtEnd: n.q.map((i) => i.e) });
      violations.set(inv.id, found);
    }
  };
  check(rootKey, nodes.get(rootKey));
  let frontier = [rootKey];
  let edges = 0;
  let pruned = 0;
  let truncated = false;
  let maxDepthReached = 0;
  const allowed = new Set(scenario.alphabet);
  const add = (parentKey, parent, next, action, out) => {
    edges++;
    if (next.q.length > opts.maxQueue) {
      pruned++;
      return;
    }
    sortQ(next.q);
    const k = key(next);
    if (nodes.has(k)) return;
    if (nodes.size >= opts.maxStates) {
      truncated = true;
      return;
    }
    const n = { ...next, depth: parent.depth + 1, parent: parentKey, action };
    nodes.set(k, n);
    maxDepthReached = Math.max(maxDepthReached, n.depth);
    check(k, n);
    out.push(k);
  };
  while (frontier.length && !truncated) {
    const next = [];
    for (const k of frontier) {
      const n = nodes.get(k);
      if (n.depth >= opts.maxDepth) continue;
      const apply = (e, q, ext, kind) => {
        let r;
        try {
          r = cachedStep(n.c, e);
        } catch (err) {
          if (modelErrors.length < 5) modelErrors.push({ message: err.message, trace: [...traceOf(k), { kind, event: e, changes: [], emitted: [] }] });
          return;
        }
        if (kind === "external" && !r.fired.length) return;
        add(k, n, { c: r.config, q: [...q, ...r.pending.map((e2) => ({ e: e2, d: false }))], h: project(n.h, r.processed), ext }, { kind, event: e, emitted: r.pending }, next);
      };
      n.q.forEach((it, i) => {
        if (i > 0 && n.q[i - 1].e === it.e && n.q[i - 1].d === it.d) return;
        const rest = n.q.filter((_, j) => j !== i);
        apply(it.e, rest, n.ext, "deliver");
        if (!it.d && opts.faults.canDuplicate(it.e))
          add(k, n, { c: n.c, q: [...rest, { e: it.e, d: true }, { e: it.e, d: true }], h: n.h, ext: n.ext }, { kind: "duplicate", event: it.e, emitted: [] }, next);
        if (opts.faults.canDrop(it.e)) add(k, n, { c: n.c, q: rest, h: n.h, ext: n.ext }, { kind: "drop", event: it.e, emitted: [] }, next);
      });
      if (n.ext < scenario.maxExternal) for (const e of allowed) apply(e, n.q, n.ext + 1, "external");
    }
    frontier = next;
  }
  return {
    scenario: scenario.name,
    faults: opts.faults.name,
    states: nodes.size,
    edges,
    pruned,
    truncated,
    maxDepthReached,
    violations: [...violations.values()].flat().sort((a, b) => a.invariant.localeCompare(b.invariant, "en", { numeric: true }) || a.length - b.length),
    modelErrors,
    ms: Date.now() - t0,
    outsideAlphabet: model.externalEvents.filter((e) => !scenario.alphabet.includes(e) && !(scenario.setup || []).includes(e))
  };
}
function formatTrace(trace2) {
  const verb = { external: "", deliver: "deliver ", duplicate: "DUPLICATE ", drop: "DROP ", setup: "(setup) " };
  return trace2.map((s) => {
    const extra = [s.changes.length ? s.changes.join("; ") : "", s.emitted.length ? `emits ${s.emitted.join(", ")}` : ""].filter(Boolean).join(" \xB7 ");
    return `${verb[s.kind]}${s.event}${extra ? ` \u2014 ${extra}` : ""}`;
  });
}

// src/formal/bisim.ts
var TAU = "\u03C4";
function tauClosure(lts) {
  return lts.out.map((_, s) => {
    const seen = /* @__PURE__ */ new Set([s]);
    const stack = [s];
    while (stack.length) {
      const u = stack.pop();
      for (const [a, v] of lts.out[u]) if (a === TAU && !seen.has(v)) seen.add(v), stack.push(v);
    }
    return [...seen];
  });
}
function bisimulation(lts, weak = true) {
  const n = lts.label.length;
  const clo = weak ? tauClosure(lts) : null;
  let block = renumber(lts.label);
  let count = countOf(block);
  for (; ; ) {
    const after = weak ? clo.map((c) => [...new Set(c.map((v) => block[v]))]) : block.map((b) => [b]);
    const sigs = new Array(n);
    for (let s = 0; s < n; s++) {
      const moves = /* @__PURE__ */ new Set();
      for (const u of weak ? clo[s] : [s]) {
        if (weak) moves.add(`${TAU}:${block[u]}`);
        for (const [a, v] of lts.out[u]) {
          if (weak && a === TAU) continue;
          for (const b of after[v]) moves.add(`${a}:${b}`);
        }
      }
      sigs[s] = `${block[s]}|${[...moves].sort().join(",")}`;
    }
    const next = renumber(sigs);
    const nextCount = countOf(next);
    if (nextCount === count) return next;
    block = next;
    count = nextCount;
  }
}
function renumber(keys) {
  const ids = /* @__PURE__ */ new Map();
  return keys.map((k) => ids.has(k) ? ids.get(k) : (ids.set(k, ids.size), ids.size - 1));
}
var countOf = (block) => block.reduce((m, b) => Math.max(m, b + 1), 0);
function makeSettle(model) {
  const names = model.regions.map((r) => r.name);
  const ckey = (c) => names.map((r) => c[r]).join(",");
  const live = new Set(model.transitions.map((t) => t.event));
  const byEvent = /* @__PURE__ */ new Map();
  for (const t of model.transitions) byEvent.set(t.event, [...byEvent.get(t.event) || [], t]);
  const sub = /* @__PURE__ */ new Map();
  const subModel = (e) => {
    let m = sub.get(e);
    if (!m) {
      const evs = /* @__PURE__ */ new Set([e]);
      for (let grew = true; grew; ) {
        grew = false;
        for (const t of model.transitions)
          if (evs.has(t.event)) {
            for (const em of t.emits || []) if (em.channel === "S" && !evs.has(em.event)) evs.add(em.event), grew = true;
          }
      }
      sub.set(e, m = { ...model, transitions: model.transitions.filter((t) => evs.has(t.event)) });
    }
    return m;
  };
  const memo = /* @__PURE__ */ new Map();
  const stepMemo = (c, k, e) => {
    const mk = `${k}#${e}`;
    let r = memo.get(mk);
    if (!r) {
      if (memo.size > 2e5) memo.clear();
      memo.set(mk, r = step(subModel(e), c, e));
    }
    return r;
  };
  const stats = { maxPending: 0 };
  const settle = (c, e, k = ckey(c)) => {
    if (!byEvent.get(e)?.some((t) => t.from === "*" || t.from === c[t.region])) return null;
    const r0 = stepMemo(c, k, e);
    if (!r0.fired.length) return null;
    const results = /* @__PURE__ */ new Map();
    const seen = /* @__PURE__ */ new Set();
    const stack = [[r0.config, [...new Set(r0.pending.filter((x) => live.has(x)))].sort()]];
    while (stack.length) {
      const [cfg, pending] = stack.pop();
      const kk = ckey(cfg);
      const nk = `${kk}|${pending.join(",")}`;
      if (seen.has(nk)) continue;
      seen.add(nk);
      stats.maxPending = Math.max(stats.maxPending, pending.length);
      if (!pending.length) {
        results.set(kk, cfg);
        continue;
      }
      for (const x of pending) {
        const r = stepMemo(cfg, kk, x);
        stack.push([r.config, [.../* @__PURE__ */ new Set([...pending.filter((y) => y !== x), ...r.pending.filter((y) => live.has(y))])].sort()]);
      }
    }
    return [...results.values()];
  };
  return { settle, ckey, stats };
}
function buildLTS(model, maxStates = 1e5) {
  const { settle, ckey, stats } = makeSettle(model);
  const configs = [];
  const index = /* @__PURE__ */ new Map();
  const parent = [];
  const depth = [];
  const out = [];
  let truncated = false;
  let nondeterministic = 0;
  const add = (c, from) => {
    const k = ckey(c);
    let i = index.get(k);
    if (i === void 0) {
      if (configs.length >= maxStates) return truncated = true, -1;
      i = configs.length;
      index.set(k, i);
      configs.push(c);
      parent.push(from);
      depth.push(from ? depth[from[0]] + 1 : 0);
      out.push([]);
    }
    return i;
  };
  add(model.initial(), null);
  for (let i = 0; i < configs.length; i++) {
    if (process.env.BISIM_PROGRESS && i % 1e4 === 0) console.error(`bisim: ${i}/${configs.length} (prof. ${depth[i]})`);
    const c = configs[i];
    const k = ckey(c);
    for (const e of model.externalEvents) {
      const next = settle(c, e, k);
      if (!next) {
        out[i].push([e, i]);
        continue;
      }
      if (next.length > 1) nondeterministic++;
      for (const n of next) {
        const j = add(n, [i, e]);
        if (j >= 0) out[i].push([e, j]);
      }
    }
  }
  return { configs, out, parent, depth, nondeterministic, maxPending: stats.maxPending, truncated };
}
function pathTo(lts, s) {
  const path = [];
  for (let p = lts.parent[s]; p; p = lts.parent[p[0]]) path.unshift(p[1]);
  return path;
}
function pairsWithin(lts, cls, fields, value, tag = () => "") {
  const byClass = /* @__PURE__ */ new Map();
  cls.forEach((k, i) => {
    const vk = JSON.stringify(fields.map((f) => value(i, f)));
    const m = byClass.get(k) || byClass.set(k, /* @__PURE__ */ new Map()).get(k);
    const cur = m.get(vk);
    if (cur === void 0 || lts.depth[i] < lts.depth[cur]) m.set(vk, i);
  });
  const best = /* @__PURE__ */ new Map();
  for (const m of byClass.values()) {
    const reps = [...m.values()];
    for (let x = 0; x < reps.length; x++)
      for (let y = x + 1; y < reps.length; y++) {
        const [i, j] = [reps[x], reps[y]];
        const differ = fields.filter((f) => value(i, f) !== value(j, f));
        const key = `${tag(i)}|${differ.join("+")}`;
        const cost = lts.depth[i] + lts.depth[j];
        const cur = best.get(key);
        if (cur && cost >= cur.cost) {
          cur.count++;
          continue;
        }
        best.set(key, { differ, count: (cur?.count || 0) + 1, cost, a: pathTo(lts, i), b: pathTo(lts, j), configA: lts.configs[i], configB: lts.configs[j] });
      }
  }
  return [...best.values()].sort((u, v) => u.cost - v.cost).map(({ cost: _cost, ...p }) => p);
}
function labelLTS(lts, observe) {
  return { out: lts.out, label: lts.configs.map((c) => JSON.stringify(observe(c))) };
}
function analyze(model, lts, opts) {
  if (lts.truncated) throw new Error("LTS truncated: raise maxStates or restrict the external events");
  const full = labelLTS(lts, model.observe);
  const cls = bisimulation(full, false);
  const names = model.regions.map((r) => r.name);
  const merges = [];
  const irrelevantRegions = [];
  for (const r of model.regions) {
    const groups = /* @__PURE__ */ new Map();
    lts.configs.forEach((c, i) => {
      const k = names.map((n) => n === r.name ? "" : c[n]).join(",");
      (groups.get(k) || groups.set(k, /* @__PURE__ */ new Map()).get(k)).set(c[r.name], cls[i]);
    });
    let all = true;
    for (let x = 0; x < r.states.length; x++)
      for (let y = x + 1; y < r.states.length; y++) {
        let pairs = 0;
        let ok = true;
        for (const g of groups.values()) {
          const [a, b] = [g.get(r.states[x]), g.get(r.states[y])];
          if (a === void 0 || b === void 0) continue;
          pairs++;
          if (a !== b) {
            ok = false;
            break;
          }
        }
        if (ok && pairs) merges.push({ region: r.name, states: [r.states[x], r.states[y]], pairs });
        else all = false;
      }
    if (all) irrelevantRegions.push(r.name);
  }
  const suspicious = pairsWithin(lts, cls, opts.business, (i, f) => lts.configs[i][f]);
  const obs = lts.configs.map((c) => model.observe(c));
  const screenLts = labelLTS(lts, (c) => {
    const o = model.observe(c);
    return opts.screen.map((f) => o[f]);
  });
  const scls = bisimulation(screenLts, false);
  const screenOf = (o) => opts.screen.map((f) => String(o[f])).join(" | ");
  const decoding = pairsWithin(lts, scls, opts.truth, (i, f) => obs[i][f], (i) => screenOf(obs[i])).map((p) => ({
    ...p,
    screen: screenOf(model.observe(p.configA))
  }));
  return {
    configs: lts.configs.length,
    edges: lts.out.reduce((s, o) => s + o.length, 0),
    nondeterministic: lts.nondeterministic,
    maxPending: lts.maxPending,
    observations: new Set(full.label).size,
    classes: countOf(cls),
    merges,
    irrelevantRegions,
    suspicious,
    screenClasses: countOf(scls),
    decoding
  };
}
function distinguish(model, a, b, maxDepth, project = (o) => o) {
  const { settle, ckey } = makeSettle(model);
  const see = (c) => JSON.stringify(project(model.observe(c)));
  if (see(a) !== see(b)) return { by: [], pairs: 1 };
  const seen = /* @__PURE__ */ new Set([`${ckey(a)}|${ckey(b)}`]);
  let level = [[a, b, []]];
  for (let d = 0; d < maxDepth && level.length; d++) {
    const next = [];
    for (const [x, y, path] of level)
      for (const e of model.externalEvents) {
        const xs = settle(x, e) || [x];
        const ys = settle(y, e) || [y];
        const ox = new Set(xs.map(see));
        const oy = new Set(ys.map(see));
        if (ox.size !== oy.size || [...ox].some((o) => !oy.has(o))) return { by: [...path, e], pairs: seen.size };
        if (xs.length !== 1 || ys.length !== 1) continue;
        const k = `${ckey(xs[0])}|${ckey(ys[0])}`;
        if (!seen.has(k)) seen.add(k), next.push([xs[0], ys[0], [...path, e]]);
      }
    level = next;
  }
  return { by: null, pairs: seen.size };
}

// src/formal/reduce.ts
function fifo(model, c, events) {
  for (const e of events) for (const q = [e]; q.length; ) {
    const r = step(model, c, q.shift());
    c = r.config;
    q.push(...r.pending);
  }
  return c;
}
function reduceSlice(model, slice, opts, maxStates = 2e5) {
  const start = fifo(model, model.initial(), slice.setup || []);
  const m = { ...model, initial: () => start, externalEvents: slice.events };
  const lts = buildLTS(m, maxStates);
  return { lts, a: analyze(m, lts, opts) };
}
var cfgText = (c) => Object.entries(c).map(([k, v]) => `${k}=${v}`).join(" ");
var pathText = (p) => p.length ? p.join(" \u2192 ") : "start";
var pairLines = (ps, max = 5) => ps.slice(0, max).flatMap((p) => [
  `    \xB7 differ in ${p.differ.join("+")}${p.count > 1 ? ` (${p.count} pairs)` : ""}`,
  `      A: ${cfgText(p.configA)}  \u2190 ${pathText(p.a)}`,
  `      B: ${cfgText(p.configB)}  \u2190 ${pathText(p.b)}`
]).concat(ps.length > max ? [`    \u2026 +${ps.length - max} patterns`] : []);
function formatAnalysis(name, a, ms) {
  const dec = /* @__PURE__ */ new Map();
  for (const p of a.decoding) dec.set(p.differ.join("+"), (dec.get(p.differ.join("+")) || 0) + 1);
  return [
    `## ${name}: ${a.configs} configurations \u2192 ${a.classes} classes (screen only: ${a.screenClasses})${ms != null ? ` in ${ms} ms` : ""}`,
    ...a.nondeterministic ? [`  \u26A0 nondeterminism: ${a.nondeterministic}`] : [],
    `  merges: ${a.merges.length ? a.merges.map((m) => `${m.region} ${m.states[0]}~${m.states[1]} (${m.pairs})`).join("; ") : "none"}`,
    `  irrelevant regions: ${a.irrelevantRegions.join(", ") || "none"}`,
    // merge = two states equivalent in every context; pair in the same class = equivalent only in that context
    `  pairs in the same class (the person can't tell them apart, but the business can): ${a.suspicious.length ? "" : "none"}`,
    ...pairLines(a.suspicious),
    `  same screen, different truth: ${dec.size ? [...dec].map(([k, n]) => `${k} (${n})`).join("; ") : "none"}`,
    ...pairLines(a.decoding)
  ];
}

// src/conformance/driver.ts
import { spawn } from "node:child_process";
var ProcessDriver = class {
  proc;
  buffer = "";
  waiting = [];
  stderr = "";
  constructor(command, args, opts = {}) {
    this.timeoutMs = opts.timeoutMs ?? 1e4;
    this.proc = spawn(command, args, { cwd: opts.cwd, env: { ...process.env, ...opts.env } });
    this.proc.stdout.setEncoding("utf8");
    this.proc.stdout.on("data", (chunk) => {
      this.buffer += chunk;
      for (let i = this.buffer.indexOf("\n"); i >= 0; i = this.buffer.indexOf("\n")) {
        const line = this.buffer.slice(0, i);
        this.buffer = this.buffer.slice(i + 1);
        this.waiting.shift()?.(line);
      }
    });
    this.proc.stderr.on("data", (d) => {
      this.stderr += String(d);
    });
  }
  timeoutMs;
  /** `timeoutMs` is per step: a whole-script request (`run`) gets it once per event. */
  raw(msg, steps = 1) {
    const ms = this.timeoutMs * Math.max(1, steps);
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`driver did not answer within ${ms} ms to ${JSON.stringify(msg).slice(0, 200)}
${this.stderr}`)), ms);
      this.waiting.push((line) => {
        clearTimeout(timer);
        resolve(JSON.parse(line));
      });
      this.proc.stdin.write(JSON.stringify(msg) + "\n");
    });
  }
  request(msg) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`driver did not answer within ${this.timeoutMs} ms to ${JSON.stringify(msg)}
${this.stderr}`)), this.timeoutMs);
      this.waiting.push((line) => {
        clearTimeout(timer);
        const reply = JSON.parse(line);
        if (!reply.ok) reject(new Error(`driver: ${reply.error}${reply.trace ? `
${reply.trace}` : ""}`));
        else resolve(reply);
      });
      this.proc.stdin.write(JSON.stringify(msg) + "\n");
    });
  }
  async reset() {
    await this.request({ cmd: "reset" });
  }
  async apply(event) {
    await this.request({ cmd: "apply", event });
  }
  async observe() {
    return (await this.request({ cmd: "observe" })).state;
  }
  /** One round trip per script (the driver's `run` command); falls back to step by step if the driver is older. */
  async runScript(events) {
    if (this.noRun) return stepByStep(this, events);
    const reply = await this.raw({ cmd: "run", events }, events.length);
    if (!reply.ok && /unknown command/.test(reply.error ?? "")) {
      this.noRun = true;
      return stepByStep(this, events);
    }
    return reply.ok ? { states: reply.states } : { states: reply.states ?? [], error: `driver: ${reply.error}${reply.trace ? `
${reply.trace}` : ""}` };
  }
  noRun = false;
  async close() {
    this.proc.stdin.write(JSON.stringify({ cmd: "quit" }) + "\n");
    this.proc.stdin.end();
    await new Promise((res) => this.proc.once("exit", res));
  }
};
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = a + 1831565813 >>> 0;
    let t = a;
    t = Math.imul(t ^ t >>> 15, t | 1);
    t ^= t + Math.imul(t ^ t >>> 7, t | 61);
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}
function randomScripts(model, alphabet, opts) {
  const unknown = alphabet.filter((e) => !model.externalEvents.includes(e));
  if (unknown.length) throw new Error(`randomScripts: events outside the model's externalEvents: ${unknown.join(", ")}`);
  if (!alphabet.length) throw new Error("randomScripts: empty alphabet");
  const emitted = new Set(model.transitions.flatMap((t) => (t.emits ?? []).filter((e) => e.channel === "A").map((e) => e.event)));
  const badUnsolicited = (opts.unsolicited?.events ?? []).filter((e) => !emitted.has(e));
  if (badUnsolicited.length) throw new Error(`randomScripts: unsolicited with events the model never emits (A): ${badUnsolicited.join(", ")}`);
  const rand = rng(opts.seed ?? 1);
  const pick = (xs) => xs[Math.floor(rand() * xs.length)];
  const scripts = [];
  for (let r = 0; r < opts.runs; r++) {
    let c = model.initial();
    let pending = [];
    const script = [];
    for (let d = 0; d < opts.depth; d++) {
      if (opts.unsolicited?.events.length && rand() < opts.unsolicited.probability) {
        const e = pick(opts.unsolicited.events);
        const res = step(model, c, e);
        c = res.config;
        script.push(`>${e}`);
      } else if (pending.length && rand() < (opts.deliver ?? 0.5)) {
        const i = Math.floor(rand() * pending.length);
        const e = pending[i];
        if (rand() < (opts.lose ?? 0)) {
          pending.splice(i, 1);
          continue;
        }
        if (!(rand() < (opts.duplicate ?? 0))) pending.splice(i, 1);
        const res = step(model, c, e);
        c = res.config;
        pending.push(...res.pending);
        script.push(`>${e}`);
      } else {
        const gated = new Set(opts.onlyWhenEnabled ?? []);
        const options = alphabet.filter((e2) => !gated.has(e2) || enabledEvents(model, c, [e2]).length);
        if (!options.length) continue;
        const e = pick(options);
        const res = step(model, c, e);
        c = res.config;
        pending.push(...res.pending);
        script.push(e);
      }
    }
    scripts.push(script);
  }
  return scripts;
}
function scriptCoverage(model, scripts) {
  const hit = /* @__PURE__ */ new Set();
  for (const s of scripts) {
    let c = model.initial();
    for (const e of s) {
      const r = step(model, c, e.startsWith(">") ? e.slice(1) : e);
      r.fired.forEach((t) => hit.add(t));
      c = r.config;
    }
  }
  const uncovered = model.transitions.filter((t) => !hit.has(t)).map((t) => `${t.ids.join(",") || "(no id)"} ${t.region}: ${t.from}\u2192${t.to} on ${t.event}`);
  return { fired: hit.size, total: model.transitions.length, uncovered };
}
async function stepByStep(driver, events) {
  await driver.reset();
  const states2 = [];
  for (const e of events) {
    try {
      await driver.apply(e);
    } catch (err) {
      return { states: states2, error: err.message };
    }
    states2.push(await driver.observe());
  }
  return { states: states2 };
}
async function runScript(model, driver, script, abstractModel, fields) {
  const { states: states2, error } = driver.runScript ? await driver.runScript(script) : await stepByStep(driver, script);
  let c = model.initial();
  for (let i = 0; i < states2.length; i++) {
    const e = script[i];
    c = step(model, c, e.startsWith(">") ? e.slice(1) : e).config;
    const m = abstractModel(c);
    const k = states2[i];
    for (const f of fields) {
      if (m[f] === void 0 && k[f] === void 0) throw new Error(`field "${f}" exists neither in the model nor in the code (wrong name?)`);
      if (m[f] !== k[f]) return { script, at: i, event: e, field: f, model: m[f], code: k[f] };
    }
  }
  if (error) throw new Error(`${error}
  script: ${script.slice(0, states2.length + 1).join(" \u2192 ")}`);
  return null;
}
function unsolicitedIn(model, script) {
  const out = /* @__PURE__ */ new Set();
  const emitted = /* @__PURE__ */ new Set();
  let c = model.initial();
  for (const e of script) {
    const ev = e.startsWith(">") ? e.slice(1) : e;
    if (e.startsWith(">") && !emitted.has(ev)) out.add(ev);
    const r = step(model, c, ev);
    c = r.config;
    r.pending.forEach((p) => emitted.add(p));
  }
  return out;
}
async function shrinkDivergence(model, driver, d, abstractModel, fields) {
  const allowed = unsolicitedIn(model, d.script.slice(0, d.at + 1));
  const valid = (s) => {
    const emitted = /* @__PURE__ */ new Set();
    let c = model.initial();
    for (const e of s) {
      const ev = e.startsWith(">") ? e.slice(1) : e;
      if (e.startsWith(">") && !emitted.has(ev) && !allowed.has(ev)) return false;
      const r = step(model, c, ev);
      c = r.config;
      r.pending.forEach((p) => emitted.add(p));
    }
    return true;
  };
  let best = { ...d, script: d.script.slice(0, d.at + 1) };
  for (let i = best.script.length - 1; i >= 0; i--) {
    const cand = best.script.filter((_, j) => j !== i);
    if (!cand.length || !valid(cand)) continue;
    const r = await runScript(model, driver, cand, abstractModel, fields);
    if (r && r.field === d.field && r.model === d.model && r.code === d.code) {
      best = { ...r, script: r.script.slice(0, r.at + 1) };
      i = Math.min(i, best.script.length);
    }
  }
  return best;
}
async function pool(drivers, items, work) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(drivers.map(async (drv) => {
    for (let i = next++; i < items.length; i = next++) out[i] = await work(drv, items[i]);
  }));
  return out;
}
function uniqueScripts(scripts) {
  const SEP = "\0";
  const prefixes = /* @__PURE__ */ new Set();
  for (const s of scripts) for (let i = 1; i < s.length; i++) prefixes.add(s.slice(0, i).join(SEP));
  const seen = /* @__PURE__ */ new Set();
  return scripts.filter((s) => {
    const k = s.join(SEP);
    if (seen.has(k) || prefixes.has(k)) return false;
    seen.add(k);
    return true;
  });
}
async function conform(model, driver, scripts, abstractModel, fields, opts = {}) {
  for (const [n, script] of scripts.entries())
    if (!Array.isArray(script) || script.some((e) => typeof e !== "string")) throw new Error(`script ${n} is malformed (must be a list of event names): ${JSON.stringify(script)}`);
  const drivers = Array.isArray(driver) ? driver : [driver];
  const todo = uniqueScripts(scripts);
  const BLOCK = 16 * drivers.length;
  for (let start = 0; start < todo.length; start += BLOCK) {
    const block = todo.slice(start, start + BLOCK);
    const results = await pool(drivers, block, (drv, sc) => runScript(model, drv, sc, abstractModel, fields).catch((e) => e));
    const knownOnes = [];
    let unknown = null;
    for (const d of results) {
      if (d instanceof Error) throw d;
      if (!d) continue;
      if (opts.known?.(d)) knownOnes.push(d);
      else {
        unknown = d;
        break;
      }
    }
    const shrunk = opts.shrink === false ? knownOnes : await pool(drivers, knownOnes, (drv, d) => shrinkDivergence(model, drv, d, abstractModel, fields));
    for (const k of shrunk) opts.onKnown?.(k);
    if (unknown) return opts.shrink === false ? unknown : shrinkDivergence(model, drivers[0], unknown, abstractModel, fields);
  }
  return null;
}
function formatDivergence(d) {
  return `divergence at step ${d.at + 1} (${d.event}): ${d.field} model=${d.model} code=${d.code}
  script: ${d.script.slice(0, d.at + 1).join(" \u2192 ")}`;
}

// src/okf.ts
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
var unquote = (s) => {
  const t = s.trim();
  return t.length >= 2 && (t[0] === '"' || t[0] === "'") && t.at(-1) === t[0] ? t.slice(1, -1) : t;
};
function parseFrontmatter(text) {
  const m = /^﻿?---[ \t]*\r?\n([\s\S]*?)^---[ \t]*(?:\r?\n|$)/m.exec(text);
  if (!m || m.index !== 0) return { data: {}, body: text };
  const data = {};
  let key = null;
  for (const line of m[1].split(/\r?\n/)) {
    if (!line.trim() || /^\s*#/.test(line)) continue;
    const item = /^\s*-\s+(.*)$/.exec(line);
    if (item) {
      if (key) data[key] = [...Array.isArray(data[key]) ? data[key] : [], unquote(item[1])];
      continue;
    }
    const kv = /^([\w.-]+)\s*:\s*(.*)$/.exec(line);
    if (!kv) continue;
    const value = kv[2].trim();
    key = value ? null : kv[1];
    data[kv[1]] = value.startsWith("[") && value.endsWith("]") ? [...value.slice(1, -1).matchAll(/\s*("[^"]*"|'[^']*'|[^,]+)/g)].map((x) => unquote(x[1])).filter(Boolean) : unquote(value);
  }
  return { data, body: text.slice(m[0].length) };
}
function frontmatterList(text, key) {
  const v = parseFrontmatter(text).data[key];
  if (v === void 0) return null;
  return (Array.isArray(v) ? v : v.split(",")).map((s) => s.trim()).filter(Boolean);
}
var str = (v) => typeof v === "string" ? v.trim() : "";
var RESERVED = ["index.md", "log.md"];
var ROOT_FRONTMATTER = `---
okf_version: "0.3"
title: State machines and flows
description: Elements, state machines, flows and findings of this project, kept true to the code by fsmbench check.
---
`;
function rootFrontmatter(root) {
  const path = join(root, "index.md");
  const text = existsSync(path) ? readFileSync(path, "utf8") : "";
  const { data, body } = parseFrontmatter(text);
  if (body === text) return ROOT_FRONTMATTER;
  const block = text.slice(0, text.length - body.length);
  return "okf_version" in data ? block : block.replace(/^(﻿?---[ \t]*\r?\n)/, '$1okf_version: "0.3"\n');
}
function buildIndexes(root) {
  const files = /* @__PURE__ */ new Map();
  const collisions = [];
  const walk = (dir) => {
    const groups = /* @__PURE__ */ new Map();
    const folders = [];
    const types = /* @__PURE__ */ new Set();
    let collision = false;
    for (const f of readdirSync(dir).sort()) {
      if (f.startsWith(".")) continue;
      const p = join(dir, f);
      if (statSync(p).isDirectory()) {
        const sub = walk(p);
        if (sub.size) folders.push(`* [${f}](${f}/) - ${[...sub].sort().join(", ")}`);
        for (const t of sub) types.add(t);
      } else if (f.toLowerCase() === "index.md" && f !== "index.md") {
        collision = true;
        collisions.push(p);
      } else if (f.endsWith(".md") && !RESERVED.includes(f)) {
        const { data } = parseFrontmatter(readFileSync(p, "utf8"));
        const type = str(data.type);
        if (!type) continue;
        const description = str(data.description);
        if (!groups.has(type)) groups.set(type, []);
        groups.get(type).push(`* [${str(data.title) || f.slice(0, -3)}](${encodeURI(f)})${description ? ` - ${description}` : ""}`);
        types.add(type);
      }
    }
    const sections = [...groups.keys()].sort().map((t) => `# ${t}

${groups.get(t).join("\n")}
`);
    if (folders.length) sections.push(`# Folders

${folders.join("\n")}
`);
    if (!collision && (sections.length || dir === root))
      files.set(join(dir, "index.md"), (dir === root ? rootFrontmatter(root) + "\n" : "") + (sections.join("\n") || "# Folders\n"));
    return types;
  };
  if (existsSync(root)) walk(root);
  return { files, collisions };
}
function okfOptedIn(root) {
  const path = join(root, "index.md");
  return existsSync(path) && "okf_version" in parseFrontmatter(readFileSync(path, "utf8")).data;
}
function writeIndexes(root) {
  const { files, collisions } = buildIndexes(root);
  const written = [];
  for (const [path, text] of files) {
    if (existsSync(path) && readFileSync(path, "utf8") === text) continue;
    writeFileSync(path, text);
    written.push(path);
  }
  return { written, collisions };
}
function checkOkf(root, docs) {
  if (!okfOptedIn(root)) return null;
  const problems = [];
  for (const { name, text } of docs) {
    const { data } = parseFrontmatter(text);
    const missing = ["type", "title", "description"].filter((k) => !str(data[k]));
    if (missing.length) problems.push(`${name}: frontmatter is missing ${missing.join(", ")}`);
  }
  const { files, collisions } = buildIndexes(root);
  for (const c of collisions) problems.push(`${c}: collides with the reserved index.md \u2014 rename it (e.g. GUIDE.md) and run \`fsmbench index\``);
  for (const [path, text] of files)
    if (!existsSync(path) || readFileSync(path, "utf8") !== text) problems.push(`${path}: ${existsSync(path) ? "stale" : "missing"} \u2014 run \`fsmbench index\``);
  const orphans = (dir) => {
    for (const f of readdirSync(dir)) {
      if (f.startsWith(".")) continue;
      const p = join(dir, f);
      if (statSync(p).isDirectory()) orphans(p);
      else if (f === "index.md" && !files.has(p)) problems.push(`${p}: no concept in this folder \u2014 delete it`);
    }
  };
  orphans(root);
  return problems;
}

// src/checks/states.ts
var quoted = (s) => [...s.matchAll(/'([^']+)'|"([^"]+)"/g)].map((m) => m[1] ?? m[2]);
var esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function tsValues(source, ref) {
  const [name, field] = ref.split(".");
  let body = null;
  if (field) {
    const iface = new RegExp(`(?:interface|type)\\s+${esc(name)}\\b[^{]*\\{([\\s\\S]*?)\\n\\}`).exec(source);
    const m = iface && new RegExp(`\\b${esc(field)}\\??\\s*:\\s*([^;\\n]+)`).exec(iface[1]);
    body = m && m[1];
  } else {
    const m = new RegExp(`type\\s+${esc(name)}\\s*=\\s*([^;]+);`).exec(source);
    body = m && m[1];
  }
  return body ? quoted(body) : null;
}
function pyClassBody(source, name) {
  const m = new RegExp(`^class\\s+${esc(name)}\\s*(?:\\(([^)]*)\\))?\\s*:[^\\n]*\\n((?:[ \\t]+[^\\n]*\\n|\\s*\\n)*)`, "m").exec(source + "\n");
  return m ? { bases: m[1] || "", body: m[2] } : null;
}
function pyLiteral(expr) {
  const m = /Literal\[([^\]]*)\]/.exec(expr);
  return m ? quoted(m[1]) : null;
}
function pyValues(source, ref) {
  const [name, field] = ref.split(".");
  if (field) {
    const cls2 = pyClassBody(source, name);
    const m = cls2 && new RegExp(`^[ \\t]+${esc(field)}\\s*:\\s*([^\\n=]+)`, "m").exec(cls2.body);
    return m ? pyLiteral(m[1]) : null;
  }
  const alias = new RegExp(`^(?:type\\s+)?${esc(name)}\\s*(?::\\s*TypeAlias\\s*)?=\\s*([^\\n]+)`, "m").exec(source);
  if (alias) {
    const lit = pyLiteral(alias[1]);
    if (lit) return lit;
  }
  const cls = pyClassBody(source, name);
  if (!cls || !/Enum/.test(cls.bases)) return null;
  const out = [];
  for (const m of cls.body.matchAll(/^[ \t]+([A-Za-z_]\w*)\s*=\s*([^\n#]+)/gm)) {
    const [, member, value] = m;
    const str2 = /^\s*['"]([^'"]*)['"]/.exec(value);
    out.push(str2 ? str2[1] : member);
  }
  return out.length ? out : null;
}
function declaredStates(source, file, ref) {
  return file.endsWith(".py") ? pyValues(source, ref) : tsValues(source, ref);
}
var escRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function firstCells(section) {
  return section.split("\n").filter((l) => /^\|/.test(l) && !/^\|\s*-/.test(l)).map((l) => l.split("|")[1] || "").slice(1);
}
function codeSpans(section) {
  return [...section.matchAll(/`([^`\n]+)`/g)].map((m) => m[1]);
}
function missingStates(doc, readSource) {
  const decl = frontmatterList(doc, "x-fsmbench-code-states") ?? (/<!--\s*(?:code-states|estados-do-codigo):\s*([^>]*?)\s*-->/.exec(doc)?.[1] ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  if (!decl.length) return { refs: [], missing: [], unresolved: [], extra: [] };
  const states2 = (/^## (?:States|Estados)\s*$([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(doc) || [])[1] || "";
  const report = { refs: [], missing: [], unresolved: [], extra: [] };
  const cells = firstCells(states2);
  const spans = codeSpans(states2);
  const all = /* @__PURE__ */ new Set();
  for (const raw of decl) {
    const [file, ref] = raw.split("#");
    const src = readSource(file);
    const values = src == null || !ref ? null : declaredStates(src, file, ref);
    if (!values) {
      report.unresolved.push(raw);
      continue;
    }
    report.refs.push(raw);
    for (const v of values) {
      all.add(v);
      const re = new RegExp(`(^|[^\\w])${escRe(v)}([^\\w]|$)`);
      if (!cells.some((c) => re.test(c)) && !spans.some((c) => re.test(c))) report.missing.push(`${raw} \u2192 '${v}'`);
    }
  }
  if (report.refs.length) {
    for (const c of cells) for (const m of c.matchAll(/`([^`]+)`/g)) if (!all.has(m[1]) && /^[\w.-]+$/.test(m[1])) report.extra.push(m[1]);
  }
  return report;
}

// src/checks/symbols.ts
import { existsSync as existsSync2, readFileSync as readFileSync2, readdirSync as readdirSync2, statSync as statSync2 } from "node:fs";
var SEG = String.raw`[A-Za-z_$](?:[\w$-]*[\w$])?`;
var ITEM = String.raw`(?:(?:GET|POST|PUT|PATCH|DELETE|ALL|USE) \/[^\s,\x60|)]*|${SEG}(?:\.${SEG})*)`;
var SYMBOL_REF = new RegExp(String.raw`(?<![\w./-])((?:[\w.-]+\/)*[\w.-]+\.(?:tsx?|mjs|cjs|js|py|sql|ya?ml|json))#(${ITEM}(?:,${ITEM})*)`, "g");
var esc2 = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function declaredTs(src, name) {
  const n = esc2(name);
  return new RegExp(`\\b(?:function\\*?|class|interface|type|enum|namespace|const|let|var)\\s+${n}(?![\\w$])`).test(src) || new RegExp(`(?:^|[\\s{,;(])(?:(?:async|static|public|private|protected|readonly|override|abstract|get|set)\\s+)*['"]?${n}['"]?\\??\\s*(?:<[^>\\n]*>\\s*)?[:=(]`, "m").test(src);
}
function declaredPy(src, name) {
  const n = esc2(name);
  return new RegExp(`^[ \\t]*(?:async\\s+)?(?:def|class)\\s+${n}\\b`, "m").test(src) || new RegExp(`^[ \\t]*${n}\\s*(?::[^=\\n]+)?(?:=|$)`, "m").test(src) || new RegExp(`[(,]\\s*${n}\\s*=(?!=)`).test(src) || new RegExp(`\\b(?:task_id|dag_id)\\s*=\\s*['"]${n}['"]`).test(src) || new RegExp(`\\bDAG\\(\\s*['"]${n}['"]`).test(src);
}
function declaredSql(src, symbol) {
  const code = src.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\{#[\s\S]*?#\}/g, " ").replace(/--[^\n]*/g, " ");
  return symbol.split(".").every((name) => new RegExp(`(?<![\\w$])${esc2(name)}(?![\\w$])`, "i").test(code));
}
function declaredYaml(src, symbol) {
  const lines = src.split("\n");
  let from = 0, indent = -1;
  for (const seg of symbol.split(".")) {
    const key = new RegExp(`^(\\s*)(?:-\\s+)?(?:${esc2(seg)}\\s*:|name:\\s*['"]?${esc2(seg)}['"]?\\s*(?:#.*)?$)`);
    let found = -1;
    for (let i = from; i < lines.length; i++) {
      const m = key.exec(lines[i]);
      if (!m) continue;
      const ind = m[1].length;
      if (ind > indent) {
        found = i;
        indent = ind;
        break;
      }
    }
    if (found < 0) return false;
    from = found + 1;
  }
  return true;
}
function declaredJson(src, symbol) {
  let node;
  try {
    node = JSON.parse(src);
  } catch {
    return false;
  }
  for (const seg of symbol.split(".")) {
    if (Array.isArray(node)) node = node.find((x) => x && typeof x === "object" && (x.name === seg || x.id === seg));
    else if (node && typeof node === "object" && seg in node) node = node[seg];
    else return false;
    if (node === void 0) return false;
  }
  return true;
}
function hasSymbol(src, symbol, file) {
  const route = /^(GET|POST|PUT|PATCH|DELETE|ALL|USE) (\S+)$/.exec(symbol);
  if (route) return new RegExp(`\\.${route[1].toLowerCase()}\\(\\s*['"\`]${esc2(route[2])}['"\`]`).test(src);
  if (file.endsWith(".sql")) return symbol === file.split("/").pop().slice(0, -4) || declaredSql(src, symbol);
  if (/\.ya?ml$/.test(file)) return declaredYaml(src, symbol);
  if (file.endsWith(".json")) return declaredJson(src, symbol);
  const declared = file.endsWith(".py") ? declaredPy : declaredTs;
  return symbol.split(".").every((name) => declared(src, name));
}
function proseLines(text) {
  const out = [];
  let fence = false;
  text.split("\n").forEach((line, i) => {
    if (/^\s*```/.test(line)) {
      fence = !fence;
      return;
    }
    if (!fence) out.push([i, line]);
  });
  return out;
}
function resolvePath(ref, docText, files) {
  const clean = ref.replace(/^\.\//, "");
  if (files.includes(clean)) return { path: clean };
  const cands = files.filter((f) => f.endsWith("/" + clean));
  if (cands.length === 1) return { path: cands[0] };
  if (!cands.length) return { missing: true };
  const inDoc = cands.filter((c) => docText.includes(c));
  return inDoc.length === 1 ? { path: inDoc[0] } : { ambiguous: cands };
}
function checkRefs(docs, opts) {
  const problems = [];
  let total = 0;
  const sources = /* @__PURE__ */ new Map();
  for (const { name, text } of docs) {
    for (const [i, line] of proseLines(text)) {
      for (const m of line.matchAll(SYMBOL_REF)) {
        const r = resolvePath(m[1], text, opts.files);
        if (opts.only && !(r.path && opts.only.includes(r.path))) continue;
        total += 1;
        const at = { doc: name, line: i + 1, ref: m[0] };
        if (!r.path) {
          problems.push({ ...at, problem: r.ambiguous ? `ambiguous path (${r.ambiguous.join(", ")})` : "file does not exist" });
          continue;
        }
        if (!sources.has(r.path)) sources.set(r.path, opts.readFile(r.path));
        const src = sources.get(r.path);
        if (src == null) {
          problems.push({ ...at, problem: "file does not exist" });
          continue;
        }
        const missing = m[2].split(",").filter((s) => !hasSymbol(src, s, r.path));
        if (missing.length) problems.push({ ...at, problem: `missing symbol: ${missing.join(", ")}` });
      }
    }
  }
  return { total, problems };
}
var readText = (f) => existsSync2(f) ? readFileSync2(f, "utf8") : null;

// src/checks/trace.ts
import { existsSync as existsSync3, readFileSync as readFileSync3, readdirSync as readdirSync3 } from "node:fs";
import { join as join2 } from "node:path";
var TRANSITION_REF = /(?<![\w#])(\d{2})#([A-Za-z]?\d+(?:\.[A-Za-z0-9]+)*)/g;
function machineTransitions(doc) {
  const ids = /* @__PURE__ */ new Set();
  for (const [, body] of doc.matchAll(/^##+ [^\n]*Transi(?:[çc]|tion)[^\n]*$([\s\S]*?)(?=^## |(?![\s\S]))/gm)) {
    for (const line of body.split("\n")) {
      const m = /^\|\s*([^|]+?)\s*\|/.exec(line);
      if (m && /^[A-Za-z]?\d+(?:\.[A-Za-z0-9]+)*$/.test(m[1]) && !/\((?:removed on|removida em) /.test(line)) ids.add(m[1]);
    }
  }
  const decl = /<!--\s*(?:internal-transitions|transicoes-internas):\s*([^>]*?)\s*-->/.exec(doc);
  const internal = new Set(frontmatterList(doc, "x-fsmbench-internal-transitions") ?? (decl ? decl[1].split(",").map((s) => s.trim()).filter(Boolean) : []));
  return { ids, internal };
}
function flowRefs(flows, { pathOnly = false } = {}) {
  const refs = /* @__PURE__ */ new Map();
  for (const { name, text } of flows) {
    text.split("\n").forEach((line, i) => {
      if (pathOnly && !/\*\*(?:Path|Caminho)/.test(line)) return;
      for (const m of line.matchAll(TRANSITION_REF)) {
        const key = `${m[1]}#${m[2]}`;
        if (!refs.has(key)) refs.set(key, []);
        refs.get(key).push(`${name}:${i + 1}`);
      }
    });
  }
  return refs;
}
function trace(machines, refs, pathRefs = refs) {
  const dangling = [];
  for (const [key, where] of refs) {
    const [nn, id] = key.split("#");
    if (!machines.get(nn)?.ids.has(id)) dangling.push(`${key} (in ${where.slice(0, 3).join(", ")})`);
  }
  const uncovered = [];
  for (const [nn, { ids, internal }] of machines) for (const id of ids) if (!pathRefs.has(`${nn}#${id}`) && !internal.has(id)) uncovered.push(`${nn}#${id}`);
  return { dangling, uncovered };
}
function loadMachinesAndFlows(machinesDir, flowsDir, flowPattern) {
  const machines = /* @__PURE__ */ new Map();
  const machineDocs = [];
  if (existsSync3(machinesDir)) {
    for (const f of readdirSync3(machinesDir).filter((f2) => /^\d\d-.*\.md$/.test(f2)).sort()) {
      const text = readFileSync3(join2(machinesDir, f), "utf8");
      machines.set(f.slice(0, 2), machineTransitions(text));
      machineDocs.push({ name: join2(machinesDir, f), text });
    }
  }
  const flows = existsSync3(flowsDir) ? readdirSync3(flowsDir).filter((f) => flowPattern.test(f)).sort().map((f) => ({ name: join2(flowsDir, f), text: readFileSync3(join2(flowsDir, f), "utf8") })) : [];
  return { machines, machineDocs, flows, refs: flowRefs(flows), pathRefs: flowRefs(flows, { pathOnly: true }) };
}

// src/checks/impact.ts
import { execSync } from "node:child_process";
function changedFiles(base, root = ".") {
  const run = (cmd) => {
    try {
      return execSync(cmd, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).split("\n").filter(Boolean);
    } catch {
      return [];
    }
  };
  return [.../* @__PURE__ */ new Set([...run(`git diff --name-only ${base}`), ...run("git ls-files --others --exclude-standard")])];
}
var TEST_REF = /`?((?:[\w.-]+\/)*[\w.-]+\.(?:test|spec)\.[tj]sx?|(?:[\w.-]+\/)*test_[\w-]+\.py|(?:[\w.-]+\/)*[\w-]+_test\.py)\s*›\s*([^`|]+)`?/g;
var ROW_ID = /^\|\s*([A-Za-z]?\d+(?:\.[A-Za-z0-9]+)*)\s*\|/;
var nodeId = (l) => /^#{2,6}\s+([A-Z][A-Z0-9_]*(?:\.[A-Z0-9_]+)*)(?![\w.])/.exec(l)?.[1];
function impact(changed, machineDocs, flows, allDocs, files) {
  const code = changed.filter((f) => !f.endsWith(".md"));
  const transitions2 = /* @__PURE__ */ new Map();
  for (const { name, text } of machineDocs) {
    const nn = /(\d\d)-[^/]*\.md$/.exec(name)?.[1];
    if (!nn) continue;
    for (const line of text.split("\n")) {
      const id = ROW_ID.exec(line)?.[1];
      if (!id) continue;
      for (const f of code) if (line.includes(f) || line.includes(f.split("/").pop() + "#")) {
        if (!transitions2.has(f)) transitions2.set(f, []);
        transitions2.get(f).push(`${nn}#${id}`);
      }
    }
  }
  const wanted = new Set([...transitions2.values()].flat());
  const flowsByTransition = /* @__PURE__ */ new Map();
  for (const { name, text } of flows) {
    text.split("\n").forEach((line, i) => {
      if (!/\*\*(?:Path|Caminho)/.test(line)) return;
      for (const m of line.matchAll(TRANSITION_REF)) {
        const key = `${m[1]}#${m[2]}`;
        if (!wanted.has(key)) continue;
        if (!flowsByTransition.has(key)) flowsByTransition.set(key, []);
        flowsByTransition.get(key).push(`${name}:${i + 1}`);
      }
    });
  }
  const { problems: staleRefs } = checkRefs(allDocs, { files, readFile: readText, only: code });
  const staleTests = [];
  const unquote2 = (s) => s.replace(/["“”]/g, "");
  for (const { name, text } of allDocs) {
    text.split("\n").forEach((line, i) => {
      for (const m of line.matchAll(TEST_REF)) {
        const file = files.find((f) => f === m[1] || f.endsWith("/" + m[1]));
        if (!file || !code.includes(file)) continue;
        const src = readText(file);
        if (src == null) continue;
        const title2 = unquote2(m[2].split("\u203A").pop()).split("\u2026")[0].trim().slice(0, 30);
        if (title2.length >= 8 && !unquote2(src).includes(title2)) staleTests.push(`${name}:${i + 1} cites a missing test: ${m[1]} \u203A ${title2}\u2026`);
      }
    });
  }
  return { transitions: transitions2, flowsByTransition, staleRefs, staleTests };
}

// src/conformance/replay.ts
async function replay(model, run, abstractModel, driver) {
  const items = run.map((r) => typeof r === "string" ? r.startsWith(">") ? { kind: "deliver", event: r.slice(1) } : { kind: "external", event: r } : r);
  let code = [];
  let error;
  if (driver) {
    const script = run.filter((r) => typeof r === "string");
    if (script.length !== run.length) throw new Error("a model-checking trace cannot run on the code: pass a conformance script");
    if (driver.runScript) ({ states: code, error } = await driver.runScript(script));
    else {
      await driver.reset();
      for (const e of script) {
        try {
          await driver.apply(e);
        } catch (err) {
          error = err.message;
          break;
        }
        code.push(await driver.observe());
      }
    }
  }
  let c = model.initial();
  const pending = [];
  const take = (e) => {
    const i = pending.indexOf(e);
    if (i >= 0) pending.splice(i, 1);
  };
  const steps = items.map(({ kind, event }, i) => {
    let fired = [];
    let emitted = [];
    const unsolicited = kind === "deliver" && !pending.includes(event);
    if (kind === "duplicate") pending.push(event);
    else {
      if (kind !== "external" && kind !== "setup") take(event);
      if (kind !== "drop") {
        const r = step(model, c, event);
        fired = r.fired.map((t) => `${t.ids.join(", ") || "(no id)"} ${t.region}: ${t.from} \u2192 ${t.to}`);
        c = r.config;
        emitted = r.pending;
        pending.push(...emitted);
      }
    }
    const m = abstractModel(c);
    const k = code[i];
    return { kind, event, fired, emitted, unsolicited, config: c, pending: [...pending], model: m, code: k, differs: k ? Object.keys({ ...m, ...k }).filter((f) => m[f] !== k[f]) : [] };
  });
  return { regions: model.regions.map((r) => ({ name: r.name, machine: r.machine, states: r.states })), initial: model.initial(), steps, error };
}
var esc3 = (s) => s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
function replayHtml(title2, r, opts = {}) {
  const json = (v) => JSON.stringify(v ?? null).replace(/</g, "\\u003c");
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc3(title2)}</title>
<style>
:root{color-scheme:light dark;--bg:#fff;--fg:#1c1b22;--dim:#6b6a75;--line:#d9d8e0;--seg:#eeedf3;--on:#5b3fd6;--sel:#5b3fd61a;--bad:#b3261e;--badbg:#fdecea;--warn:#8a5a00}
@media (prefers-color-scheme:dark){:root{--bg:#17161c;--fg:#eceaf4;--dim:#9a98a8;--line:#3a3846;--seg:#2a2833;--on:#9b86ff;--sel:#9b86ff26;--bad:#ff8a80;--badbg:#3b1f1d;--warn:#ffc46b}}
body{margin:0;padding:20px;background:var(--bg);color:var(--fg);font:15px/1.45 system-ui,sans-serif}
h1{font-size:18px;margin:0 0 10px}h2{font-size:13px;margin:18px 0 6px;color:var(--dim);text-transform:uppercase;letter-spacing:.05em}
#problem{border-left:4px solid var(--bad);background:var(--badbg);padding:10px 14px;margin:0 0 14px;border-radius:0 6px 6px 0}
#problem b{color:var(--bad)}#problem div{margin-top:2px}
.bar{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px}
button{font:inherit;padding:8px 14px;min-height:40px;border:1px solid var(--line);border-radius:6px;background:var(--bg);color:var(--fg);cursor:pointer}
button:disabled{opacity:.4;cursor:default}
#wrap{overflow-x:auto;border:1px solid var(--line);border-radius:8px}
svg{display:block;font:13px system-ui,sans-serif}svg text{fill:var(--fg)}
.dim{fill:var(--dim)}.lbl{font-weight:600}.sec{fill:var(--dim);font-size:11px;letter-spacing:.06em}
.seg{fill:var(--seg)}.chg{fill:var(--on)}.grid{stroke:var(--line)}.sel{fill:var(--sel)}.badcol{fill:var(--badbg)}
.msg{stroke:var(--on);stroke-width:2;fill:none}.wait{stroke-dasharray:5 4;opacity:.6}.dot{fill:var(--on)}
.badline{stroke:var(--bad);stroke-width:2;stroke-dasharray:5 4;fill:none}svg text.bad{fill:var(--bad);font-weight:600}.badfill{fill:var(--badbg);stroke:var(--bad)}
svg text.warn{fill:var(--warn);font-weight:600}.hit{fill:transparent;cursor:pointer}
.bad{color:var(--bad)}table{border-collapse:collapse}td,th{padding:4px 12px 4px 0;text-align:left;border-top:1px solid var(--line)}
tr.bad td{background:var(--badbg);color:var(--bad);font-weight:600}
details{margin-top:8px}summary{cursor:pointer;color:var(--dim);padding:6px 0}
</style></head><body>
<h1>${esc3(title2)}</h1>
<div id="problem" hidden></div>
<div class="bar"><button id="prev">\u2190 Back</button><button id="next">Forward \u2192</button><span id="pos" aria-live="polite"></span></div>
<div id="wrap"></div>
<details><summary id="idle"></summary><div id="still"></div></details>
<h2>What happened in this step</h2><div id="what"></div>
<h2>Waiting to be delivered</h2><div id="pending"></div>
<h2 id="sees">What the person sees</h2><table id="fields"></table>
<script>
const R = ${json(r)}, PROBLEM = ${json(opts.problem)}, LAB = ${json(opts.labels ?? {})};
const name = k => LAB[k] || k;
const val = (owner, v) => LAB[owner + '=' + v] || LAB['*=' + v] || String(v);
const both = k => LAB[k] ? LAB[k] + ' (' + k + ')' : k;
// the label on screen, the model's own name on hover
const tip = (node, k) => { if (LAB[k]) node.append(sv('title', {}, k)); return node; };
const $ = id => document.getElementById(id);
const el = (tag, text, cls) => { const e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; };
const sv = (tag, attrs, text) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const k in attrs) e.setAttribute(k, attrs[k]); if (text != null) e.textContent = text; return e; };
const cut = (s, n) => s.length > n ? s.slice(0, n - 1) + '\u2026' : s;
const VERB = { external: '', setup: '(setup) ', deliver: 'delivered: ', duplicate: 'DUPLICATED in the queue: ', drop: 'LOST: ' };
const N = R.steps.length, hasCode = R.steps.some(s => s.code);
const firstBad = R.steps.findIndex(s => s.differs.length);
// a large model has dozens of regions and a run touches a few: only the ones that change get a lane
const moves = g => R.steps.some(s => s.config[g.name] !== R.initial[g.name]);
const lanes = R.regions.filter(moves), idle = R.regions.filter(g => !moves(g));
const fieldNames = N ? Object.keys(Object.assign({}, R.steps[0].model, R.steps[0].code || {})) : [];
const fields = fieldNames.filter(f => R.steps.some(s => s.differs.includes(f) || s.model[f] !== R.steps[0].model[f]));
// one line per message: from the step that asked for it to the step that delivered (or lost) it
const arcs = [];
R.steps.forEach((s, i) => {
  if (s.kind === 'deliver' || s.kind === 'drop') { const a = arcs.find(a => a.event === s.event && a.to == null); if (a) { a.to = i; a.lost = s.kind === 'drop'; } }
  if (s.kind === 'duplicate') arcs.push({ event: s.event, from: i, to: null, copy: true });
  s.emitted.forEach(e => arcs.push({ event: e, from: i, to: null }));
});
// a conformance script stops at the divergence, so a message still in transit is normal there; in a model-checking
// trace the run is over, and a message that never arrived is usually the cause
const never = hasCode ? [] : arcs.filter(a => a.to == null), again = R.steps.map((s, i) => s.unsolicited ? i : -1).filter(i => i >= 0);

const notes = [];
if (PROBLEM) notes.push(PROBLEM);
if (firstBad >= 0) { const s = R.steps[firstBad]; notes.push('Step ' + (firstBad + 1) + ' (' + name(s.event) + '): model and code differ. ' + s.differs.map(f => name(f) + ': model ' + val(f, s.model[f]) + ', code ' + val(f, s.code[f])).join('; ') + '.'); }
if (R.error) notes.push('The code threw: ' + R.error);
if (notes.length) {
  // hints, not verdicts: they point at where to look in the drawing
  again.forEach(i => notes.push('Look at step ' + (i + 1) + ': ' + name(R.steps[i].event) + ' is delivered with nobody waiting for it (repeated or never requested).'));
  never.forEach(a => notes.push('Look at ' + name(a.event) + ': requested at step ' + (a.from + 1) + ' and never delivered.'));
  $('problem').hidden = false;
  $('problem').append(el('b', 'What is wrong'), ...notes.map(n => el('div', n)));
}

const longest = Math.max(0, ...R.regions.filter(moves).map(g => name(g.name).length), ...fields.map(f => name(f).length), ...arcs.map(a => name(a.event).length));
const L = Math.min(340, Math.max(170, longest * 7.4 + 50)), W = 170, HEAD = 68, CH = Math.floor((L - 50) / 7.4);
// an event label in up to two lines of the column
const twoLines = t => { if (t.length <= 21) return [t]; const i = t.lastIndexOf(' ', 21); return i > 6 ? [t.slice(0, i), cut(t.slice(i + 1), 21)] : [cut(t, 21)]; };
const ROW = 34, MSG = 26, PAD = 8;
const colX = c => L + c * W;                      // column 0 = start, column i + 1 = step i
const yMsg = HEAD + 22, yLanes = yMsg + arcs.length * MSG + (arcs.length ? 30 : 0), ySees = yLanes + lanes.length * ROW + 30;
const HEIGHT = ySees + fields.length * ROW + PAD, WIDTH = colX(N + 1) + 150;
const svg = sv('svg', { width: WIDTH, height: HEIGHT, viewBox: '0 0 ' + WIDTH + ' ' + HEIGHT, role: 'img', 'aria-label': 'Timing diagram of the run: one column per step, one lane per machine region' });
const marker = sv('marker', { id: 'arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto' });
marker.append(sv('path', { d: 'M0,0 L10,5 L0,10 z', class: 'dot' })); const defs = sv('defs', {}); defs.append(marker); svg.append(defs);
if (firstBad >= 0) svg.append(sv('rect', { x: colX(firstBad + 1), y: 0, width: W, height: HEIGHT, class: 'badcol' }));
const sel = sv('rect', { y: 0, width: W, height: HEIGHT, class: 'sel' }); svg.append(sel);
for (let c = 0; c <= N; c++) {
  const s = R.steps[c - 1], bad = c > 0 && c - 1 === firstBad;
  svg.append(sv('line', { x1: colX(c), y1: 0, x2: colX(c), y2: HEIGHT, class: 'grid' }));
  svg.append(sv('text', { x: colX(c) + 8, y: 20, class: bad ? 'bad' : 'dim' }, c ? 'Step ' + c : 'Start'));
  if (s) {
    const t = sv('text', { class: 'lbl' + (bad ? ' bad' : '') });
    twoLines((s.kind === 'deliver' ? '\u25B6 ' : s.kind === 'drop' ? '\u2717 ' : s.kind === 'duplicate' ? '\xD72 ' : '') + name(s.event)).forEach((line, n) => t.append(sv('tspan', { x: colX(c) + 8, y: 40 + n * 16 }, line)));
    t.append(sv('title', {}, VERB[s.kind] + s.event)); svg.append(t);
  }
}
svg.append(sv('line', { x1: 0, y1: HEAD, x2: WIDTH, y2: HEAD, class: 'grid' }));
if (arcs.length) svg.append(sv('text', { x: 10, y: yMsg - 6, class: 'sec' }, 'MESSAGES IN TRANSIT'));
arcs.forEach((a, k) => {
  const y = yMsg + k * MSG + 12, x1 = colX(a.from + 1) + W / 2, open = a.to == null, x2 = open ? colX(N + 1) + 6 : colX(a.to + 1) + W / 2;
  const red = a.lost || (open && !hasCode);
  svg.append(tip(sv('text', { x: 10, y: y + 4, class: red ? 'bad' : '' }, cut(name(a.event) + (a.copy ? ' (copy)' : ''), CH + 4)), a.event));
  svg.append(sv('circle', { cx: x1, cy: y, r: 4, class: 'dot' }));
  svg.append(sv('line', Object.assign({ x1: x1, y1: y, x2: x2, y2: y, class: red ? 'badline' : open ? 'msg wait' : 'msg' }, open || a.lost ? {} : { 'marker-end': 'url(#arrow)' })));
  if (open) svg.append(sv('text', { x: x2 + 6, y: y + 4, class: red ? 'bad' : 'dim' }, red ? 'never delivered' : 'still in transit'));
  if (a.lost) svg.append(sv('text', { x: x2 + 6, y: y + 4, class: 'bad' }, '\u2717 lost'));
});
again.forEach(i => svg.append(sv('text', { x: colX(i + 1) + 8, y: yMsg - 6, class: 'warn' }, 'nobody was waiting')));
svg.append(sv('text', { x: 10, y: yLanes - 8, class: 'sec' }, 'STATE OF EACH MACHINE'));
lanes.forEach((g, k) => {
  const y = yLanes + k * ROW;
  svg.append(tip(sv('text', { x: 10, y: y + 21, class: 'lbl' }, cut(name(g.name), CH)), g.name));
  svg.append(sv('text', { x: L - 8, y: y + 21, class: 'dim', 'text-anchor': 'end' }, g.machine));
  // one bar per stretch of steps in the same state; the bar that starts at a step means "changed here"
  for (let c = 0; c <= N;) {
    const v = c ? R.steps[c - 1].config[g.name] : R.initial[g.name];
    let e = c + 1; while (e <= N && R.steps[e - 1].config[g.name] === v) e++;
    svg.append(sv('rect', { x: colX(c) + 3, y: y + 4, width: (e - c) * W - 6, height: ROW - 8, rx: 5, class: 'seg' }));
    if (c) svg.append(sv('rect', { x: colX(c) + 3, y: y + 4, width: 5, height: ROW - 8, rx: 2, class: 'chg' }));
    svg.append(tip(sv('text', { x: colX(c) + 14, y: y + 21 }, cut(val(g.name, v), (e - c) * 21 - 2)), g.name + '=' + v));
    c = e;
  }
});
if (fields.length) svg.append(sv('text', { x: 10, y: ySees - 8, class: 'sec' }, 'WHAT THE PERSON SEES' + (hasCode ? ' (MODEL / CODE)' : '')));
fields.forEach((f, k) => {
  const y = ySees + k * ROW;
  svg.append(tip(sv('text', { x: 10, y: y + 21, class: 'lbl' }, cut(name(f), CH + 4)), f));
  R.steps.forEach((s, i) => {
    const bad = s.differs.includes(f), same = i > 0 && R.steps[i - 1].model[f] === s.model[f] && !bad && !R.steps[i - 1].differs.includes(f);
    if (bad) svg.append(sv('rect', { x: colX(i + 1) + 3, y: y + 4, width: W - 6, height: ROW - 8, rx: 5, class: 'badfill' }));
    if (!same) svg.append(sv('text', { x: colX(i + 1) + 12, y: y + 21, class: bad ? 'bad' : '' }, cut(bad ? val(f, s.model[f]) + ' \u2260 ' + val(f, s.code[f]) : val(f, s.model[f]), 20)));
  });
});
for (let c = 0; c <= N; c++) { const hit = sv('rect', { x: colX(c), y: 0, width: W, height: HEIGHT, class: 'hit' }); hit.onclick = () => show(c - 1); svg.append(hit); }
$('wrap').append(svg);
$('idle').textContent = idle.length + ' region(s) that never change in this run';
$('idle').parentElement.hidden = !idle.length;
$('still').textContent = idle.map(g => name(g.name) + ' = ' + val(g.name, R.initial[g.name])).join(' \xB7 ');
if (hasCode) $('sees').textContent += ': model \xD7 code';

let at = -1; // -1 = before the first event
function show(i) {
  at = Math.max(-1, Math.min(N - 1, i));
  const s = R.steps[at];
  $('prev').disabled = at < 0; $('next').disabled = at === N - 1;
  $('pos').textContent = at < 0 ? 'Start' : 'Step ' + (at + 1) + ' of ' + N;
  sel.setAttribute('x', colX(at + 1));
  // scroll only when the step is out of sight, so the lane names on the left stay visible in a short run
  const box = $('wrap'), x = colX(at + 1);
  if (x + W > box.scrollLeft + box.clientWidth) box.scrollLeft = x + W - box.clientWidth; else if (x < box.scrollLeft + L) box.scrollLeft = Math.max(0, x - L);
  $('what').replaceChildren(...(!s ? [el('div', 'Nothing yet: every machine is in its initial state.')] : [
    el('div', VERB[s.kind] + both(s.event) + (s.unsolicited ? ' (nobody was waiting for it)' : '')),
    ...(s.fired.length ? s.fired.map(f => el('div', '\u2192 ' + f)) : [el('div', s.kind === 'duplicate' || s.kind === 'drop' ? 'Nothing is applied in this step.' : 'No transition fired: the event was ignored.')]),
    ...(s.emitted.length ? [el('div', 'asks for: ' + s.emitted.map(both).join(', '))] : []),
    ...(s.differs.length ? [el('div', 'Model and code differ here: ' + s.differs.join(', '), 'bad')] : [])]));
  $('pending').textContent = s && s.pending.length ? s.pending.map(both).join(', ') : 'nothing';
  const rows = [], m = s ? s.model : null;
  if (m) {
    const head = el('tr'); head.append(el('th', 'Field'), el('th', 'Model'), ...(s.code ? [el('th', 'Code')] : [])); rows.push(head);
    for (const f of Object.keys(Object.assign({}, m, s.code || {}))) {
      const tr = el('tr', null, s.differs.includes(f) ? 'bad' : '');
      tr.append(el('td', both(f)), el('td', val(f, m[f])), ...(s.code ? [el('td', val(f, s.code[f]))] : [])); rows.push(tr);
    }
  }
  $('fields').replaceChildren(...rows);
}
$('prev').onclick = () => show(at - 1); $('next').onclick = () => show(at + 1);
addEventListener('keydown', e => { if (e.key === 'ArrowLeft') show(at - 1); if (e.key === 'ArrowRight') show(at + 1); });
show(firstBad >= 0 ? firstBad : N - 1);
</script></body></html>
`;
}

// src/checks/neighbors.ts
var symbolKeys = (file, items) => items.split(",").map((s) => `${file.split("/").pop()}#${s.trim()}`);
function scan({ name, text }, kind) {
  const nn = kind === "machine" ? /(\d\d)-[^/]*\.md$/.exec(name)?.[1] : void 0;
  const out = [];
  let inTransitions = false, node, level = 0;
  text.split("\n").forEach((line, i) => {
    const h = /^(#+)\s/.exec(line);
    if (h) {
      if (h[1].length === 2) inTransitions = /Transi/.test(line);
      const id = nodeId(line);
      if (id) {
        node = id;
        level = h[1].length;
      } else if (h[1].length <= level) node = void 0;
    }
    const row = ROW_ID.exec(line)?.[1];
    const own = nn && inTransitions && row ? `${nn}#${row}` : void 0;
    const transitions2 = [...line.matchAll(TRANSITION_REF)].map((m) => `${m[1]}#${m[2]}`);
    const symbols = [...line.matchAll(SYMBOL_REF)].flatMap((m) => symbolKeys(m[1], m[2]));
    if (!own && !transitions2.length && !symbols.length) return;
    const label2 = kind === "flow" ? node : row ?? node;
    out.push({ where: own ?? (label2 ? `${name} \u203A ${label2}` : `${name}:${i + 1}`), kind, own, row, transitions: transitions2, symbols });
  });
  return out;
}
function neighbors(start, machineDocs, flows, allDocs, { depth = 1, hub = 8 } = {}) {
  const known = new Set([...machineDocs, ...flows].map((d) => d.name));
  const lines = [
    ...machineDocs.flatMap((d) => scan(d, "machine")),
    ...flows.flatMap((d) => scan(d, "flow")),
    ...allDocs.filter((d) => !known.has(d.name)).flatMap((d) => scan(d, "other"))
  ];
  const bySymbol = /* @__PURE__ */ new Map();
  for (const l of lines) if (l.own) for (const s of l.symbols) (bySymbol.get(s) ?? bySymbol.set(s, /* @__PURE__ */ new Set()).get(s)).add(l.own);
  const sym = SYMBOL_REF.exec(start);
  SYMBOL_REF.lastIndex = 0;
  const startSymbols = sym ? symbolKeys(sym[1], sym[2]) : [];
  const reached = /* @__PURE__ */ new Map();
  const hubs = /* @__PURE__ */ new Set();
  let frontier = sym ? [] : [start];
  const visit = (ref, hop, via, next) => {
    if (ref === start || reached.has(ref)) return;
    reached.set(ref, { ref, hop, via });
    next.push(ref);
  };
  for (const s of startSymbols) for (const t of bySymbol.get(s) ?? []) visit(t, 1, `cites ${s}`, frontier);
  for (let hop = sym ? 2 : 1; hop <= depth; hop++) {
    const next = [];
    for (const k of frontier) {
      for (const l of lines) {
        if (l.own === k) {
          for (const t of l.transitions) visit(t, hop, `${k} cites it`, next);
          for (const s of l.symbols) {
            const others = [...bySymbol.get(s) ?? []].filter((t) => t !== k);
            if (others.length > hub) hubs.add(`${s} (${others.length + 1} transitions)`);
            else for (const t of others) visit(t, hop, `shares ${s} with ${k}`, next);
          }
        } else if (l.own && l.transitions.includes(k)) visit(l.own, hop, `cites ${k}`, next);
      }
    }
    frontier = next;
  }
  const cites = (l, ref) => l.transitions.includes(ref) || startSymbols.some((s) => ref === start && l.symbols.includes(s));
  const flowsBy = /* @__PURE__ */ new Map();
  for (const ref of [start, ...reached.keys()]) {
    const nodes = [...new Set(lines.filter((l) => l.kind === "flow" && cites(l, ref)).map((l) => l.where))];
    if (nodes.length) flowsBy.set(ref, nodes);
  }
  const mentions = [...new Set(lines.filter((l) => l.kind !== "flow" && !l.own && cites(l, start)).map((l) => l.where))];
  const startCode = new Set(lines.filter((l) => l.own === start).flatMap((l) => l.symbols).filter((s) => bySymbol.get(s).size <= hub + 1));
  const sameCode = [...new Set(lines.filter((l) => l.kind === "other" && l.row && !mentions.includes(l.where) && l.symbols.some((s) => startCode.has(s))).map((l) => l.where))];
  const found = lines.some((l) => l.own === start) || reached.size > 0 || flowsBy.size > 0 || mentions.length > 0;
  return { found, transitions: [...reached.values()], flows: flowsBy, mentions, sameCode, hubs: [...hubs] };
}

// src/checks/diagram.ts
var START = "[*]";
var plain = (s) => s.replace(/[`*"]/g, "").replace(/\s+/g, " ").trim();
function states(side) {
  const bare = side.replace(/\([^)]*\)/g, "").trim() || side.trim();
  return bare.split(/\s*\/\s*/).map(plain).map((s) => !s || /^([—–-]|\[\])$/.test(s) ? START : s);
}
function parseTransitions(text) {
  const out = [];
  let inside = false;
  for (const line of text.split("\n")) {
    if (/^## /.test(line)) {
      inside = /Transi/.test(line);
      continue;
    }
    const id = ROW_ID.exec(line)?.[1];
    if (!inside || !id || /\((?:removed on|removida em) /.test(line)) continue;
    const cells = line.split("|").map((c) => c.trim());
    const [, , fromTo = "", trigger = "", channel = ""] = cells;
    const both = fromTo.includes("\u21C4");
    const parts = fromTo.split(/→|⇄/);
    for (let i = 0; i + 1 < parts.length; i++) {
      const from = states(parts[i]);
      const same = /^(same|mesmo|idem)$/i.test(plain(parts[i + 1]).replace(/\([^)]*\)/g, "").trim());
      const pairs = same ? from.map((s) => [[s], [s]]) : [[from, states(parts[i + 1])]];
      for (const [f, t] of pairs) {
        out.push({ id, from: f, to: t, trigger: plain(trigger), channel: plain(channel) });
        if (both) out.push({ id, from: t, to: f, trigger: plain(trigger), channel: plain(channel) });
      }
    }
  }
  return out;
}
var cut = (s, max) => s.length > max ? s.slice(0, max - 1) + "\u2026" : s;
var label = (s) => plain(s.replace(/[:;<>{}|]/g, " ")).replace(/#/g, "#35;");
var title = (doc) => plain(/^#\s+(.+)$/m.exec(doc.text)?.[1] ?? doc.name);
var nnOf = (name) => /(\d\d)-[^/]*\.md$/.exec(name)?.[1];
function stateDiagram(doc) {
  const ids = /* @__PURE__ */ new Map();
  const id = (s) => s === START ? START : ids.get(s) ?? ids.set(s, `s${ids.size}`).get(s);
  const arrows = [];
  for (const t of parseTransitions(doc.text)) {
    for (const f of t.from) for (const to of t.to) {
      arrows.push(`    ${id(f)} --> ${id(to)}: ${label(`${t.id} \xB7 ${cut(t.trigger, 44)}${t.channel ? ` (${cut(t.channel, 12)})` : ""}`)}`);
    }
  }
  const decl = [...ids].map(([name, k]) => `    state "${label(name)}" as ${k}`);
  return ["stateDiagram-v2", ...decl, ...arrows].join("\n");
}
function neighborDiagram(start, machineDocs, flows, allDocs) {
  const byNn = new Map(machineDocs.map((d) => [nnOf(d.name), d]));
  const parsed = new Map([...byNn].map(([k, d]) => [k, parseTransitions(d.text)]));
  const exists = (ref) => {
    const [m, t] = ref.split("#");
    return !!parsed.get(m)?.some((x) => x.id === t);
  };
  if (!exists(start)) return null;
  const drawn = /* @__PURE__ */ new Map();
  const draw = (ref) => {
    const [m, t] = ref.split("#");
    (drawn.get(m) ?? drawn.set(m, /* @__PURE__ */ new Set()).get(m)).add(t);
  };
  draw(start);
  const links = /* @__PURE__ */ new Map();
  for (const n of neighbors(start, machineDocs, flows, allDocs).transitions) {
    if (!exists(n.ref)) continue;
    draw(n.ref);
    links.set(`${start} ${n.ref}`, /shares (\S+)/.exec(n.via)?.[1] ?? n.via);
  }
  const node = (m, tid) => `t${m}_${tid.replace(/\W/g, "_")}`;
  const lines = ["flowchart LR"];
  for (const [m, ids] of drawn) {
    const stateIds = /* @__PURE__ */ new Map();
    const sid = (s) => stateIds.get(s) ?? stateIds.set(s, `m${m}s${stateIds.size}`).get(s);
    lines.push(`  subgraph M${m}["${label(title(byNn.get(m)))}"]`);
    const body = [];
    const seen = /* @__PURE__ */ new Set();
    for (const t of parsed.get(m)) {
      if (!ids.has(t.id)) continue;
      if (!seen.has(t.id)) {
        seen.add(t.id);
        body.push(`    ${node(m, t.id)}{{"${label(`${m}#${t.id} \xB7 ${cut(t.trigger, 36)}${t.channel ? ` (${cut(t.channel, 12)})` : ""}`)}"}}`);
      }
      for (const f of t.from) body.push(`    ${sid(f)} --> ${node(m, t.id)}`);
      for (const to of t.to) body.push(`    ${node(m, t.id)} --> ${sid(to)}`);
    }
    for (const [name, k] of stateIds) lines.push(`    ${k}(["${name === START ? "\u25CF" : label(name)}"])`);
    lines.push(...new Set(body), "  end");
  }
  for (const [pair, why] of links) {
    const [a, b] = pair.split(" ").map((r) => r.split("#"));
    lines.push(`  ${node(a[0], a[1])} -. "${label(cut(why, 48))}" .- ${node(b[0], b[1])}`);
  }
  const [sm, st] = start.split("#");
  lines.push(`  style ${node(sm, st)} stroke-width:3px`);
  return lines.join("\n");
}

// src/config.ts
import { existsSync as existsSync4, readFileSync as readFileSync4 } from "node:fs";
import { join as join3 } from "node:path";
var DEFAULTS = {
  docs: "docs",
  machines: "docs/states",
  flows: "docs/flows",
  flowFilePattern: "^\\d\\d-.*\\.md$",
  skipDocs: []
};
function loadConfig(root = ".") {
  const p = join3(root, "machines.config.json");
  if (!existsSync4(p)) return { ...DEFAULTS };
  return { ...DEFAULTS, ...JSON.parse(readFileSync4(p, "utf8")) };
}
export {
  A,
  ProcessDriver,
  S,
  analyze,
  and,
  bisimulation,
  buildIndexes,
  buildLTS,
  changedFiles,
  checkOkf,
  checkRefs,
  conform,
  declaredStates,
  distinguish,
  enabledEvents,
  explore,
  fifo,
  flowRefs,
  formatAnalysis,
  formatDivergence,
  formatTrace,
  frontmatterList,
  hasSymbol,
  impact,
  is,
  loadConfig,
  loadMachinesAndFlows,
  machineTransitionIds,
  machineTransitions,
  missingModelIds,
  missingStates,
  neighborDiagram,
  neighbors,
  normalize,
  not,
  okfOptedIn,
  or,
  parseFrontmatter,
  parseTransitions,
  randomScripts,
  reduceSlice,
  region,
  replay,
  replayHtml,
  rng,
  scriptCoverage,
  stateDiagram,
  step,
  trace,
  transitions,
  uniqueScripts,
  unmodeledMachineIds,
  withExternalDeliveries,
  writeIndexes
};
