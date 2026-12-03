/**
 * Golden test of the extraction: this kit's engine, applied to two models copied from the original project (Family
 * Vault; the fixtures keep its Portuguese domain names on purpose), must give the same numbers the original gives
 * (measured on 2026-12-02, commit f898b62). If a number changes, the extraction changed the engine's semantics.
 */
import { describe, it, expect } from 'vitest';
import { reduceSlice } from '../src/formal/reduce';
import { inviteModel } from './fixtures/fv-invite/model';
import { storageModel } from './fixtures/fv-storage/model';

describe('golden test: same numbers as the original project', () => {
  it('invites, browser slice: 62 configurations → 41 classes, no merge and no misleading screen', () => {
    const { lts, a } = reduceSlice(inviteModel, {
      setup: ['d.convidar.leitor.aberto'],
      events: ['m.abrirLink', 'navegador.entrar.m', 'navegador.entrar.o', 'navegador.sair', 'm.aceitar', 'dono.remover.m', 'dono.remover.o', 'dono.cancelarConvite']
    }, {
      business: ['papel_m', 'papel_o', 'convite', 'aba', 'sessao'],
      screen: ['conviteNaTela', 'resposta', 'sessao', 'codigoNaAba'],
      truth: ['papelM', 'papelO']
    }, 100_000);
    expect(lts.truncated).toBe(false);
    expect([a.configs, a.classes, a.screenClasses]).toEqual([62, 41, 41]);
    expect(a.merges).toEqual([]);
    expect(a.decoding).toEqual([]);
  });

  it('trash and storage, trash slice: 1,440 configurations → 552 classes; no misleading screen (#78 fixed)', () => {
    const { a } = reduceSlice(storageModel, {
      setup: ['usuario.enviar.x', 'usuario.salvar.x', 'usuario.enviar.y', 'usuario.salvar.y', 'usuario.usarComoAvatar'],
      events: ['usuario.excluir.x', 'usuario.excluir.y', 'usuario.excluir.p', 'usuario.restaurar.x', 'usuario.restaurar.y', 'usuario.restaurar.p',
        'usuario.excluirDefinitivo.x', 'usuario.excluirDefinitivo.y', 'usuario.esvaziar', 'usuario.recuperarTodos', 'usuario.recarregar',
        'tempo.passa30dias', 'job.diario', 'outroAparelho.excluir.y']
    }, {
      business: ['envio_x', 'envio_y', 'arquivo_x', 'arquivo_y', 'cota_x', 'cota_y', 'remota_x', 'remota_y', 'remota_p', 'est_x', 'est_y', 'est_p', 'mem_x', 'mem_y', 'mem_p', 'avatar'],
      screen: ['x', 'y', 'pessoa', 'lixeiraX', 'lixeiraY', 'lixeiraP', 'envioX', 'envioY'],
      truth: ['arquivoX', 'arquivoY', 'espacoUsado', 'salvoX', 'salvoY', 'salvoP', 'remotoX', 'remotoY', 'remotoP']
    });
    expect([a.configs, a.classes, a.screenClasses]).toEqual([1440, 552, 552]);
    expect(a.irrelevantRegions).toEqual(['orfao_x', 'intencao_x', 'intencao_y', 'intencao_p', 'navegador']);
    expect(a.decoding).toEqual([]);
  });
});
