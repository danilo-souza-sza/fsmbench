/**
 * Modelo formal do domínio convites + membros e papéis + entrega da árvore (máquinas 09, 10, 11, 12 e 16 de
 * docs/kb/flows/estados). Descreve o código de HOJE, com os defeitos conhecidos. Semântica do passo em ../types.ts;
 * relatório em docs/kb/flows/estados/formal/CONVITES-PAPEIS.md. Citações de código por símbolo (não por linha).
 *
 * Universo fixo:
 * - D (Dona): cria a árvore (dono), tem plano (PRO por padrão: a Entrega exige PRO), cria os convites.
 * - M (Maria): a convidada. Começa sem plano (teste vencido). Pode assinar, virar editora, receber a árvore.
 * - O (Outra conta): usa o MESMO navegador que Maria (parente no computador da família). Nunca é convidada: se
 *   vira membro, foi pela aba (aceite automático com a conta logada, `pending_invite_code` órfão).
 * - Um convite por vez (slot `convite_*`), sempre criado por D: papel editor/leitor, nominal para Maria ou link aberto.
 *   Um novo só quando o anterior acabou (aceito, cancelado ou vencido).
 *
 * Eventos assíncronos (A): o aceite em voo (`servidor.aceitar.<x>`: a requisição /join sai do navegador e chega
 * depois; o dono pode remover, cancelar ou entregar no meio) e a segunda fase do expurgo de conta
 * (`job.expurgo.apagar.<x>`: `executeDeletion` confere os membros e só depois apaga; um aceite pode cair no meio, N6).
 * O resto é uma requisição atômica (transação no Firestore) e sai como resposta (`resposta`).
 *
 * Simplificações (o modelo NÃO representa; não procurar estes casos aqui):
 * - Cache de papel (60 s) e de dono (5 min) por instância (B-24/A45): o modelo tem uma instância só.
 * - Transferência não atômica (B-09): `transferTree` é um passo só aqui.
 * - Herdeiro e `/transfer-ownership` (suporte), editor revogando convite, lixeira da árvore (B-06), regras do Firestore
 *   (B-27: conta bloqueada escreve pelo SDK; 11#14: editor apaga convite) e #27 (conta não verificada: replay da
 *   conformidade). Sair da árvore não existe (12#10, B-08): não há evento.
 * - `tempo.passa15dias` = 15 dias: vence o convite (14 d), a carência da exclusão (14 d) e o teste recriado (14 d).
 *   Não passa com aceite ou expurgo em voo (uma requisição não dura 15 dias).
 * - `conta_x = EXCLUIDA` ≈ `accountDeleted` no membro. O aceite em voo de uma conta já expurgada ainda chega (token
 *   emitido antes vale até 1 h, 10#19): é o único caminho em que uma conta excluída age.
 * - `marca_*` (LIVRE/REMOVIDA/REBAIXADA) é variável fantasma (não existe no código): o dono tirou a pessoa ou o papel
 *   de editor e ainda não houve convite novo nem promoção. Serve só às invariantes I14 e I14b.
 */
import type { Config, Emit, Invariant, Model, Transition } from '../../../src/formal/types';
import { region, type InviteObservation } from './types-extra';

export const PESSOAS = ['d', 'm', 'o'] as const;
export type Pessoa = (typeof PESSOAS)[number];
const CONTAS = ['d', 'm'] as const;
type ComConta = (typeof CONTAS)[number];

export type Codigo = 'OK' | 'R400' | 'R402' | 'R403' | 'R404' | 'R409' | 'R410';
const CODIGOS: Codigo[] = ['OK', 'R400', 'R402', 'R403', 'R404', 'R409', 'R410'];

// --- leituras da config ----------------------------------------------------------------------------------------
const papel = (c: Config, x: Pessoa) => c[`papel_${x}`];
export const membro = (c: Config, x: Pessoa) => c.arvore === 'VIVA' && papel(c, x) !== 'NAO_MEMBRO';
const conta = (c: Config, x: Pessoa) => (x === 'o' ? 'ATIVA' : c[`conta_${x}`]);
/** `blockDeletedAccounts`: exclusão pedida → toda /api/* (menos /account) responde 403 ACCOUNT_DELETED. */
const bloq = (c: Config, x: Pessoa) => conta(c, x) === 'EM_EXCLUSAO';
const registro = (c: Config, x: Pessoa) => (x === 'o' ? 'SIM' : c[`registro_${x}`]);
/** `billingCanEdit` = plano em vigor ≠ FREE (o teste conta como plano, B-11). O não tem plano. */
export const canEdit = (c: Config, x: Pessoa) =>
  x === 'o' ? false : x === 'd' ? ['PRO', 'FAMILIA', 'TESTE'].includes(c.plano_d) : ['SIM', 'TESTE'].includes(c.plano_m);
