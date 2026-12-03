/**
 * Modelo formal do domínio lixeira + envio de arquivo + cota (máquinas 17, 18, 22, 23 e 24 de docs/kb/flows/estados).
 * Descreve o código de HOJE, inclusive os defeitos conhecidos e a correção do ACHADOS #47. Semântica do passo em
 * ../types.ts; relatório em docs/kb/flows/estados/formal/LIXEIRA-ARMAZENAMENTO.md.
 *
 * Universo fixo e pequeno (o que basta para as corridas conhecidas):
 * - X: mídia com arquivo próprio (foto por padrão; `setup.x.documento` / `setup.x.video` trocam o tipo).
 * - Y: áudio com arquivo próprio (segundo arquivo: disputa de cota e item "que este aparelho não vê").
 * - P: pessoa, sem arquivo. O avatar dela é a URL da foto X (`usuario.usarComoAvatar`).
 *
 * Simplificações (o modelo NÃO representa; não procurar estes casos aqui):
 * - Escritas do cliente no Firestore (`setDoc`/`deleteDoc` de `trash/{id}`) saem por uma fila só, em ordem: o evento
 *   `firestore.lixeira.<i>` aplica a ÚLTIMA intenção (`pedido_<i>`). Reordenar duas escritas do cliente é impossível;
 *   o que corre é a escrita do cliente × a requisição HTTP ao servidor (V-05, V-15). Um id de lixeira por item.
 * - Tamanho real = declarado (sem `rejected`); um envio por item (novo envio só depois de recusado ou cancelado).
 * - Checar e reservar cota é atômico aqui (a corrida de dois `upload-url` simultâneos, F#16, fica fora).
 * - `limite` = quantos arquivos cabem (o plano do dono não muda em outra coisa; Museu e Passe fora).
 * - Árvore sem base, conflito de etag, troca de árvore, DUPLICADO, expurgo da árvore e da conta: fora (máquinas 16/17).
 * - A árvore deste aparelho reflete a exclusão feita por outro aparelho (`outroAparelho.excluir.*`), mas a lixeira
 *   local só muda na sincronização (é a premissa do #56).
 * - V-01 ("Recuperar Todos" com pessoa): supõe a lista na ordem dos ids (depois da sincronização): áudio e certidão
 *   antes da pessoa se perdem; foto e vídeo, depois dela, voltam.
 * - Job de 30 dias: se a pessoa e a foto vencem na mesma rodada, a pessoa (id menor) sai antes e não protege a foto.
 * - `tempo.passa30dias` = 31 dias: vence a lixeira, envelhece reservas pendentes (> 24 h) e vence o link de 15 min.
 * - `intencao_<i>` é variável fantasma (não existe no código): o último pedido do usuário sobre o item (manter ×
 *   apagar de vez). Serve só à invariante de perda de dados.
 */
import type { Config, Emit, Invariant, Model, Transition } from '../../../src/formal/types';
import { region, type StorageObservation } from './types-extra';

export const MEDIA = ['x', 'y'] as const;
export const ITEMS = ['x', 'y', 'p'] as const;
type Item = (typeof ITEMS)[number];
type Media = (typeof MEDIA)[number];

const A = (...events: string[]): Emit[] => events.map(event => ({ event, channel: 'A' as const }));
const is = (r: string, ...states: string[]) => (c: Config) => states.includes(c[r]);
const and = (...gs: ((c: Config) => boolean)[]) => (c: Config) => gs.every(g => g(c));
const not = (g: (c: Config) => boolean) => (c: Config) => !g(c);

const LIM: Record<string, number> = { ZERO: 0, UM: 1, DOIS: 2 };
const contados = (c: Config) => MEDIA.filter(i => c[`cota_${i}`] === 'UM').length;
/** `checkOwnerStorage`: usado + tamanho ≤ limite (uploads.ts:299, middleware.ts:261-265). */
const cabe = (c: Config) => contados(c) + 1 <= LIM[c.limite];
const algumLocal = (c: Config) => ITEMS.some(i => c[`local_${i}`] === 'SIM');
const PENDENTE = ['RESERVADO', 'CHEGOU'];
const CONCLUIDO = ['NO_MODAL', 'VINCULADO', 'DESCARTADO'];

