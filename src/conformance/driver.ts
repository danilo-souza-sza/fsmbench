/**
 * Conformidade código × modelo: o mesmo roteiro de eventos é aplicado ao modelo e ao código real, e o estado abstrato
 * dos dois é comparado a cada passo. O código pode ser TypeScript (driver em processo) ou qualquer linguagem que fale
 * o protocolo JSON linha a linha (`python/maquinas_driver`): `reset`, `apply <evento>`, `observe`, `quit`.
 *
 * Eventos com ">" na frente são entregas de mensagens assíncronas que o modelo deixou pendentes. Quem escolhe a ordem,
 * a repetição e a perda é este lado (`randomScripts`); o driver só executa.
 */
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { enabledEvents, step, type Config, type Model } from '../formal/types';

export interface Driver {
  reset(): Promise<void>;
  apply(event: string): Promise<void>;
  observe(): Promise<Record<string, string>>;
  close(): Promise<void>;
}

/** Driver de processo externo (ex.: `python3 -m meu_driver`), com tempo-limite por pedido. */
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
      const timer = setTimeout(() => reject(new Error(`driver não respondeu em ${this.timeoutMs} ms a ${JSON.stringify(msg)}\n${this.stderr}`)), this.timeoutMs);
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

/** Gerador pseudoaleatório determinístico (mulberry32): o mesmo `seed` reproduz o mesmo roteiro. */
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
  /** Probabilidade de entregar uma mensagem pendente em vez de um evento externo (padrão 0,5). */
  deliver?: number;
  /** Entrega repetida da mesma mensagem (duplicação) — o modelo precisa tratar a repetição. */
  duplicate?: number;
  /** Mensagem pendente descartada (perda). */
  lose?: number;
  /**
   * Mensagens que chegam **sem ninguém ter pedido** (webhook forjado, ação feita direto no painel do sistema externo,
   * reentrega de outro dia). Sem isto, os roteiros só entregam o que o modelo emitiu e a guarda do código para
   * mensagem inesperada nunca é testada (fronteira de confiança).
   */
  unsolicited?: { events: string[]; probability: number };
  /**
   * Eventos do alfabeto sorteados só quando o modelo os aceita (ex.: evento fantasma que escolhe o cenário, como
   * "o cartão vai ser recusado"). Os demais são sorteados em qualquer estado: o modelo ignora o que não está
   * habilitado e o código tem de ignorar também — isso também é teste (pessoa cancela o que já acabou).
   */
  onlyWhenEnabled?: string[];
}

/**
 * Roteiros aleatórios: em cada passo, um evento externo do alfabeto (em qualquer estado, salvo `onlyWhenEnabled`) ou
 * a entrega de uma mensagem pendente, em qualquer ordem (com repetição, perda e mensagens sem pedido opcionais).
 * Entregas aparecem como `>evento`. Evento do alfabeto fora de `model.externalEvents` é erro (nome digitado errado).
 */
export function randomScripts<O>(model: Model<O>, alphabet: string[], opts: ScriptOptions): string[][] {
  const unknown = alphabet.filter(e => !model.externalEvents.includes(e));
  if (unknown.length) throw new Error(`randomScripts: eventos fora de externalEvents do modelo: ${unknown.join(', ')}`);
  if (!alphabet.length) throw new Error('randomScripts: alfabeto vazio');
  const emitted = new Set(model.transitions.flatMap(t => (t.emits ?? []).filter(e => e.channel === 'A').map(e => e.event)));
  const badUnsolicited = (opts.unsolicited?.events ?? []).filter(e => !emitted.has(e));
  if (badUnsolicited.length) throw new Error(`randomScripts: unsolicited com eventos que o modelo nunca emite (A): ${badUnsolicited.join(', ')}`);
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
   * Divergência de um defeito conhecido (ACHADOS). Quando casa, o roteiro (reduzido) é anotado em `onKnown` e a conformidade
   * segue para o próximo roteiro — o defeito conhecido não esconde os outros. Case pelo sintoma exato
   * (campo + valores), não só pelo campo.
   */
  known?: (d: Divergence) => boolean;
  onKnown?: (d: Divergence) => void;
  /** Reduz o roteiro da divergência ao mínimo que ainda diverge (padrão: sim). */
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
      if (m[f] === undefined && k[f] === undefined) throw new Error(`campo "${f}" não existe nem no modelo nem no código (nome errado?)`);
      if (m[f] !== k[f]) return { script, at: i, event: e, field: f, model: m[f], code: k[f] };
    }
  }
  return null;
}

/** Entregas `>e` que, no roteiro original, chegaram sem o modelo ter emitido `e` antes (mensagens sem pedido). */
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
 * Tira um evento por vez enquanto o roteiro continua com **o mesmo sintoma** (campo e valores do modelo e do código);
 * entrega `>e` só fica se ainda foi pedida (ou já chegava sem pedido no roteiro original).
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
 * Aplica cada roteiro ao modelo e ao código e compara os campos `fields` do estado abstrato depois de cada passo.
 * `abstractModel` traduz a config do modelo para os mesmos campos que o driver devolve em `observe`.
 * Devolve a primeira divergência que não é defeito conhecido, já com o roteiro reduzido ao mínimo.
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
    if (!Array.isArray(script) || script.some(e => typeof e !== 'string')) throw new Error(`roteiro ${n} malformado (precisa ser lista de nomes de evento): ${JSON.stringify(script)}`);
    const d = await runScript(model, driver, script, abstractModel, fields);
    if (!d) continue;
    const min = opts.shrink === false ? d : await shrinkDivergence(model, driver, d, abstractModel, fields);
    if (opts.known?.(d)) { opts.onKnown?.(min); continue; }
    return min;
  }
  return null;
}

export function formatDivergence(d: Divergence): string {
  return `divergência no passo ${d.at + 1} (${d.event}): ${d.field} modelo=${d.model} código=${d.code}\n  roteiro: ${d.script.slice(0, d.at + 1).join(' → ')}`;
}
