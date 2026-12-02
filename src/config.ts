/** Configuração do projeto que usa o kit (`maquinas.config.json` na raiz). Todos os caminhos são relativos à raiz. */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface KitConfig {
  /** Pasta da documentação verificada (citações `arquivo#símbolo` são conferidas em todo .md daqui). */
  docs: string;
  /** Máquinas de estado: um arquivo por elemento, `NN-nome.md`. */
  machines: string;
  /** Fluxos (jornadas): apontam para transições `NN#id`. */
  flows: string;
  /** Quais arquivos da pasta de fluxos são fluxos (regex do nome). */
  flowFilePattern: string;
  /** Documentos ignorados pela conferência de citações (ex.: gerados). */
  skipDocs: string[];
  /** Módulo TS que exporta `domains` para `maquinas reduce` (ver README). */
  reduceModule?: string;
}

export const DEFAULTS: KitConfig = {
  docs: 'docs',
  machines: 'docs/estados',
  flows: 'docs/fluxos',
  flowFilePattern: '^\\d\\d-.*\\.md$',
  skipDocs: []
};

export function loadConfig(root = '.'): KitConfig {
  const p = join(root, 'maquinas.config.json');
  if (!existsSync(p)) return { ...DEFAULTS };
  return { ...DEFAULTS, ...JSON.parse(readFileSync(p, 'utf8')) };
}