export interface StorageModelOptions {
  /** ACHADOS #47 corrigido: `collectGcsPaths` abre os campos `*Json` e lê caminhos em URLs (avatar). Padrão: true. */
  fix47?: boolean;
}

export const externalEvents = [
  // usuário (este aparelho)
  'usuario.enviar.x', 'usuario.enviar.y', 'usuario.salvar.x', 'usuario.salvar.y', 'usuario.fecharModal.x', 'usuario.fecharModal.y',
  'usuario.excluir.x', 'usuario.excluir.y', 'usuario.excluir.p', 'usuario.restaurar.x', 'usuario.restaurar.y', 'usuario.restaurar.p',
  'usuario.excluirDefinitivo.x', 'usuario.excluirDefinitivo.y', 'usuario.excluirDefinitivo.p', 'usuario.esvaziar',
  'usuario.recuperarTodos', 'usuario.recarregar', 'usuario.usarComoAvatar',
  // falhas e outro aparelho
  'falha.put.x', 'falha.put.y', 'outroAparelho.excluir.y', 'outroAparelho.excluir.p',
  // job, tempo, cobrança e preparação
  'job.diario', 'tempo.passa30dias', 'cobranca.limite.zero', 'cobranca.limite.um', 'cobranca.limite.dois',
  'setup.x.documento', 'setup.x.video'
];

