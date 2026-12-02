/** Domínios para `maquinas reduce` neste projeto (contrato `ReduceDomain` de src/cli.ts). */
import { withExternalDeliveries } from '../../src/formal/build';
import { cargaModel } from './model';

// Entregas como eventos externos: assim a redução enxerga a falha entre um lote e outro
const semEntregaAutomatica = withExternalDeliveries(cargaModel);

export const domains = {
  carga: {
    model: semEntregaAutomatica,
    slices: { diaria: { events: ['job.inicia', 'job.falha', 'fonte.lote.1', 'fonte.lote.2'] } },
    options: { business: ['particao', 'lote_1', 'lote_2'], screen: ['estado' as const], truth: ['linhas' as const] }
  }
};