/** Depois de `ensureUser`: conta expurgada (registro apagado) volta como TESTE novo (`store.ensureUser`, 12#18). */
const canEditRevive = (c: Config, x: Pessoa) => registro(c, x) === 'NAO' || canEdit(c, x);
export const dono = (c: Config): Pessoa | null => (c.arvore !== 'VIVA' ? null : PESSOAS.find(x => papel(c, x) === 'OWNER') ?? null);
/** `accountDeleted` no documento de membro (só D e M têm conta que pode ser expurgada). */
const marcado = (c: Config, x: Pessoa) => x !== 'o' && c[`marcado_${x}`] === 'SIM';
/** `planDeletion`/`executeDeletion`: outros membros da árvore sem `accountDeleted`. */
const outros = (c: Config, x: Pessoa) => PESSOAS.filter(y => y !== x && membro(c, y) && !marcado(c, y));
const conviteAberto = (c: Config) => c.convite === 'PENDENTE' || c.convite === 'REUTILIZAVEL';
const conviteValido = (c: Config) => conviteAberto(c) && c.convite_vencido === 'NAO';
/** `familyTrees/{id}.ownerId` (segunda fonte do dono: Modo Museu, espaço, exclusão de conta). */
export const titular = (c: Config): ComConta => (c.titular === 'D' ? 'd' : 'm');
/** Há um dono que consegue entrar (conta não expurgada). */
const donoAge = (c: Config) => dono(c) !== null && conta(c, dono(c)!) !== 'EXCLUIDA';
const semVoo = (c: Config) => PESSOAS.every(x => c[`voo_${x}`] === 'NAO') && CONTAS.every(x => c[`expurgo_${x}`] === 'NAO');

/** `GET /invitations/info`: o que a página do link mostra (público, sem conferir e-mail nem árvore). */
const info = (c: Config): Codigo => (!conviteAberto(c) ? 'R404' : c.convite_vencido === 'SIM' ? 'R410' : 'OK');

/** `POST /join` como `x` (`treesRouter.post('/join')` → `acceptInvitation` → `checkInvitationForUser`). */
const decideAceitar = (x: Pessoa) => (c: Config): Codigo => {
  if (bloq(c, x)) return 'R403';
  if (!conviteAberto(c)) return 'R404'; // a busca filtra status PENDING
  if (c.convite_vencido === 'SIM') return 'R410';
  if (c.convite_alvo === 'M' && x !== 'm') return 'R403'; // e-mail de destino diferente
  if (c.arvore !== 'VIVA') return 'R404'; // "A árvore deste convite não existe mais."
  return 'OK';
};
/** `decideJoin`: papel e convite depois do aceite aceito. */
function aceite(c: Config, x: Pessoa) {
  const editor = c.convite_papel === 'EDITOR';
  const pode = canEditRevive(c, x);
  const atual = papel(c, x);
  if (atual === 'NAO_MEMBRO') {
    const precisa = editor && !pode;
    return { papel: precisa ? 'VIEWER' : editor ? 'EDITOR' : 'VIEWER', convite: precisa ? 'REUTILIZAVEL' : 'ACEITO' };
  }
  if (atual === 'VIEWER' && editor) return pode ? { papel: 'EDITOR', convite: 'ACEITO' } : { papel: atual, convite: 'REUTILIZAVEL' };
  return { papel: atual, convite: c.convite };
}

export interface InviteModelOptions {
  /** Convite válido por MAIS tempo que a carência da exclusão (hoje 14 = 14): o tempo vence a exclusão, não o convite. */
  conviteDuraMaisQueCarencia?: boolean;
}

export const externalEvents = [
  'd.convidar.editor.m', 'd.convidar.editor.aberto', 'd.convidar.leitor.m', 'd.convidar.leitor.aberto', 'dono.cancelarConvite',
  'd.aceitar', 'm.aceitar', 'm.abrirLink', 'navegador.entrar.m', 'navegador.entrar.o', 'navegador.sair',
  'dono.remover.d', 'dono.remover.m', 'dono.remover.o', 'dono.rebaixar.d', 'dono.rebaixar.m', 'dono.rebaixar.o',
  'dono.promover.d', 'dono.promover.m', 'dono.promover.o', 'd.transferir.m', 'd.entregar.m',
  'm.assinar', 'm.perderPlano', 'd.plano.pro', 'd.plano.familia', 'd.plano.sem',
  'd.pedirExclusao', 'd.cancelarExclusao', 'm.pedirExclusao', 'm.cancelarExclusao',
  'tempo.passa15dias', 'job.expurgo.d', 'job.expurgo.m'
];