export function buildStorageModel(opts: StorageModelOptions = {}): Model<StorageObservation> {
  const fix47 = opts.fix47 ?? true;

  // -------------------------------------------------------------------------------------------------------
  // Regiões (pai antes da filha; o hub `navegador` por último, para as emissões globais saírem depois das por item)
  // -------------------------------------------------------------------------------------------------------
  const regions = [
    region('tipoX', '24', ['FOTO', 'DOCUMENTO', 'VIDEO'], 'FOTO'),
    region('limite', '23', ['ZERO', 'UM', 'DOIS'], 'DOIS'),
    ...MEDIA.flatMap(i => [
      region(`envio_${i}`, '22', ['NENHUM', 'RECUSADO', 'RESERVADO', 'CHEGOU', 'NO_MODAL', 'VINCULADO', 'DESCARTADO', 'CANCELADO'], 'NENHUM'),
      /** Reserva pendente com mais de 24 h (o job pega) e link de envio (15 min) vencido. */
      region(`velho_${i}`, '22', ['NAO', 'SIM'], 'NAO'),
      region(`arquivo_${i}`, '24', ['NAO', 'SIM', 'APAGADO'], 'NAO'),
      region(`cota_${i}`, '23', ['ZERO', 'UM'], 'ZERO'),
      /** Caminho guardado em `protectedOrphans`: o item saiu da lixeira com o arquivo protegido (18#25, ACHADOS #78). */
      region(`orfao_${i}`, '18', ['NAO', 'SIM'], 'NAO')
    ]),
    ...ITEMS.flatMap(i => [
      region(`remota_${i}`, '18', ['NAO', 'SIM'], 'NAO'),
      region(`prazo_${i}`, '18', ['DENTRO', 'VENCIDO'], 'DENTRO', `remota_${i}.SIM`),
      /** Última escrita pedida para `trash/{id}` (a fila do SDK aplica em ordem: vale a última). */
      region(`pedido_${i}`, '18', ['NAO', 'SIM'], 'NAO'),
      region(`mem_${i}`, '17', ['AUSENTE', 'NA_ARVORE'], i === 'p' ? 'NA_ARVORE' : 'AUSENTE'),
      region(`est_${i}`, '17', ['AUSENTE', 'NA_ARVORE'], i === 'p' ? 'NA_ARVORE' : 'AUSENTE'),
      region(`local_${i}`, '18', ['NAO', 'SIM'], 'NAO'),
      region(`intencao_${i}`, '18', ['MANTER', 'APAGAR'], 'MANTER')
    ]),
    region('avatar', '24', ['NAO', 'MEM', 'SALVO'], 'NAO'),
    region('navegador', '18', ['ABERTO'], 'ABERTO')
  ];

  const T: Transition[] = [];
  const t = (ids: string[], r: string, from: string | string[], to: string, event: string | string[], guard?: (c: Config) => boolean, emits?: Emit[]) => {
    for (const e of [event].flat()) for (const f of [from].flat()) T.push({ ids, region: r, from: f, to, event: e, guard, emits });
  };

  // --- Proteção "arquivo ainda usado" em purgeTrashItem (maintenance.ts:73-98) --------------------------------
  /** Estado salvo cita o arquivo: o próprio item vivo, ou o avatar (URL) da pessoa viva. Antes do #47, nunca. */
  const estProtege = (i: Media) => (c: Config) =>
    fix47 && (c[`est_${i}`] === 'NA_ARVORE' || (i === 'x' && c.est_p === 'NA_ARVORE' && c.avatar === 'SALVO'));
  /** Outro item da lixeira cita o arquivo (o registro da pessoa guarda a URL do avatar; `fromUrls` só existe com o #47). */
  const lixeiraProtege = (i: Media, sobrevive: (c: Config) => boolean) => (c: Config) =>
    fix47 && i === 'x' && c.remota_p === 'SIM' && c.avatar !== 'NAO' && sobrevive(c);

  /** Efeitos de `purgeTrashItem` sobre o item `i` quando `vale` (o documento existe no momento da leitura). */
  const purge = (ids: string[], event: string, i: Item, vale: (c: Config) => boolean, protege: (c: Config) => boolean) => {
    t(ids, `remota_${i}`, 'SIM', 'NAO', event, vale);
    t(ids, `pedido_${i}`, 'SIM', 'NAO', event, vale); // o servidor apagou o documento: uma escrita velha do cliente não o recria
    if (i === 'p') {
      // 18#26: a pessoa sai de vez e deixa de proteger; o arquivo pendente que ninguém mais cita é apagado
      for (const m of MEDIA) {
        // se o item voltou à lixeira, o registro dele cita o arquivo (`stillUsed`): a exclusão dele é que apaga
        const solto = and(vale, is(`orfao_${m}`, 'SIM'), is(`arquivo_${m}`, 'SIM'), is(`remota_${m}`, 'NAO'), not(estProtege(m)));
        t(['18#26', '23#7'], `cota_${m}`, 'UM', 'ZERO', event, solto);
        t(['18#26'], `orfao_${m}`, 'SIM', 'NAO', event, solto);
        t(['18#26', '23#7'], `arquivo_${m}`, 'SIM', 'APAGADO', event, solto);
      }
      return;
    }
    const apaga = and(vale, not(protege));
    t(ids, `arquivo_${i}`, 'SIM', 'APAGADO', event, apaga);
    t(ids, `cota_${i}`, 'UM', 'ZERO', event, and(apaga, is(`arquivo_${i}`, 'SIM')));
    // 18#25: protegido (avatar) → o registro sai, o arquivo fica e o caminho é guardado na árvore
    t(['18#25'], `orfao_${i}`, 'NAO', 'SIM', event, and(vale, protege, is(`arquivo_${i}`, 'SIM')));
    t(['18#26'], `orfao_${i}`, 'SIM', 'NAO', event, and(apaga, is(`arquivo_${i}`, 'SIM')));
  };

  for (const i of MEDIA) {
    const envio = `envio_${i}`;
    const pend = is(envio, ...PENDENTE);
    const recomeca = ['NENHUM', 'RECUSADO', 'CANCELADO'];
    // --- Envio (máquina 22) e cota (23) ---------------------------------------------------------------------
    t(['22#3', '22#5', '23#2'], envio, recomeca, 'RESERVADO', `usuario.enviar.${i}`, cabe, A(`navegador.put.${i}`));
    t(['22#4', '23#5'], envio, recomeca, 'RECUSADO', `usuario.enviar.${i}`, not(cabe));
    t(['23#2'], `cota_${i}`, 'ZERO', 'UM', `usuario.enviar.${i}`, and(cabe, is(envio, ...recomeca)));
    // PUT direto ao armazenamento: só com o link válido (15 min)
    t(['22#9'], envio, 'RESERVADO', 'CHEGOU', `navegador.put.${i}`, is(`velho_${i}`, 'NAO'), A(`navegador.confirmar.${i}`));
    t(['22#9'], `arquivo_${i}`, 'NAO', 'SIM', `navegador.put.${i}`, and(is(envio, 'RESERVADO'), is(`velho_${i}`, 'NAO')));
    t(['22#9', '23#3'], envio, 'CHEGOU', 'NO_MODAL', `navegador.confirmar.${i}`);
    t(['22#9'], `velho_${i}`, 'SIM', 'NAO', `navegador.confirmar.${i}`, is(envio, 'CHEGOU'));
    // PUT falha: o cliente chama upload-cancel na hora (storageService.ts:180-197)
    t(['22#6', '23#4'], envio, 'RESERVADO', 'CANCELADO', `falha.put.${i}`, is(`velho_${i}`, 'NAO'));
    t(['22#6', '23#4'], `cota_${i}`, 'UM', 'ZERO', `falha.put.${i}`, and(is(envio, 'RESERVADO'), is(`velho_${i}`, 'NAO')));
    // Job de envios abandonados (uploads.ts:230-238): sem objeto devolve; com objeto confirma (e ninguém vincula)
    t(['22#15', '23#4'], envio, 'RESERVADO', 'CANCELADO', 'job.diario', is(`velho_${i}`, 'SIM'));
    t(['22#14'], envio, 'CHEGOU', 'DESCARTADO', 'job.diario', is(`velho_${i}`, 'SIM'));
    t(['22#15', '23#4'], `cota_${i}`, 'UM', 'ZERO', 'job.diario', and(is(envio, 'RESERVADO'), is(`velho_${i}`, 'SIM')));
    t(['22#14'], `velho_${i}`, 'SIM', 'NAO', 'job.diario', pend);
    t(['22#8'], `velho_${i}`, 'NAO', 'SIM', 'tempo.passa30dias', pend);
    // Vincular à árvore (Salvar) ou fechar o modal com o envio pronto (ÓRFÃO)
    t(['22#18'], envio, 'NO_MODAL', 'VINCULADO', `usuario.salvar.${i}`, undefined, A('navegador.gravar'));
    t(['22#18', '24#1'], `mem_${i}`, 'AUSENTE', 'NA_ARVORE', `usuario.salvar.${i}`, is(envio, 'NO_MODAL'));
    t(['22#18'], `intencao_${i}`, 'APAGAR', 'MANTER', `usuario.salvar.${i}`, is(envio, 'NO_MODAL'));
    t(['22#21'], envio, 'NO_MODAL', 'DESCARTADO', `usuario.fecharModal.${i}`);
    t(['22#13'], envio, 'NO_MODAL', 'DESCARTADO', 'usuario.recarregar');
  }

  for (const i of ITEMS) {
    const mem = `mem_${i}`, est = `est_${i}`, local = `local_${i}`, remota = `remota_${i}`, pedido = `pedido_${i}`, intencao = `intencao_${i}`;
    const fs = `firestore.lixeira.${i}`;
    const naArvore = is(mem, 'NA_ARVORE');
    const naLixeira = is(local, 'SIM');
    // --- Mover para a lixeira (18#1/#2): sai da memória, entra no localStorage, setDoc sem esperar ------------
    t(i === 'p' ? ['18#2'] : ['18#1', '24#14'], mem, 'NA_ARVORE', 'AUSENTE', `usuario.excluir.${i}`, undefined, A('navegador.gravar', fs));
    t(['18#1'], local, 'NAO', 'SIM', `usuario.excluir.${i}`, naArvore);
    t(['18#1'], pedido, 'NAO', 'SIM', `usuario.excluir.${i}`, naArvore);
    t(['18#1'], intencao, 'APAGAR', 'MANTER', `usuario.excluir.${i}`, naArvore);
    // --- Restaurar um (18#9/#10): também item vencido e já expurgado (o botão não confere o prazo) -------------
    t(['18#9', '18#10'], local, 'SIM', 'NAO', `usuario.restaurar.${i}`, undefined, A(fs, 'navegador.gravar'));
    t(['18#9'], pedido, 'SIM', 'NAO', `usuario.restaurar.${i}`, naLixeira);
    t(['18#9', '24#15'], mem, 'AUSENTE', 'NA_ARVORE', `usuario.restaurar.${i}`, naLixeira);
    t(['18#9'], intencao, 'APAGAR', 'MANTER', `usuario.restaurar.${i}`, naLixeira);
    // --- Excluir permanentemente (18#16): só o servidor apaga (arquivo e depois registro) — #7 corrigido 02/12/2026 --
    t(['18#16'], local, 'SIM', 'NAO', `usuario.excluirDefinitivo.${i}`, undefined, A(`servidor.purge.${i}`));
    t(['18#16'], intencao, 'MANTER', 'APAGAR', `usuario.excluirDefinitivo.${i}`, naLixeira);
    // --- Esvaziar (18#17): só /trash/empty (servidor apaga arquivos e documentos) — #7 corrigido 02/12/2026 --------
    t(['18#17'], local, 'SIM', 'NAO', 'usuario.esvaziar');
    t(['18#17'], intencao, 'MANTER', 'APAGAR', 'usuario.esvaziar', c => c[local] === 'SIM' || c[remota] === 'SIM');
    // --- Recuperar Todos (18#13): restoreAll — pessoas primeiro, nada apagado no servidor (#6, #10, #56 corrigidos 02/12/2026)
    t(['18#13'], local, 'SIM', 'NAO', 'usuario.recuperarTodos', undefined, A(fs));
    t(['18#13'], pedido, 'SIM', 'NAO', 'usuario.recuperarTodos', naLixeira);
    t(['18#13'], mem, 'AUSENTE', 'NA_ARVORE', 'usuario.recuperarTodos', naLixeira);
    t(['18#13', '18#15'], intencao, 'APAGAR', 'MANTER', 'usuario.recuperarTodos', algumLocal);
    // --- Escrita do cliente chega ao Firestore (18#3, #4 se perdida): vale a última intenção -----------------
    t(['18#3'], remota, 'NAO', 'SIM', fs, is(pedido, 'SIM'));
    t(['18#3'], remota, 'SIM', 'NAO', fs, is(pedido, 'NAO'));
    t(['18#3'], `prazo_${i}`, 'VENCIDO', 'DENTRO', fs, is(pedido, 'SIM')); // novo expiresAt
    // --- Gravação da árvore (17#11/#14, 1,5 s) e recarga (17#24, 17#3) -------------------------------------
    t(['17#14', '18#11'], est, 'AUSENTE', 'NA_ARVORE', 'navegador.gravar', naArvore);
    t(['17#14'], est, 'NA_ARVORE', 'AUSENTE', 'navegador.gravar', not(naArvore));
    t(['17#3'], mem, 'AUSENTE', 'NA_ARVORE', 'usuario.recarregar', is(est, 'NA_ARVORE'));
    t(['17#3', '17#24'], mem, 'NA_ARVORE', 'AUSENTE', 'usuario.recarregar', is(est, 'AUSENTE'));
    // --- Sincronização de 2,5 s (18#7): o Firestore sobrescreve o localStorage ------------------------------
    t(['18#7'], local, 'NAO', 'SIM', 'navegador.sincronizar', is(remota, 'SIM'));
    t(['18#4', '18#5', '18#7'], local, 'SIM', 'NAO', 'navegador.sincronizar', is(remota, 'NAO'));
    // --- Tempo e job da lixeira (18#21/#22) -----------------------------------------------------------------
    t(['18#21'], `prazo_${i}`, 'DENTRO', 'VENCIDO', 'tempo.passa30dias');
    const vencido = and(is(remota, 'SIM'), is(`prazo_${i}`, 'VENCIDO'));
    t(['18#22'], intencao, 'MANTER', 'APAGAR', 'job.diario', vencido);
    // --- Outro aparelho move para a lixeira (18#15): árvore já sem o item, lixeira local não sincronizada --------
    if (i !== 'p' && i !== 'y') continue;
    const outro = and(naArvore, is(est, 'NA_ARVORE'), is(remota, 'NAO'));
    t(['18#15'], mem, 'NA_ARVORE', 'AUSENTE', `outroAparelho.excluir.${i}`, outro);
    t(['18#15'], est, 'NA_ARVORE', 'AUSENTE', `outroAparelho.excluir.${i}`, outro);
    t(['18#15'], remota, 'NAO', 'SIM', `outroAparelho.excluir.${i}`, outro);
    t(['18#15'], pedido, 'NAO', 'SIM', `outroAparelho.excluir.${i}`, outro); // a escrita mais recente do documento
    t(['18#15'], intencao, 'APAGAR', 'MANTER', `outroAparelho.excluir.${i}`, outro);
  }

  // --- Exclusão definitiva no servidor (18#18/#19, 23#7) e job (18#22, 23#8) -------------------------------
  const jobVence = (i: Item) => and(is(`remota_${i}`, 'SIM'), is(`prazo_${i}`, 'VENCIDO'));
  for (const i of ITEMS) {
    const sim = is(`remota_${i}`, 'SIM');
    const m = i as Media;
    const viaPurge = i === 'p' ? () => false : (c: Config) => estProtege(m)(c) || lixeiraProtege(m, () => true)(c);
    // /trash/empty: a pessoa (id menor que foto e vídeo) sai antes e deixa de proteger a foto
    const viaVazia = i === 'p' ? () => false : estProtege(m);
    const viaJob = i === 'p' ? () => false : (c: Config) => estProtege(m)(c) || lixeiraProtege(m, is('prazo_p', 'DENTRO'))(c);
    purge(['18#18', '23#7'], `servidor.purge.${i}`, i, sim, viaPurge);
    purge(['18#17', '18#15', '23#7'], 'servidor.esvaziar', i, sim, viaVazia);
    purge(['18#22', '23#8'], 'job.diario', i, jobVence(i), viaJob);
  }

  // --- Avatar (24#16): a pessoa usa a foto X do acervo; só a URL é guardada -----------------------------------
  t(['24#16'], 'avatar', 'NAO', 'MEM', 'usuario.usarComoAvatar',
    c => c.mem_p === 'NA_ARVORE' && c.mem_x === 'NA_ARVORE' && c.tipoX === 'FOTO' && c.arquivo_x === 'SIM', A('navegador.gravar'));
  t(['17#14'], 'avatar', 'MEM', 'SALVO', 'navegador.gravar');
  t(['17#24'], 'avatar', 'MEM', 'NAO', 'usuario.recarregar');

  // --- Tipo de X, limite (23#9/#11) -----------------------------------------------------------------------------
  const virgem = (c: Config) => c.envio_x === 'NENHUM' && c.avatar === 'NAO';
  t([], 'tipoX', 'FOTO', 'DOCUMENTO', 'setup.x.documento', virgem);
  t([], 'tipoX', 'FOTO', 'VIDEO', 'setup.x.video', virgem);
  for (const [ev, alvo] of [['cobranca.limite.zero', 'ZERO'], ['cobranca.limite.um', 'UM'], ['cobranca.limite.dois', 'DOIS']])
    t(['23#1', '23#9', '23#11'], 'limite', ['ZERO', 'UM', 'DOIS'].filter(s => s !== alvo), alvo, ev);

  // --- Hub: emissões únicas de ações globais -------------------------------------------------------------------
  t(['18#17'], 'navegador', 'ABERTO', 'ABERTO', 'usuario.esvaziar', algumLocal, A('servidor.esvaziar'));
  t(['18#13'], 'navegador', 'ABERTO', 'ABERTO', 'usuario.recuperarTodos', algumLocal, A('navegador.gravar'));
  t(['18#7'], 'navegador', 'ABERTO', 'ABERTO', 'usuario.recarregar', undefined, A('navegador.sincronizar'));

  return { regions, transitions: T, externalEvents, initial: () => Object.fromEntries(regions.map(r => [r.name, r.initial])), observe, invariants };
}

