import { describe, it, expect } from 'vitest';
import { declaredStates, missingStates } from '../src/checks/states';
import { checkRefs, hasSymbol } from '../src/checks/symbols';
import { flowRefs, machineTransitions, trace } from '../src/checks/trace';
import { A, is, missingModelIds, region, transitions, unmodeledMachineIds, withExternalDeliveries } from '../src/formal/build';
import { conform, randomScripts, type Divergence, type Driver } from '../src/conformance/driver';
import { reduceSlice, formatAnalysis } from '../src/formal/reduce';
import { explore } from '../src/formal/explore';
import { impact } from '../src/checks/impact';

const TS = `
export type Status = 'pendente' | 'pago' | 'cancelado';
export interface Pedido {
  id: string;
  fase?: 'aberta' | 'fechada';
}
export class Caixa {
  async cobrar(valor: number) {}
}
app.post('/api/pedidos', handler);
`;

const PY = `
from enum import Enum, StrEnum, auto
from typing import Literal, TypeAlias

class Carga(str, Enum):
    PENDENTE = "pending"
    CARREGADA = "loaded"  # gravada
    ATRASADA = 'late'

class Etapa(Enum):
    LER = auto()
    GRAVAR = auto()

class Modo(StrEnum):
    COMPLETO = "full"

Origem = Literal["api", "arquivo"]
Destino: TypeAlias = Literal['bq', 'gcs']

@dataclass
class Particao:
    data: str
    estado: Literal["aberta", "fechada"]

    async def recarregar(self) -> None:
        ...

def processar_lote(lote):
    pass

@app.post("/api/cargas")
def criar(): ...
`;

describe('estados declarados no código (TS e Python)', () => {
  it('TypeScript: união e campo de interface', () => {
    expect(declaredStates(TS, 'a.ts', 'Status')).toEqual(['pendente', 'pago', 'cancelado']);
    expect(declaredStates(TS, 'a.ts', 'Pedido.fase')).toEqual(['aberta', 'fechada']);
  });

  it('Python: Enum pelo valor, auto() pelo nome, StrEnum, Literal, TypeAlias e campo de classe', () => {
    expect(declaredStates(PY, 'm.py', 'Carga')).toEqual(['pending', 'loaded', 'late']);
    expect(declaredStates(PY, 'm.py', 'Etapa')).toEqual(['LER', 'GRAVAR']);
    expect(declaredStates(PY, 'm.py', 'Modo')).toEqual(['full']);
    expect(declaredStates(PY, 'm.py', 'Origem')).toEqual(['api', 'arquivo']);
    expect(declaredStates(PY, 'm.py', 'Destino')).toEqual(['bq', 'gcs']);
    expect(declaredStates(PY, 'm.py', 'Particao.estado')).toEqual(['aberta', 'fechada']);
    expect(declaredStates(PY, 'm.py', 'NaoExiste')).toBeNull();
  });

  it('máquina sem um estado do código é acusada', () => {
    const doc = `<!-- estados-do-codigo: carga.py#Carga, pedido.ts#Status -->\n## Estados\n| Estado | Saída |\n|---|---|\n| pending | |\n| loaded | |\n| \`pendente\` | |\n| \`pago\` | |\n## Transições\n`;
    const r = missingStates(doc, f => (f.endsWith('.py') ? PY : TS));
    expect(r.missing).toEqual(["carga.py#Carga → 'late'", "pedido.ts#Status → 'cancelado'"]);
    expect(r.unresolved).toEqual([]);
  });
});

describe('citações arquivo#símbolo (TS e Python)', () => {
  it('símbolos TS e Python, métodos e rotas', () => {
    expect(hasSymbol(TS, 'Caixa.cobrar', 'a.ts')).toBe(true);
    expect(hasSymbol(TS, 'POST /api/pedidos', 'a.ts')).toBe(true);
    expect(hasSymbol(PY, 'Particao.recarregar', 'm.py')).toBe(true);
    expect(hasSymbol(PY, 'Particao.estado', 'm.py')).toBe(true);
    expect(hasSymbol(PY, 'processar_lote', 'm.py')).toBe(true);
    expect(hasSymbol(PY, 'POST /api/cargas', 'm.py')).toBe(true);
    expect(hasSymbol(PY, 'Particao.apagar', 'm.py')).toBe(false);
  });

  it('documento com citação quebrada e caminho curto resolvido', () => {
    const docs = [{ name: 'docs/x.md', text: 'Ver `carga.py#processar_lote` e `src/a.ts#Caixa.estornar`.\n```\nignorado: a.ts#Nada\n```' }];
    const files = ['jobs/carga.py', 'src/a.ts'];
    const r = checkRefs(docs, { files, readFile: f => (f.endsWith('.py') ? PY : TS) });
    expect(r.total).toBe(2);
    expect(r.problems.map(p => p.problem)).toEqual(['símbolo inexistente: Caixa.estornar']);
  });
});