export function buildInviteModel(opts: InviteModelOptions = {}): Model<InviteObservation> {
  const regions = [
    region('arvore', '16', ['VIVA', 'APAGADA'], 'VIVA'),
    region('titular', '12', ['D', 'M'], 'D'),
    region('convite', '11', ['NENHUM', 'PENDENTE', 'REUTILIZAVEL', 'ACEITO', 'CANCELADO'], 'NENHUM'),
    region('convite_vencido', '11', ['NAO', 'SIM'], 'NAO'),
    region('convite_papel', '11', ['EDITOR', 'LEITOR'], 'LEITOR'),
    region('convite_alvo', '11', ['ABERTO', 'M'], 'ABERTO'),
    ...PESSOAS.flatMap(x => [
      region(`papel_${x}`, '12', ['NAO_MEMBRO', 'VIEWER', 'EDITOR', 'OWNER'], x === 'd' ? 'OWNER' : 'NAO_MEMBRO'),
      region(`marca_${x}`, '12', ['LIVRE', 'REMOVIDA', 'REBAIXADA'], 'LIVRE'),
      region(`voo_${x}`, '09', ['NAO', 'SIM'], 'NAO')
    ]),
    region('plano_d', '12', ['PRO', 'FAMILIA', 'TESTE', 'SEM'], 'PRO'),
    region('plano_m', '12', ['SIM', 'TESTE', 'NAO'], 'NAO'),
    ...CONTAS.flatMap(x => [
      region(`registro_${x}`, '10', ['SIM', 'NAO'], 'SIM'),
      /** `accountDeleted` no membro: o expurgo marca; um documento novo (aceite depois de remover) não tem. */
      region(`marcado_${x}`, '12', ['NAO', 'SIM'], 'NAO'),
      region(`conta_${x}`, '10', ['ATIVA', 'EM_EXCLUSAO', 'EXCLUIDA'], 'ATIVA'),
      region(`prazo_${x}`, '10', ['DENTRO', 'VENCIDO'], 'DENTRO', `conta_${x}.EM_EXCLUSAO`),
      /** Expurgo entre as fases, com o vínculo LIDO na fase 1 (`listTreesOfMember` + `tree.ownerId`). */
      region(`expurgo_${x}`, '10', ['NAO', 'DONO', 'MEMBRO', 'FORA'], 'NAO'),
      region(`travado_${x}`, '10', ['NAO', 'SIM'], 'NAO')
    ]),
    region('perdeu', '16', ['NAO', 'SIM'], 'NAO'),
    region('sessao', '09', ['NINGUEM', 'M', 'O'], 'NINGUEM'),
    region('aba', '09', ['NAO', 'SIM'], 'NAO'),
    region('resposta', '11', ['NENHUMA', ...CODIGOS], 'NENHUMA')
  ];
  const statesOf = new Map(regions.map(r => [r.name, r.states]));

  const T: Transition[] = [];
  const t = (ids: string[], r: string, from: string | string[], to: string, event: string, guard?: (c: Config) => boolean, emits?: Emit[]) => {
    for (const f of [from].flat()) T.push({ ids, region: r, from: f, to, event, guard, emits });
  };
  /** Região `r` vai para `fn(c)` (undefined = não muda). Uma transição por destino; guardas exclusivas. */
  const derive = (ids: string[], r: string, event: string, fn: (c: Config) => string | undefined, emitsFor?: (to: string) => Emit[] | undefined) => {
    for (const to of statesOf.get(r)!) t(ids, r, '*', to, event, c => c[r] !== to && fn(c) === to, emitsFor?.(to));
  };
  /** Requisição HTTP: `resposta` recebe o código; cada efeito só vale com OK (e quando `pode`). */
  const req = (ids: string[], event: string, pode: (c: Config) => boolean, decide: (c: Config) => Codigo | undefined,
    efeitos: Record<string, (c: Config) => string | undefined> = {}) => {
    for (const cod of CODIGOS) t(ids, 'resposta', '*', cod, event, c => pode(c) && decide(c) === cod);
    for (const [r, fn] of Object.entries(efeitos)) derive(ids, r, event, c => (pode(c) && decide(c) === 'OK' ? fn(c) : undefined));
  };
  const A = (e: string): Emit[] => [{ event: e, channel: 'A' }];
  const reviver = (x: ComConta) => ({
    [`registro_${x}`]: (c: Config) => (registro(c, x) === 'NAO' ? 'SIM' : undefined),
    [`plano_${x}`]: (c: Config) => (registro(c, x) === 'NAO' ? 'TESTE' : undefined)
  });

  // --- Criar convite (11#1): só D cria; editor só pelo dono; quem não é dono precisa de plano ---------------------
  for (const [p, P] of [['editor', 'EDITOR'], ['leitor', 'LEITOR']])
    for (const [a, Al] of [['m', 'M'], ['aberto', 'ABERTO']]) {
      const ev = `d.convidar.${p}.${a}`;
      req(['11#1'], ev, c => conta(c, 'd') !== 'EXCLUIDA' && (!conviteAberto(c) || c.convite_vencido === 'SIM'), c => {
        if (bloq(c, 'd')) return 'R403';
        if (!membro(c, 'd') || papel(c, 'd') === 'VIEWER') return 'R403'; // requireTreeRole('editor')
        if (P === 'EDITOR' && papel(c, 'd') !== 'OWNER') return 'R403';
        if (papel(c, 'd') !== 'OWNER' && !canEdit(c, 'd')) return 'R402';
        return 'OK';
      }, {
        convite: () => 'PENDENTE', convite_vencido: () => 'NAO', convite_papel: () => P, convite_alvo: () => Al,
        // fantasma: convite novo autoriza a volta de quem ele alcança
        marca_m: () => 'LIVRE', ...(Al === 'ABERTO' ? { marca_d: () => 'LIVRE', marca_o: () => 'LIVRE' } : {})
      });
    }
  // --- Revogar (11#13): o dono atual revoga qualquer convite pendente ---------------------------------------------
  req(['11#13'], 'dono.cancelarConvite', c => donoAge(c) && c.convite !== 'NENHUM',
    c => (bloq(c, dono(c)!) ? 'R403' : !conviteAberto(c) ? 'R400' : 'OK'), { convite: () => 'CANCELADO' });

  // --- Aceite (11#8-#12, 12#2-#3): sai do navegador (A) e o servidor decide quando chega --------------------------
  for (const x of PESSOAS) {
    const ev = `servidor.aceitar.${x}`;
    derive(['11#8'], `voo_${x}`, ev, () => 'NAO');
    req(['11#8', '11#9', '11#10', '11#11', '11#12', '12#2', '12#3'], ev, () => true, decideAceitar(x), {
      [`papel_${x}`]: c => aceite(c, x).papel,
      convite: c => aceite(c, x).convite,
      ...(x !== 'o' ? { [`marcado_${x}`]: (c: Config) => (papel(c, x) === 'NAO_MEMBRO' ? 'NAO' : undefined) } : {})
    });
    // `loadBilling` antes de procurar o convite: conta expurgada (token antigo) volta como TESTE (10#19)
    if (x !== 'o') for (const [r, fn] of Object.entries(reviver(x))) derive(['10#19'], r, ev, c => (!bloq(c, x) ? fn(c) : undefined));
  }
  for (const x of ['d', 'm'] as const)
    t(['11#8'], `voo_${x}`, 'NAO', 'SIM', `${x}.aceitar`, c => conta(c, x) !== 'EXCLUIDA', A(`servidor.aceitar.${x}`));

  // --- Navegador compartilhado (09, 11#3-#6, #19): Maria abre o link; login; logout não limpa a aba ---------------
  // Logado: aceita sozinho com a conta da aba (11#5, ACHADOS #26). Sem conta: guarda o código (11#3).
  const vooLivre = (c: Config) => c.sessao === 'NINGUEM' || c[`voo_${c.sessao.toLowerCase()}`] === 'NAO';
  req(['11#3', '11#4', '11#5'], 'm.abrirLink', vooLivre, info, {});
  derive(['11#3', '11#4'], 'aba', 'm.abrirLink', c => (vooLivre(c) ? (info(c) === 'OK' && c.sessao === 'NINGUEM' ? 'SIM' : 'NAO') : undefined));
  for (const [x, X] of [['m', 'M'], ['o', 'O']] as const) {
    t(['11#5'], `voo_${x}`, 'NAO', 'SIM', 'm.abrirLink', c => c.sessao === X && info(c) === 'OK', A(`servidor.aceitar.${x}`));
    // Login com o código na aba: /login manda para /convite?codigo= e 11#5 aceita (11#19, 09#35, B-05)
    const ev = `navegador.entrar.${x}`;
    const pode = (c: Config) => c.sessao === 'NINGUEM' && conta(c, x) !== 'EXCLUIDA' && c[`voo_${x}`] === 'NAO';
    t(['09#10'], 'sessao', 'NINGUEM', X, ev, pode);
    t(['11#19', '09#35'], 'aba', 'SIM', 'NAO', ev, pode);
    t(['11#19'], `voo_${x}`, 'NAO', 'SIM', ev, c => pode(c) && c.aba === 'SIM' && info(c) === 'OK', A(`servidor.aceitar.${x}`));
    for (const cod of CODIGOS) t(['11#19'], 'resposta', '*', cod, ev, c => pode(c) && c.aba === 'SIM' && info(c) === cod);
  }
  t(['09#26'], 'sessao', ['M', 'O'], 'NINGUEM', 'navegador.sair'); // não limpa `pending_invite_code` (B-05/B-14)

  // --- Dono remove, rebaixa e promove (12#4, #5, #9; 11#20) ----------------------------------------------------
  for (const x of PESSOAS) {
    const pode = (c: Config) => donoAge(c) && dono(c) !== x;
    const base = (c: Config): Codigo | undefined => (bloq(c, dono(c)!) ? 'R403' : !membro(c, x) ? 'R404' : undefined);
    req(['12#9', '11#20'], `dono.remover.${x}`, pode, c => base(c) ?? 'OK', {
      [`papel_${x}`]: () => 'NAO_MEMBRO', [`marca_${x}`]: () => 'REMOVIDA', ...(x !== 'o' ? { [`marcado_${x}`]: () => 'NAO' } : {})
    });
    req(['12#5'], `dono.rebaixar.${x}`, pode, c => base(c) ?? 'OK', {
      [`papel_${x}`]: () => 'VIEWER',
      [`marca_${x}`]: c => (papel(c, x) === 'EDITOR' ? 'REBAIXADA' : undefined)
    });
    req(['12#4', '12#18'], `dono.promover.${x}`, pode, c => base(c) ?? (canEditRevive(c, x) ? 'OK' : 'R402'), {
      [`papel_${x}`]: () => 'EDITOR', [`marca_${x}`]: () => 'LIVRE', ...(x !== 'o' ? reviver(x) : {})
    });
  }

  // --- Transferência a editor (12#11, 16#14) e Entrega da Árvore (12#12, 16#15): D → M; cancelam os convites (11#15)
  const donoD = (c: Config) => papel(c, 'd') === 'OWNER' && c.arvore === 'VIVA' && conta(c, 'd') !== 'EXCLUIDA';
  const fimTransf = { titular: () => 'M', papel_m: () => 'OWNER', marca_m: () => 'LIVRE', convite: (c: Config) => (conviteAberto(c) ? 'CANCELADO' : undefined), ...reviver('m') };
  req(['12#11', '16#14', '11#15'], 'd.transferir.m', donoD, c =>
    bloq(c, 'd') ? 'R403' : !membro(c, 'm') || papel(c, 'm') !== 'EDITOR' ? 'R400' : canEditRevive(c, 'm') ? 'OK' : 'R402',
  { ...fimTransf, papel_d: () => 'VIEWER' });
  req(['12#12', '16#15', '11#15'], 'd.entregar.m', donoD, c =>
    bloq(c, 'd') ? 'R403' : c.plano_d !== 'PRO' ? 'R402' : !membro(c, 'm') ? 'R400' : 'OK',
  { ...fimTransf, papel_d: c => (canEdit(c, 'd') ? 'EDITOR' : 'VIEWER'), marca_d: () => 'LIVRE' });

  // --- Planos (01 via 12#6/#7): Maria assina ou perde; o plano de D muda --------------------------------------------
  const ativa = (x: ComConta) => (c: Config) => registro(c, x) === 'SIM' && conta(c, x) !== 'EXCLUIDA';
  t(['12#7'], 'plano_m', ['NAO', 'TESTE'], 'SIM', 'm.assinar', ativa('m'));
  t(['12#6'], 'plano_m', ['SIM', 'TESTE'], 'NAO', 'm.perderPlano', ativa('m'));
  for (const [ev, to] of [['d.plano.pro', 'PRO'], ['d.plano.familia', 'FAMILIA'], ['d.plano.sem', 'SEM']])
    t(['12#6', '12#7'], 'plano_d', ['PRO', 'FAMILIA', 'TESTE', 'SEM'].filter(s => s !== to), to, ev, ativa('d'));

  // --- Exclusão de conta (10#10-#17): pedido, cancelamento, expurgo em duas fases ---------------------------------
  for (const x of CONTAS) {
    const pode = (c: Config) => conta(c, x) !== 'EXCLUIDA';
    req(['10#10', '10#11', '12#16'], `${x}.pedirExclusao`, pode, c => (titular(c) === x && membro(c, x) && outros(c, x).length ? 'R409' : 'OK'),
      { [`conta_${x}`]: c => (conta(c, x) === 'ATIVA' ? 'EM_EXCLUSAO' : undefined) });
    req(['10#12'], `${x}.cancelarExclusao`, pode, () => 'OK', { [`conta_${x}`]: c => (conta(c, x) === 'EM_EXCLUSAO' ? 'ATIVA' : undefined) });
    // Fase 1 (`executeDeletion`): titular de árvore com outro membro ativo → bloqueada (10#16, B-25); senão lê o
    // vínculo (dono, membro ou fora) e segue. A fase 2 age sobre o que LEU, não sobre o que é agora.
    const ev = `job.expurgo.${x}`;
    const pronto = (c: Config) => conta(c, x) === 'EM_EXCLUSAO' && c[`prazo_${x}`] === 'VENCIDO' && c[`expurgo_${x}`] === 'NAO';
    const trava = (c: Config) => titular(c) === x && membro(c, x) && outros(c, x).length > 0;
    t(['10#16'], `travado_${x}`, 'NAO', 'SIM', ev, c => pronto(c) && trava(c));
    const lido = (c: Config) => (!membro(c, x) ? 'FORA' : titular(c) === x ? 'DONO' : 'MEMBRO');
    for (const s of ['DONO', 'MEMBRO', 'FORA'])
      t(['10#17'], `expurgo_${x}`, 'NAO', s, ev, c => pronto(c) && !trava(c) && lido(c) === s, A(`job.expurgo.apagar.${x}`));
    // Fase 2: apaga a árvore lida como sua (com quem entrou no meio, N6), marca o membro, cancela os convites dele
    const fase2 = `job.expurgo.apagar.${x}`;
    const emCurso = (c: Config) => c[`expurgo_${x}`] !== 'NAO';
    const apagaArvore = (c: Config) => c[`expurgo_${x}`] === 'DONO' && c.arvore === 'VIVA';
    t(['10#17'], 'arvore', 'VIVA', 'APAGADA', fase2, apagaArvore);
    for (const y of PESSOAS)
      derive(['10#17', '12#17'], `papel_${y}`, fase2, c =>
        apagaArvore(c) ? 'NAO_MEMBRO' : c[`expurgo_${x}`] === 'MEMBRO' && y === x && membro(c, x) ? 'VIEWER' : undefined);
    t(['10#17'], 'perdeu', 'NAO', 'SIM', fase2, c => apagaArvore(c) && outros(c, x).length > 0);
    for (const y of CONTAS)
      derive(['10#17', '12#17'], `marcado_${y}`, fase2, c =>
        apagaArvore(c) ? 'NAO' : c[`expurgo_${x}`] === 'MEMBRO' && y === x && membro(c, x) ? 'SIM' : undefined);
    if (x === 'd') derive(['11#16'], 'convite', fase2, c => (emCurso(c) && conviteAberto(c) ? 'CANCELADO' : undefined));
    t(['10#17'], `conta_${x}`, ['EM_EXCLUSAO', 'ATIVA'], 'EXCLUIDA', fase2, emCurso); // cancelar no meio não segura
    t(['10#17'], `registro_${x}`, 'SIM', 'NAO', fase2, emCurso);
    derive(['10#17'], `plano_${x}`, fase2, c => (emCurso(c) ? (x === 'd' ? 'SEM' : 'NAO') : undefined));
    t(['10#17'], `expurgo_${x}`, ['DONO', 'MEMBRO', 'FORA'], 'NAO', fase2);
  }

  // --- Tempo (11#17, 10#14): 15 dias vencem o convite, a carência e o teste recriado ----------------------------------
  if (!opts.conviteDuraMaisQueCarencia) t(['11#17'], 'convite_vencido', 'NAO', 'SIM', 'tempo.passa15dias', c => semVoo(c) && conviteAberto(c));
  for (const x of CONTAS) t(['10#14'], `prazo_${x}`, 'DENTRO', 'VENCIDO', 'tempo.passa15dias', semVoo);
  t(['12#6'], 'plano_m', 'TESTE', 'NAO', 'tempo.passa15dias', semVoo);
  t(['12#6'], 'plano_d', 'TESTE', 'SEM', 'tempo.passa15dias', semVoo);

  return { regions, transitions: T, externalEvents, initial: () => Object.fromEntries(regions.map(r => [r.name, r.initial])), observe, invariants };
}