// -----------------------------------------------------------------------------------------------------------
// Observação
// -----------------------------------------------------------------------------------------------------------
const midia = (c: Config, i: Media) => (c[`mem_${i}`] !== 'NA_ARVORE' ? 'ausente' : c[`arquivo_${i}`] === 'SIM' ? 'visivel' : 'quebrado');
const modal = (c: Config, i: Media): StorageObservation['envioX'] => {
  const e = c[`envio_${i}`];
  return e === 'RECUSADO' ? 'recusado' : PENDENTE.includes(e) ? 'enviando' : e === 'NO_MODAL' ? 'pronto' : e === 'CANCELADO' ? 'falhou' : 'nenhum';
};
const arquivo = (c: Config, i: Media) => (c[`arquivo_${i}`] === 'SIM' ? 'guardado' : c[`arquivo_${i}`] === 'APAGADO' ? 'apagado' : 'nenhum');

export function observe(c: Config): StorageObservation {
  return {
    x: midia(c, 'x'),
    y: midia(c, 'y'),
    pessoa: c.mem_p !== 'NA_ARVORE' ? 'ausente' : c.avatar === 'NAO' ? 'sem_foto' : c.arquivo_x === 'SIM' ? 'com_foto' : 'foto_quebrada',
    lixeiraX: c.local_x === 'SIM',
    lixeiraY: c.local_y === 'SIM',
    lixeiraP: c.local_p === 'SIM',
    espacoUsado: MEDIA.filter(i => c[`cota_${i}`] === 'UM').length,
    envioX: modal(c, 'x'),
    envioY: modal(c, 'y'),
    arquivoX: arquivo(c, 'x'),
    arquivoY: arquivo(c, 'y'),
    salvoX: c.est_x === 'NA_ARVORE',
    salvoY: c.est_y === 'NA_ARVORE',
    salvoP: c.est_p === 'NA_ARVORE',
    remotoX: c.remota_x === 'SIM',
    remotoY: c.remota_y === 'SIM',
    remotoP: c.remota_p === 'SIM'
  };
}