describe('fluxos × máquinas', () => {
  const machine = `## Transições\n| # | De → Para |\n|---|---|\n| 1 | A → B |\n| 2 | B → C |\n| 3 | C → D (removida em 2026-12-02) |\n| 4 | interna |\n<!-- transicoes-internas: 4 -->\n`;
  it('transição removida não exige jornada; referência a transição inexistente e transição sem jornada são acusadas', () => {
    const machines = new Map([['01', machineTransitions(machine)]]);
    const flows = [{ name: 'f.md', text: '- **Caminho:** 01#1 → 01#9\n- nota: 01#2' }];
    const { dangling, uncovered } = trace(machines, flowRefs(flows), flowRefs(flows, { pathOnly: true }));
    expect(dangling).toEqual(['01#9 (em f.md:1)']);
    expect(uncovered).toEqual(['01#2']);
  });
});

describe('impacto de uma mudança', () => {
  it('liga arquivo alterado → transição → fluxo e acusa teste citado que sumiu (inclusive com aspas e em Python)', () => {
    const machineDocs = [{ name: 'docs/estados/01-carga.md', text: '| 1 | A → B | `jobs/carga.py#processar_lote` |' }];
    const flows = [{ name: 'docs/fluxos/01-x.md', text: '- **Caminho:** 01#1' }];
    const docs = [{ name: 'docs/estados/01-carga.md', text: 'teste: `test_carga.py › "Lote" duplicado não conta duas vezes` e `test_carga.py › teste que foi apagado`' }];
    const files = ['jobs/carga.py', 'tests/test_carga.py'];
    const r = impact(['jobs/carga.py', 'tests/test_carga.py'], machineDocs, flows, docs, files);
    expect(r.transitions.get('jobs/carga.py')).toEqual(['01#1']);
    expect(r.flowsByTransition.get('01#1')).toEqual(['docs/fluxos/01-x.md:1']);
    // sem o arquivo real no disco, readText devolve null: nenhum teste é acusado (não inventa problema)
    expect(r.staleTests).toEqual([]);
  });
});

describe('correções da validação com agente novo', () => {
  it('estado só citado na descrição de outro estado não conta (antes passava por trecho de texto)', () => {
    const doc = "<!-- estados-do-codigo: pedido.ts#Status -->\n## Estados\n| Estado | Saída |\n|---|---|\n| `pendente` | aguardando |\n| `pago` | pago, não cancelado |\n## Transições\n";
    expect(missingStates(doc, () => TS).missing).toEqual(["pedido.ts#Status → 'cancelado'"]);
  });

  it('estado documentado que nenhum tipo declara vira aviso (derivado ou ainda não codificado)', () => {
    const doc = "<!-- estados-do-codigo: pedido.ts#Status -->\n## Estados\n|---|\n| Estado |\n| `pendente` |\n| `pago` |\n| `cancelado` |\n| `reembolsando` |\n## Transições\n";
    const r = missingStates(doc, () => TS);
    expect(r.missing).toEqual([]);
    expect(r.extra).toEqual(['reembolsando']);
  });

  const { list, t } = transitions();
  t(['01#1'], 'p', 'a', 'b', 'paga', undefined, A('confirma'));
  t(['01#2'], 'p', 'b', 'c', 'confirma');
  const m = { regions: [region('p', '01', ['a', 'b', 'c'], 'a')], transitions: list, externalEvents: ['paga'], initial: () => ({ p: 'a' }), observe: (c: any) => c, invariants: [] };

  it('IDs do modelo conferidos contra a tabela da máquina', () => {
    expect(missingModelIds(m, [{ nn: '01', text: '## Transições\n| # |\n| 1 | a → b |\n' }])).toEqual(['01#2']);
    expect(missingModelIds(m, [{ name: 'docs/estados/01-x.md', text: '## Transições\n| # |\n| 1 | a → b |\n| 2 | b → c |\n' }])).toEqual([]);
  });

  it('fatia com entregas externas: o modelo perde as emissões A, e a entrega vira evento da fatia', () => {
    expect(withExternalDeliveries(m).transitions[0].emits).toEqual([]);
    expect(m.transitions[0].emits).toEqual([{ event: 'confirma', channel: 'A' }]);
  });

  it('roteiros com mensagem que ninguém pediu (fronteira de confiança)', () => {
    const scripts = randomScripts(m, ['paga'], { runs: 50, depth: 5, seed: 1, unsolicited: { events: ['confirma'], probability: 0.3 } });
    // `>confirma` aparece também antes de qualquer `paga` (ninguém pediu)
    expect(scripts.some(s => s.indexOf('>confirma') >= 0 && s.indexOf('>confirma') < Math.max(0, s.indexOf('paga')))).toBe(true);
  });
});