// -----------------------------------------------------------------------------------------------------------
// Observação
// -----------------------------------------------------------------------------------------------------------
const PAPEL: Record<string, InviteObservation['papelD']> = { NAO_MEMBRO: 'nenhum', VIEWER: 'leitor', EDITOR: 'editor', OWNER: 'dono' };
const CONTA: Record<string, InviteObservation['contaD']> = { ATIVA: 'ativa', EM_EXCLUSAO: 'em_exclusao', EXCLUIDA: 'excluida' };
/** `GET /api/billing/tree` (requireTreeRole('viewer')): resposta da API para um token válido (inclusive de conta expurgada). */
export const ve = (c: Config, x: Pessoa) => membro(c, x) && !bloq(c, x);
/** Plano do dono para `requireEditableTree` (`ownerBilling`: titular sem registro → plano de quem pede). */
const donoPodeEditar = (c: Config, x: Pessoa) => (registro(c, titular(c)) === 'NAO' ? canEdit(c, x) : canEdit(c, titular(c)));
/** `POST /api/trees/trash/empty`: requireTreeRole('editor') + `requireEditableTree` (plano próprio e do titular). */
export const edita = (c: Config, x: Pessoa) => ve(c, x) && ['EDITOR', 'OWNER'].includes(papel(c, x)) && canEdit(c, x) && donoPodeEditar(c, x);