// -----------------------------------------------------------------------------------------------------------
// Invariantes (INTERACOES.md §4: I11, I12, I13, I16)
// -----------------------------------------------------------------------------------------------------------
const naArv = (c: Config, i: Item) => c[`mem_${i}`] === 'NA_ARVORE' || c[`est_${i}`] === 'NA_ARVORE';
const criado = (c: Config, i: Item) => i === 'p' || c[`envio_${i}`] === 'VINCULADO';
const perdido = (c: Config, i: Item) =>
  criado(c, i) && c[`mem_${i}`] === 'AUSENTE' && c[`est_${i}`] === 'AUSENTE' && c[`local_${i}`] === 'NAO' && c[`remota_${i}`] === 'NAO';
/** Quem ainda cita o arquivo: árvore (memória ou salva), lixeira (local ou remota), avatar da pessoa, modal aberto. */
const referenciado = (c: Config, i: Media) =>
  naArv(c, i) || c[`local_${i}`] === 'SIM' || c[`remota_${i}`] === 'SIM' || c[`envio_${i}`] === 'NO_MODAL' ||
  (i === 'x' && c.avatar !== 'NAO' && (naArv(c, 'p') || c.local_p === 'SIM' || c.remota_p === 'SIM'));

export const invariants: Invariant[] = [
  {
    id: 'I11', checkAt: 'always', fidelity: 'approximate',
    description:
      'Nenhum arquivo em uso é apagado: item na árvore (memória ou salva) ou avatar de pessoa na árvore com o arquivo já ' +
      'apagado do armazenamento (ARQUIVO_APAGADO). Inclui I15 (o job apaga o que acabou de ser restaurado). Fora: A58, A69.',
    holds: c =>
      MEDIA.every(i => !(c[`arquivo_${i}`] === 'APAGADO' && naArv(c, i))) &&
      !(c.arquivo_x === 'APAGADO' && c.avatar !== 'NAO' && naArv(c, 'p'))
  },
  {
    id: 'I12', checkAt: 'always', fidelity: 'approximate',
    description: 'Nada binário no estado da árvore. Só a miniatura de vídeo em base64 (#8); `blob:` de HEIC (#16) e laboratório ficam fora.',
    holds: c => !(c.tipoX === 'VIDEO' && naArv(c, 'x'))
  },
  {
    id: 'I13', checkAt: 'quiescent', fidelity: 'approximate',
    description:
      'Nenhuma edição confirmada ao usuário se perde: sem eventos em trânsito, a memória do aparelho = o estado salvo, e ' +
      'nenhum item some de todo lugar (árvore, lixeira local e remota) sem pedido de exclusão definitiva, esvaziar ou prazo vencido.',
    holds: c =>
      ITEMS.every(i => c[`mem_${i}`] === c[`est_${i}`]) && c.avatar !== 'MEM' &&
      ITEMS.every(i => !perdido(c, i) || c[`intencao_${i}`] === 'APAGAR')
  },
  {
    id: 'I16', checkAt: 'quiescent', fidelity: 'approximate',
    description:
      'Todo byte cobrado na cota é de arquivo vivo e referenciado, e vice-versa. Reserva pendente (link emitido, PUT ou ' +
      'confirmação a caminho, até o job de 24 h) é legítima. Fora: F#16, A46, A57, A67.',
    holds: c =>
      MEDIA.every(i => {
        const vivo = c[`arquivo_${i}`] === 'SIM' && referenciado(c, i);
        return c[`cota_${i}`] === 'UM' ? vivo || PENDENTE.includes(c[`envio_${i}`]) : !vivo;
      })
  }
];

