/**
 * Extensões de ../types.ts para o domínio de lixeira + envio + cota (máquinas 17, 18, 22, 23 e 24).
 * `types.ts` é o contrato do piloto do dinheiro e não muda: `Region.machine` só aceita 01/04/05/06, então as
 * regiões deste domínio passam pelo `region()` abaixo (mesma semântica, outra máquina de origem).
 */
import type { MachineId, Region } from '../../../src/formal/types';

export type StorageMachineId = '17' | '18' | '22' | '23' | '24';

export function region(name: string, machine: StorageMachineId, states: string[], initial: string, parent?: string): Region {
  return { name, machine: machine as unknown as MachineId, states, initial, ...(parent ? { parent } : {}) };
}

/** O que o cliente vê (tela) e o que de fato existe (verdade), só valores finitos. */
export interface StorageObservation {
  /** Mídia X (foto, certidão ou vídeo) e Y (áudio) no acervo deste aparelho. */
  x: 'ausente' | 'visivel' | 'quebrado';
  y: 'ausente' | 'visivel' | 'quebrado';
  /** Pessoa P; o avatar dela é a foto X (URL). */
  pessoa: 'ausente' | 'sem_foto' | 'com_foto' | 'foto_quebrada';
  /** Cards na lixeira deste aparelho (`localStorage`). */
  lixeiraX: boolean;
  lixeiraY: boolean;
  lixeiraP: boolean;
  /** Arquivos contados em `storageUsedBytes` (0, 1 ou 2). */
  espacoUsado: number;
  /** Modal de envio. */
  envioX: 'nenhum' | 'recusado' | 'enviando' | 'pronto' | 'falhou';
  envioY: 'nenhum' | 'recusado' | 'enviando' | 'pronto' | 'falhou';
  // --- verdade (não aparece na tela)
  arquivoX: 'nenhum' | 'guardado' | 'apagado';
  arquivoY: 'nenhum' | 'guardado' | 'apagado';
  salvoX: boolean;
  salvoY: boolean;
  salvoP: boolean;
  remotoX: boolean;
  remotoY: boolean;
  remotoP: boolean;
}
