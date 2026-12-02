/**
 * Tipos genéricos do modelo formal (Statecharts) e o passo de execução.
 *
 * Semântica (contrato estável para os agentes de redução, exploração e conformidade):
 * - Config: um estado por região. Regiões ortogonais reagem ao MESMO evento no mesmo passo (difusão).
 * - Hierarquia: `parent = 'regiao.ESTADO'`. A região filha só está ativa quando o pai está nesse estado.
 *   Filha inativa fica sempre no seu `initial` (normalização ao fim de cada micro-passo): duas configs com o
 *   mesmo significado têm o mesmo hash. Ao entrar no pai, a filha começa no `initial`.
 * - Ordem: as regiões são processadas na ordem declarada (pai antes da filha). Em cada região dispara no
 *   máximo UMA transição: a que tem `from` igual ao estado (ou '*') e guarda verdadeira. Duas habilitadas na
 *   mesma região = defeito do modelo: `step` lança erro.
 *   A filha é processada depois do pai, então pode reagir no mesmo micro-passo em que o pai entrou.
 * - Guardas leem a config de ANTES do evento (snapshot), não a parcialmente atualizada.
 * - Emissões `S` (mesma requisição) são processadas na hora, em ordem FIFO, no mesmo `step` (cada uma vê a
 *   config já atualizada). Emissões `A` são devolvidas em `pending`: o explorador as põe na fila e pode
 *   atrasar, reordenar, duplicar ou perder cada uma.
 * - Evento sem transição habilitada é ignorado: devolve a mesma config e `fired` vazio (nunca lança). Evento
 *   externo atrasado ou repetido chega em qualquer estado.
 */

/** Identificador da máquina de estado (ex.: '04' do arquivo `estados/04-sessao-pagamento.md`). */
export type MachineId = string;
export type Channel = 'S' | 'A';

export interface Region {
  name: string;
  machine: MachineId;
  /** Estado composto que contém a região: 'regiao.ESTADO'. */
  parent?: string;
  states: string[];
  initial: string;
}

/** Configuração global: nome da região → estado. */
export type Config = Record<string, string>;

export interface Emit {
  event: string;
  channel: Channel;
}

export interface Transition {
  /** Rastreio para as linhas das tabelas de Transições das máquinas, ex. ['04#2', '05#7']. */
  ids: string[];
  region: string;
  /** Estado de origem, ou '*' (qualquer estado da região). */
  from: string;
  to: string;
  event: string;
  guard?: (c: Config) => boolean;
  emits?: Emit[];
}

export interface Invariant {
  /** Identificador da invariante (ex.: I1 de INTERACOES.md). */
  id: string;
  description: string;
  /** 'quiescente' = avaliar só quando não há evento A pendente na fila; 'sempre' = em todo estado. */
  checkAt: 'sempre' | 'quiescente';
  /** Exata, aproximada (cobre parte dos canais) ou fora do escopo do modelo. */
  fidelity: 'exata' | 'aproximada';
  /** `history` = concatenação dos `processed` de cada `step`: só eventos que dispararam alguma transição. */
  holds(c: Config, history: string[]): boolean;
}

/** `O` = o que a pessoa vê e tem (a observação): só valores finitos. */
export interface Model<O = Record<string, unknown>> {
  regions: Region[];
  transitions: Transition[];
  /** Eventos que vêm de fora: usuário, sistemas externos, tempo e falhas injetáveis. */
  externalEvents: string[];
  initial(): Config;
  observe(c: Config): O;
  invariants: Invariant[];
  /**
   * Transições `NN#id` da máquina modeladas **por ausência**: o evento chega e nada acontece (mensagem atrasada,
   * repetida, sem pedido). O motor ignora evento sem transição habilitada; estes IDs contam como cobertos.
   */
  ignoredIds?: string[];
}

export interface StepResult {
  config: Config;
  /** Transições disparadas (externo + cadeia S), em ordem. Vazio = evento ignorado. */
  fired: Transition[];
  /** Eventos do passo (o de entrada e os S internos) que dispararam ao menos uma transição. */
  processed: string[];
  /** Emissões A, a enfileirar pelo chamador. */
  pending: string[];
}

const MAX_MICRO_STEPS = 64;

function isActive(regionsByName: Map<string, Region>, c: Config, ref: string | undefined): boolean {
  if (!ref) return true;
  const dot = ref.indexOf('.');
  const region = ref.slice(0, dot);
  if (c[region] !== ref.slice(dot + 1)) return false;
  return isActive(regionsByName, c, regionsByName.get(region)?.parent);
}

/** Filhas inativas voltam ao `initial` (forma canônica). */
export function normalize(model: Model<unknown>, c: Config): Config {
  const byName = new Map(model.regions.map(r => [r.name, r]));
  const out = { ...c };
  for (const r of model.regions) if (r.parent && !isActive(byName, out, r.parent)) out[r.name] = r.initial;
  return out;
}

/** Um micro-passo: difunde `event` a todas as regiões ativas. */
function react(model: Model<unknown>, pre: Config, event: string) {
  const byName = new Map(model.regions.map(r => [r.name, r]));
  const next = { ...pre };
  const fired: Transition[] = [];
  const emits: Emit[] = [];
  for (const r of model.regions) {
    if (!isActive(byName, next, r.parent)) continue;
    const ts = model.transitions.filter(
      t => t.region === r.name && t.event === event && (t.from === '*' || t.from === next[r.name]) && (!t.guard || t.guard(pre))
    );
    if (ts.length > 1) throw new Error(`não determinístico: ${ts.length} transições em ${r.name} para ${event} em ${JSON.stringify(pre)}`);
    const t = ts[0];
    if (!t) continue;
    next[r.name] = t.to;
    fired.push(t);
    if (t.emits) emits.push(...t.emits);
  }
  return { config: normalize(model, next), fired, emits };
}

/** Aplica um evento (e toda a cadeia S que ele dispara). Pura. */
export function step(model: Model<unknown>, config: Config, event: string): StepResult {
  let c = config;
  const fired: Transition[] = [];
  const processed: string[] = [];
  const pending: string[] = [];
  const queue = [event];
  for (let n = 0; queue.length; n++) {
    if (n >= MAX_MICRO_STEPS) throw new Error(`cadeia S sem fim a partir de ${event}`);
    const e = queue.shift()!;
    const r = react(model, c, e);
    if (r.fired.length) processed.push(e);
    c = r.config;
    fired.push(...r.fired);
    for (const em of r.emits) (em.channel === 'S' ? queue : pending).push(em.event);
  }
  return { config: c, fired, processed, pending };
}

/** Eventos de `candidates` que disparam ao menos uma transição em `c`. */
export function enabledEvents(model: Model<unknown>, c: Config, candidates: string[] = model.externalEvents): string[] {
  return candidates.filter(e => react(model, c, e).fired.length > 0);
}