export function observe(c: Config): InviteObservation {
  const i = info(c);
  return {
    papelD: PAPEL[membro(c, 'd') ? papel(c, 'd') : 'NAO_MEMBRO'],
    papelM: PAPEL[membro(c, 'm') ? papel(c, 'm') : 'NAO_MEMBRO'],
    papelO: PAPEL[membro(c, 'o') ? papel(c, 'o') : 'NAO_MEMBRO'],
    veD: ve(c, 'd'), veM: ve(c, 'm'), veO: ve(c, 'o'),
    editaD: edita(c, 'd'), editaM: edita(c, 'm'), editaO: edita(c, 'o'),
    conviteNaTela: i === 'OK' ? 'valido' : i === 'R410' ? 'expirado' : 'nao_encontrado',
    resposta: c.resposta,
    sessao: c.sessao === 'M' ? 'm' : c.sessao === 'O' ? 'o' : 'ninguem',
    codigoNaAba: c.aba === 'SIM',
    arvore: c.arvore === 'VIVA',
    contaD: CONTA[c.conta_d],
    contaM: CONTA[c.conta_m],
    exclusaoTravada: c.travado_d === 'SIM' || c.travado_m === 'SIM'
  };
}

// -----------------------------------------------------------------------------------------------------------
// Invariantes (INTERACOES.md §4: I14; as de segurança e as do expurgo são deste relatório)
// -----------------------------------------------------------------------------------------------------------
export const invariants: Invariant[] = [
  {
    id: 'I14', checkAt: 'always', fidelity: 'exact',
    description: 'Ninguém removido de uma árvore volta sem convite novo: depois de "remover", só um convite criado depois traz a pessoa de volta.',
    holds: c => PESSOAS.every(x => c[`marca_${x}`] !== 'REMOVIDA' || !membro(c, x))
  },
  {
    id: 'I14b', checkAt: 'always', fidelity: 'exact',
    description: 'Papel nunca acima do concedido: quem o dono rebaixou de editor não volta a editor sem convite novo ou promoção.',
    holds: c => PESSOAS.every(x => c[`marca_${x}`] !== 'REBAIXADA' || papel(c, x) !== 'EDITOR' || !membro(c, x))
  },
  {
    id: 'S1', checkAt: 'always', fidelity: 'exact',
    description: 'Ninguém entra numa árvore sem convite destinado a ele: a Outra conta (mesmo navegador, nunca convidada) não vira membro.',
    holds: c => !membro(c, 'o')
  },
  {
    id: 'S2', checkAt: 'always', fidelity: 'exact',
    description: 'Editor sem plano não edita: quem a API deixa editar tem plano próprio e o dono tem plano.',
    holds: c => PESSOAS.every(x => !edita(c, x) || (canEdit(c, x) && donoPodeEditar(c, x)))
  },
  {
    id: 'S3', checkAt: 'always', fidelity: 'exact',
    description: 'Conta excluída não ganha papel: membro com conta expurgada fica leitor (ou fora).',
    holds: c => CONTAS.every(x => conta(c, x) !== 'EXCLUIDA' || !membro(c, x) || papel(c, x) === 'VIEWER')
  },
  {
    id: 'D1', checkAt: 'always', fidelity: 'exact',
    description: 'Árvore viva tem um dono de verdade: o titular (`ownerId`) é membro `owner` e a conta dele existe (B-09, 12#18).',
    holds: c => c.arvore !== 'VIVA' || (papel(c, titular(c)) === 'OWNER' && conta(c, titular(c)) !== 'EXCLUIDA')
  },
  {
    id: 'N6', checkAt: 'always', fidelity: 'approximate',
    description: 'O expurgo de conta nunca apaga uma árvore que tem outro membro ativo (INTERACOES N6, ACHADOS #60).',
    holds: c => c.perdeu === 'NAO'
  },
  {
    id: 'B25', checkAt: 'always', fidelity: 'approximate',
    description: 'Exclusão vencida não trava: o expurgo nunca encontra a conta como dona de árvore com outro membro (achados/B.md B-25, A43).',
    holds: c => c.travado_d === 'NAO' && c.travado_m === 'NAO'
  }
];

