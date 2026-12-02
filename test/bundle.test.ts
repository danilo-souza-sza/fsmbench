/**
 * A skill empacotada (`npm run build:skill`) tem de dar os mesmos números do código-fonte e rodar num projeto sem
 * dependências, só com `node`. Se este teste falhar, a skill está desatualizada ou o empacotamento mudou a semântica.
 */
import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
// @ts-ignore — módulo gerado pelo build (tipos em index.d.mts)
import * as lib from '../skill/maquinas-de-estado/scripts/lib/index.mjs';
import { inviteModel } from './fixtures/fv-invite/model';

const SKILL = join(__dirname, '../skill/maquinas-de-estado');
const CLI = join(SKILL, 'scripts/maquinas.mjs');

describe('skill empacotada', () => {
  it('foi montada (rode `npm run build:skill`)', () => {
    for (const f of ['scripts/maquinas.mjs', 'scripts/lib/index.mjs', 'scripts/lib/index.d.mts', 'scripts/python/maquinas_driver/__init__.py', 'templates/REGRAS-AGENTE.md', 'VERSION'])
      expect(existsSync(join(SKILL, f)), f).toBe(true);
  });

  it('teste de ouro contra o motor empacotado: convites 62 → 41 classes, igual ao Family Vault', () => {
    const { a } = lib.reduceSlice(inviteModel, {
      setup: ['d.convidar.leitor.aberto'],
      events: ['m.abrirLink', 'navegador.entrar.m', 'navegador.entrar.o', 'navegador.sair', 'm.aceitar', 'dono.remover.m', 'dono.remover.o', 'dono.cancelarConvite']
    }, { business: ['papel_m', 'papel_o', 'convite', 'aba', 'sessao'], screen: ['conviteNaTela', 'resposta', 'sessao', 'codigoNaAba'], truth: ['papelM', 'papelO'] }, 100_000);
    expect([a.configs, a.classes]).toEqual([62, 41]);
  });

  it('projeto sem dependências: `node maquinas.mjs reduce` carrega o modelo .ts direto (sem tsx)', () => {
    const out = execFileSync('node', [CLI, 'reduce'], { cwd: join(__dirname, 'fixtures/projeto-sem-deps'), encoding: 'utf8' });
    expect(out).toContain('pedido / compra:');
    expect(out).toContain('tela igual com verdade diferente: nenhuma');
  });

  it('version e scaffold pelo comando empacotado', () => {
    expect(execFileSync('node', [CLI, 'version'], { encoding: 'utf8' }).trim()).toMatch(/^\d+\.\d+\.\d+$/);
  });
});

describe('exemplos da skill (só node)', () => {
  const run = (dir: string, args: string[]) => execFileSync('node', args, { cwd: join(SKILL, 'exemplos', dir), encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  it('pedido (TS): check, reduce e conformidade', () => {
    expect(run('pedido', [CLI, 'check'])).toContain('quebradas: 0');
    const out = run('pedido', ['conformidade.ts']);
    expect(out).toContain('IDs do modelo ausentes na máquina: nenhum');
    expect(out).toContain('código = modelo em 300 roteiros');
    expect(run('pedido', [CLI, 'reduce'])).toContain('pedido-entregas / tudo: 5 configurações');
  });
  it('carga (Python): o método acha os três achados', () => {
    expect(run('carga-python', [CLI, 'reduce'])).toContain('tela igual com verdade diferente: linhas');
    const out = run('carga-python', ['conformidade.ts']);
    expect(out).toContain('com perda): invariantes quebradas: I2');
    expect(out).toContain('(uma tentativa, lotes em qualquer ordem): nenhuma divergência nova; achado #1 em 0 roteiros');
    expect(out).toMatch(/com falha, nova tentativa e lote repetido\): nenhuma divergência nova; achado #1 em [1-9]\d* roteiros/);
    expect(out).toMatch(/exemplo do achado #1: divergência .* linhas modelo=10 código=20/);
    expect(out).not.toContain('✗');
  });
});