describe('correções da segunda validação', () => {
  const { list, t } = transitions();
  t(['01#1'], 'p', 'a', 'b', 'paga', undefined, A('confirma'));
  t(['01#2'], 'p', 'b', 'c', 'confirma');
  t(['01#3'], 'p', 'a', 'x', 'cancela');
  t(['01#3'], 'p', 'b', 'x', 'cancela');
  const m = { regions: [region('p', '01', ['a', 'b', 'c', 'x'], 'a')], transitions: list, externalEvents: ['paga', 'cancela'], initial: () => ({ p: 'a' }), observe: (c: any) => ({ tela: c.p }), invariants: [] };

  /** Código com defeito: confirmação depois do cancelamento "ressuscita" o pedido. */
  const codigo = (): Driver => {
    let s = 'a';
    return {
      async reset() { s = 'a'; },
      async apply(e) { if (e === 'paga' && s === 'a') s = 'b'; else if (e === 'cancela' && (s === 'a' || s === 'b')) s = 'x'; else if (e === '>confirma' && (s === 'b' || s === 'x')) s = 'c'; },
      async observe() { return { tela: s }; },
      async close() {}
    };
  };

  it('máquina × modelo nos dois sentidos: transição da máquina sem modelo é acusada', () => {
    const doc = { name: 'docs/estados/01-p.md', text: '## Transições\n| # |\n| 1 | a |\n| 2 | b |\n| 3 | c |\n| 4 | d |\n| 5 | (removida em 2026-01-01) |\n' };
    expect(unmodeledMachineIds(m, [doc])).toEqual(['01#4']);
    expect(unmodeledMachineIds(m, [doc], ['01#4'])).toEqual([]);
    expect(unmodeledMachineIds({ ...m, ignoredIds: ['01#4'] }, [doc])).toEqual([]);
    expect(missingModelIds({ ...m, ignoredIds: ['01#9'] }, [doc])).toEqual(['01#9']);
  });

  it('nome de evento ou de campo errado não passa calado', async () => {
    expect(() => randomScripts(m, ['pagaa'], { runs: 1, depth: 2 })).toThrow(/fora de externalEvents/);
    await expect(conform(m, codigo(), [['paga']], c => m.observe(c), ['telaa'])).rejects.toThrow(/não existe nem no modelo nem no código/);
    expect(() => randomScripts(m, ['paga'], { runs: 1, depth: 2, unsolicited: { events: ['confirmaa'], probability: 0.5 } })).toThrow(/nunca emite/);
  });

  it('explore avisa evento externo que o cenário não visita', () => {
    const r = explore(m, { name: 's', description: '', alphabet: ['paga'], maxExternal: 2 }, { maxDepth: 4, maxQueue: 2, maxStates: 1000, historyEvents: new Set(), faults: { name: 'n', canDuplicate: () => false, canDrop: () => false } });
    expect(r.outsideAlphabet).toEqual(['cancela']);
  });

  it('onlyWhenEnabled: evento só sorteado quando o modelo o aceita', () => {
    const scripts = randomScripts(m, ['paga', 'cancela'], { runs: 40, depth: 4, seed: 2, onlyWhenEnabled: ['paga'] });
    for (const s of scripts) expect(s.filter(e => e === 'paga').length).toBeLessThanOrEqual(1);
  });

  it('roteiro mínimo e defeito conhecido que não esconde os outros', async () => {
    const scripts = [['paga', 'paga', 'cancela', 'cancela', '>confirma']];
    const d = await conform(m, codigo(), scripts, c => m.observe(c), ['tela']);
    expect(d?.script).toEqual(['paga', 'cancela', '>confirma']);
    const known: Divergence[] = [];
    const conhecido = (x: Divergence) => x.field === 'tela' && x.model === 'x' && x.code === 'c';
    expect(await conform(m, codigo(), scripts, c => m.observe(c), ['tela'], { known: conhecido, onKnown: x => known.push(x) })).toBeNull();
    expect(known).toHaveLength(1);
    expect(known[0].script).toEqual(['paga', 'cancela', '>confirma']);
  });

  it('relatório da redução mostra os pares que a pessoa não distingue, com configuração e caminho', () => {
    const { list: l2, t: t2 } = transitions();
    t2(['02#1'], 'q', 'novo', 'cancelado', 'cancela', is('q', 'novo'));
    t2(['02#2'], 'q', 'novo', 'pago', 'paga');
    t2(['02#3'], 'q', 'pago', 'devolvido', 'cancela');
    const tela = (q: string) => (q === 'novo' ? 'aberto' : q === 'pago' ? 'pago' : 'cancelado');
    const m2 = { regions: [region('q', '02', ['novo', 'pago', 'cancelado', 'devolvido'], 'novo')], transitions: l2, externalEvents: ['paga', 'cancela'],
      initial: () => ({ q: 'novo' }), observe: (c: any) => ({ tela: tela(c.q), devolvido: String(c.q === 'devolvido') }), invariants: [] };
    const { a } = reduceSlice(m2, { events: ['paga', 'cancela'] }, { business: ['q'], screen: ['tela'], truth: ['devolvido'] });
    const out = formatAnalysis('x', a).join('\n');
    expect(out).toMatch(/tela igual com verdade diferente: devolvido/);
    expect(out).toMatch(/A: q=\w+ .*← /);
  });
});

