/**
 * Code × model conformance: the same event script is applied to the model and to the real code, and the abstract
 * state of both is compared after each step. The code may be TypeScript (in-process driver) or any language speaking
 * the line-by-line JSON protocol (`python/machines_driver`): `reset`, `apply <event>`, `observe`, `quit`.
 *
 * Events prefixed with ">" are deliveries of asynchronous messages the model left pending. This side chooses the
 * order, repetition and loss (`randomScripts`); the driver only executes.
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { enabledEvents, step, type Config, type Model } from '../formal/types';

export interface Driver {
  reset(): Promise<void>;
  apply(event: string): Promise<void>;
  observe(): Promise<Record<string, string>>;
  close(): Promise<void>;
}

/** External-process driver (e.g. `python3 -m my_driver`), with a timeout per request. */
export class ProcessDriver implements Driver {
  private proc: ChildProcessWithoutNullStreams;
  private buffer = '';
  private waiting: ((line: string) => void)[] = [];
  private stderr = '';

  constructor(command: string, args: string[], opts: { cwd?: string; env?: NodeJS.ProcessEnv; timeoutMs?: number } = {}) {
    this.timeoutMs = opts.timeoutMs ?? 10_000;
    this.proc = spawn(command, args, { cwd: opts.cwd, env: { ...process.env, ...opts.env } });
    this.proc.stdout.setEncoding('utf8');
    this.proc.stdout.on('data', (chunk: string) => {
      this.buffer += chunk;
      for (let i = this.buffer.indexOf('\n'); i >= 0; i = this.buffer.indexOf('\n')) {
        const line = this.buffer.slice(0, i);
        this.buffer = this.buffer.slice(i + 1);
        this.waiting.shift()?.(line);
      }
    });
    this.proc.stderr.on('data', d => { this.stderr += String(d); });
  }

  private timeoutMs: number;

  private request(msg: object): Promise<any> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`driver did not answer within ${this.timeoutMs} ms to ${JSON.stringify(msg)}\n${this.stderr}`)), this.timeoutMs);
      this.waiting.push(line => {
        clearTimeout(timer);
        const reply = JSON.parse(line);
        if (!reply.ok) reject(new Error(`driver: ${reply.error}${reply.trace ? `\n${reply.trace}` : ''}`));
        else resolve(reply);
      });
      this.proc.stdin.write(JSON.stringify(msg) + '\n');
    });
  }

  async reset() { await this.request({ cmd: 'reset' }); }
  async apply(event: string) { await this.request({ cmd: 'apply', event }); }
  async observe() { return (await this.request({ cmd: 'observe' })).state as Record<string, string>; }
  async close() {
    this.proc.stdin.write(JSON.stringify({ cmd: 'quit' }) + '\n');
    this.proc.stdin.end();
    await new Promise(res => this.proc.once('exit', res));
  }
}

/** Deterministic pseudo-random generator (mulberry32): the same `seed` reproduces the same script. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface ScriptOptions {
  runs: number;
  depth: number;
  seed?: number;
  /** Probability of delivering a pending message instead of an external event (default 0.5). */
  deliver?: number;
  /** Repeated delivery of the same message (duplication) — the model must handle the repetition. */
  duplicate?: number;
  /** Mensagem pendente descartada (perda). */
  lose?: number;
  /**
   * Messages that arrive **without anyone asking** (forged webhook, action taken directly in the external system's
   * dashboard, redelivery from another day). Without this, scripts only deliver what the model emitted, and the
   * code's guard for unexpected messages is never tested (trust boundary).
   */
  unsolicited?: { events: string[]; probability: number };
  /**
   * Alphabet events drawn only when the model accepts them (e.g. a ghost event choosing the scenario, like "the card
   * will be declined"). The others are drawn in any state: the model ignores what isn't enabled and the code must
   * ignore it too — that is a test as well (the person cancels something already finished).
   */
  onlyWhenEnabled?: string[];
}

/**
 * Random scripts: at each step, an external event from the alphabet (in any state, except `onlyWhenEnabled`) or the
 * delivery of a pending message, in any order (with optional repetition, loss and unsolicited messages).
 * Deliveries show up as `>event`. An alphabet event outside `model.externalEvents` is an error (typo).
 */
