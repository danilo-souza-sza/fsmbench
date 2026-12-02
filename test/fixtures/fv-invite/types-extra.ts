/**
 * Extensões de ../types.ts para o domínio convites + membros e papéis + entrega da árvore (máquinas 09, 10, 11, 12 e 16).
 * `types.ts` não muda: `Region.machine` só aceita 01/04/05/06, então as regiões deste domínio passam pelo `region()`
 * abaixo (mesma semântica, outra máquina de origem).
 */
import type { MachineId, Region } from '../../../src/formal/types';

export type InviteMachineId = '09' | '10' | '11' | '12' | '16';

export function region(name: string, machine: InviteMachineId, states: string[], initial: string, parent?: string): Region {
  return { name, machine: machine as unknown as MachineId, states, initial, ...(parent ? { parent } : {}) };
}

type Papel = 'nenhum' | 'leitor' | 'editor' | 'dono';
type Conta = 'ativa' | 'em_exclusao' | 'excluida';

/** O que cada pessoa vê e pode (tela/servidor) e o que de fato existe (verdade). Só valores finitos. */
export interface InviteObservation {
  /** Papel gravado de Dona, Maria e Outra (a conta que usa o mesmo navegador que Maria). */
  papelD: Papel;
  papelM: Papel;
  papelO: Papel;
  /** A API deixa abrir a árvore (`GET /api/billing/tree` 200). */
  veD: boolean;
  veM: boolean;
  veO: boolean;
  /** A API deixa editar (`requireTreeRole('editor')` + `requireEditableTree`). */
  editaD: boolean;
  editaM: boolean;
  editaO: boolean;
  /** O que `/convite?codigo=` mostra (`GET /invitations/info`). */
  conviteNaTela: 'valido' | 'expirado' | 'nao_encontrado';
  /** Última resposta HTTP de uma ação (código abstrato). */
  resposta: string;
  /** Conta logada no navegador compartilhado e `pending_invite_code` na aba. */
  sessao: 'ninguem' | 'm' | 'o';
  codigoNaAba: boolean;
  // --- verdade (não aparece na tela de quem age)
  arvore: boolean;
  contaD: Conta;
  contaM: Conta;
  exclusaoTravada: boolean;
}