export const inviteModel = buildInviteModel();

// -----------------------------------------------------------------------------------------------------------
// Abstração do servidor real (conformidade)
// -----------------------------------------------------------------------------------------------------------
export interface InviteSnapshot {
  treeExists: boolean;
  /** `familyTrees/{id}.ownerId` traduzido para d/m/o (null = árvore apagada). */
  ownerId: Pessoa | null;
  /** Último convite criado (status gravado e vencimento pelo relógio). */
  invite: { status: 'PENDING' | 'ACCEPTED' | 'CANCELLED'; expired: boolean } | null;
  members: Record<Pessoa, { role: string; accountDeleted?: boolean } | null>;
  /** Registro de cobrança de D e M (null = apagado no expurgo). */
  billing: Record<ComConta, { deletedAt?: string | null; canEdit: boolean } | null>;
}

/** O que o servidor guarda, nas chaves de `serverView`. */
export function abstractFromServer(s: InviteSnapshot): Config {
  const out: Config = {
    arvore: s.treeExists ? 'VIVA' : 'APAGADA',
    dono: s.treeExists && s.ownerId ? s.ownerId : 'nenhum',
    convite: !s.invite ? 'NENHUM' : s.invite.status === 'PENDING' ? 'PENDENTE' : s.invite.status === 'ACCEPTED' ? 'ACEITO' : 'CANCELADO'
  };
  if (s.invite?.status === 'PENDING') out.convite_vencido = s.invite.expired ? 'SIM' : 'NAO';
  for (const x of PESSOAS) {
    const m = s.treeExists ? s.members[x] : null;
    out[`papel_${x}`] = !m ? 'NAO_MEMBRO' : ({ owner: 'OWNER', editor: 'EDITOR', viewer: 'VIEWER' } as Record<string, string>)[m.role] ?? `?${m.role}`;
    out[`marcado_${x}`] = m?.accountDeleted ? 'SIM' : 'NAO';
  }
  for (const x of CONTAS) {
    const b = s.billing[x];
    out[`conta_${x}`] = !b ? 'SEM_REGISTRO' : b.deletedAt ? 'EM_EXCLUSAO' : 'ATIVA';
    if (b) out[`plano_${x}`] = b.canEdit ? 'PODE' : 'NAO_PODE';
  }
  return out;
}

/** A config do modelo projetada nas mesmas chaves de `abstractFromServer`. */
export function serverView(c: Config): Config {
  const out: Config = {
    arvore: c.arvore,
    dono: c.arvore === 'VIVA' ? titular(c) : 'nenhum',
    convite: c.convite === 'REUTILIZAVEL' ? 'PENDENTE' : c.convite
  };
  if (conviteAberto(c)) out.convite_vencido = c.convite_vencido;
  for (const x of PESSOAS) {
    out[`papel_${x}`] = membro(c, x) ? papel(c, x) : 'NAO_MEMBRO';
    out[`marcado_${x}`] = membro(c, x) && marcado(c, x) ? 'SIM' : 'NAO';
  }
  for (const x of CONTAS) {
    out[`conta_${x}`] = registro(c, x) === 'NAO' ? 'SEM_REGISTRO' : conta(c, x) === 'EM_EXCLUSAO' ? 'EM_EXCLUSAO' : 'ATIVA';
    if (registro(c, x) === 'SIM') out[`plano_${x}`] = canEdit(c, x) ? 'PODE' : 'NAO_PODE';
  }
  return out;
}