export function randomScripts<O>(model: Model<O>, alphabet: string[], opts: ScriptOptions): string[][] {
  const unknown = alphabet.filter(e => !model.externalEvents.includes(e));
  if (unknown.length) throw new Error(`randomScripts: events outside the model's externalEvents: ${unknown.join(', ')}`);
  if (!alphabet.length) throw new Error('randomScripts: empty alphabet');
  const emitted = new Set(model.transitions.flatMap(t => (t.emits ?? []).filter(e => e.channel === 'A').map(e => e.event)));
  const badUnsolicited = (opts.unsolicited?.events ?? []).filter(e => !emitted.has(e));
  if (badUnsolicited.length) throw new Error(`randomScripts: unsolicited with events the model never emits (A): ${badUnsolicited.join(', ')}`);
  const rand = rng(opts.seed ?? 1);
  const pick = <T>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
  const scripts: string[][] = [];
  for (let r = 0; r < opts.runs; r++) {
    let c = model.initial();
    let pending: string[] = [];
    const script: string[] = [];
    for (let d = 0; d < opts.depth; d++) {
      if (opts.unsolicited?.events.length && rand() < opts.unsolicited.probability) {
        const e = pick(opts.unsolicited.events);
        c = step(model, c, e).config;
        script.push(`>${e}`);
      } else if (pending.length && rand() < (opts.deliver ?? 0.5)) {
        const i = Math.floor(rand() * pending.length);
        const e = pending[i];
        if (rand() < (opts.lose ?? 0)) { pending.splice(i, 1); continue; }
        if (!(rand() < (opts.duplicate ?? 0))) pending.splice(i, 1);
        const res = step(model, c, e);
        c = res.config;
        pending.push(...res.pending);
        script.push(`>${e}`);
      } else {
        const gated = new Set(opts.onlyWhenEnabled ?? []);
        const options = alphabet.filter(e => !gated.has(e) || enabledEvents(model as Model<unknown>, c, [e]).length);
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

export interface Divergence { script: string[]; at: number; event: string; field: string; model: string; code: string }

export interface ConformOptions {
  /**
   * Divergence of a known defect (FINDINGS). When it matches, the (shrunk) script is passed to `onKnown` and
   * conformance moves on to the next script — the known defect doesn't hide the others. Match the exact symptom
   * (field + values), not just the field.
   */
  known?: (d: Divergence) => boolean;
  onKnown?: (d: Divergence) => void;
  /** Shrinks the divergence's script to the minimum that still diverges the same way (default: yes). */
  shrink?: boolean;
}

async function runScript<O>(model: Model<O>, driver: Driver, script: string[], abstractModel: (c: Config) => Record<string, string>, fields: string[]): Promise<Divergence | null> {
  await driver.reset();
  let c = model.initial();
  for (let i = 0; i < script.length; i++) {
    const e = script[i];
    c = step(model, c, e.startsWith('>') ? e.slice(1) : e).config;
    await driver.apply(e);
    const m = abstractModel(c);
    const k = await driver.observe();
    for (const f of fields) {
      if (m[f] === undefined && k[f] === undefined) throw new Error(`field "${f}" exists neither in the model nor in the code (wrong name?)`);
      if (m[f] !== k[f]) return { script, at: i, event: e, field: f, model: m[f], code: k[f] };
    }
  }
  return null;
}

/** Deliveries `>e` that, in the original script, arrived before the model emitted `e` (unsolicited messages). */
function unsolicitedIn<O>(model: Model<O>, script: string[]): Set<string> {
  const out = new Set<string>();
  const emitted = new Set<string>();
  let c = model.initial();
  for (const e of script) {
    const ev = e.startsWith('>') ? e.slice(1) : e;
    if (e.startsWith('>') && !emitted.has(ev)) out.add(ev);
    const r = step(model, c, ev);
    c = r.config;
    r.pending.forEach(p => emitted.add(p));
  }
  return out;
}

/**
 * Removes one event at a time while the script keeps **the same symptom** (field and model/code values); a delivery
 * `>e` stays only if it is still requested (or already arrived unsolicited in the original script).
 */
async function shrinkDivergence<O>(model: Model<O>, driver: Driver, d: Divergence, abstractModel: (c: Config) => Record<string, string>, fields: string[]): Promise<Divergence> {
  const allowed = unsolicitedIn(model, d.script.slice(0, d.at + 1));
  const valid = (s: string[]) => {
    const emitted = new Set<string>();
    let c = model.initial();
    for (const e of s) {
      const ev = e.startsWith('>') ? e.slice(1) : e;
      if (e.startsWith('>') && !emitted.has(ev) && !allowed.has(ev)) return false;
      const r = step(model, c, ev);
      c = r.config;
      r.pending.forEach(p => emitted.add(p));
    }
    return true;
  };
  let best = { ...d, script: d.script.slice(0, d.at + 1) };
  for (let i = best.script.length - 1; i >= 0; i--) {
    const cand = best.script.filter((_, j) => j !== i);
    if (!cand.length || !valid(cand)) continue;
    const r = await runScript(model, driver, cand, abstractModel, fields);
    if (r && r.field === d.field && r.model === d.model && r.code === d.code) { best = { ...r, script: r.script.slice(0, r.at + 1) }; i = Math.min(i, best.script.length); }
  }
  return best;
}

/**
 * Applies each script to the model and to the code and compares the abstract-state `fields` after every step.
 * `abstractModel` translates the model config into the same fields the driver returns from `observe`.
 * Returns the first divergence that isn't a known defect, with the script already shrunk to the minimum.
 */
export async function conform<O>(
  model: Model<O>,
  driver: Driver,
  scripts: string[][],
  abstractModel: (c: Config) => Record<string, string>,
  fields: string[],
  opts: ConformOptions = {}
): Promise<Divergence | null> {
  for (const [n, script] of scripts.entries()) {
    if (!Array.isArray(script) || script.some(e => typeof e !== 'string')) throw new Error(`script ${n} is malformed (must be a list of event names): ${JSON.stringify(script)}`);
    const d = await runScript(model, driver, script, abstractModel, fields);
    if (!d) continue;
    const min = opts.shrink === false ? d : await shrinkDivergence(model, driver, d, abstractModel, fields);
    if (opts.known?.(d)) { opts.onKnown?.(min); continue; }
    return min;
  }
  return null;
}

export function formatDivergence(d: Divergence): string {
  return `divergence at step ${d.at + 1} (${d.event}): ${d.field} model=${d.model} code=${d.code}\n  script: ${d.script.slice(0, d.at + 1).join(' → ')}`;
}