export const storageModel = buildStorageModel();

// -----------------------------------------------------------------------------------------------------------
// Abstração do servidor real (conformidade)
// -----------------------------------------------------------------------------------------------------------
export interface StorageSnapshot {
  /** Último `storage_uploads` de cada mídia (null = nunca pediu link ou foi recusado). */
  uploads: Record<Media, { status: 'pending' | 'completed' | 'canceled' | 'rejected' } | null>;
  /** O objeto do último envio existe no armazenamento. */
  files: Record<Media, boolean>;
  /** Documento `trash/{id}` de cada item. */
  trash: Record<Item, { expiresAt?: string } | null>;
  /** `storageUsedBytes` do dono menos a base usada para simular o limite. */
  usedBytes: number;
  sizes: Record<Media, number>;
}

/**
 * O que o servidor guarda, no vocabulário de `serverView`. Envio: `pending` sem objeto = RESERVADO, com objeto = CHEGOU;
 * `completed` = CONCLUIDO (o modelo distingue modal aberto, vinculado e descartado: lado do cliente). Cota: decodifica
 * `usedBytes` pelos tamanhos distintos de X e Y; valor que não decodifica = DERIVA.
 */
export function abstractFromStorage(s: StorageSnapshot, now: Date): Config {
  const out: Config = {};
  for (const i of MEDIA) {
    const u = s.uploads[i];
    out[`envio_${i}`] = !u ? 'NENHUM' : u.status === 'pending' ? (s.files[i] ? 'CHEGOU' : 'RESERVADO') : u.status === 'completed' ? 'CONCLUIDO' : 'CANCELADO';
    out[`arquivo_${i}`] = s.files[i] ? 'SIM' : 'NAO';
  }
  for (const i of ITEMS) {
    const d = s.trash[i];
    out[`remota_${i}`] = d ? 'SIM' : 'NAO';
    if (d) out[`prazo_${i}`] = d.expiresAt && d.expiresAt < now.toISOString() ? 'VENCIDO' : 'DENTRO';
  }
  const combo = [[0, 0], [1, 0], [0, 1], [1, 1]].find(([a, b]) => a * s.sizes.x + b * s.sizes.y === s.usedBytes);
  out.cota_x = combo ? (combo[0] ? 'UM' : 'ZERO') : 'DERIVA';
  out.cota_y = combo ? (combo[1] ? 'UM' : 'ZERO') : 'DERIVA';
  return out;
}

/** A config do modelo projetada nas mesmas chaves de `abstractFromStorage`. */
export function serverView(c: Config): Config {
  const out: Config = {};
  for (const i of MEDIA) {
    const e = c[`envio_${i}`];
    out[`envio_${i}`] = e === 'RECUSADO' ? 'NENHUM' : CONCLUIDO.includes(e) ? 'CONCLUIDO' : e;
    out[`arquivo_${i}`] = c[`arquivo_${i}`] === 'SIM' ? 'SIM' : 'NAO';
  }
  for (const i of ITEMS) {
    out[`remota_${i}`] = c[`remota_${i}`];
    if (c[`remota_${i}`] === 'SIM') out[`prazo_${i}`] = c[`prazo_${i}`];
  }
  out.cota_x = c.cota_x;
  out.cota_y = c.cota_y;
  return out;
}
