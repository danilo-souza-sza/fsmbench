import { withExternalDeliveries } from '../../scripts/lib/index.mjs';
import { cargaModel } from './model.ts';

// Entregas como eventos externos: assim a redução enxerga a falha entre um lote e outro
const semEntregaAutomatica = withExternalDeliveries(cargaModel);

export const domains = {
  carga: { model: semEntregaAutomatica, slices: { diaria: { events: ['job.inicia', 'job.falha', 'fonte.lote.1', 'fonte.lote.2'] } },
    options: { business: ['particao', 'lote_1', 'lote_2'], screen: ['estado'], truth: ['linhas'] } }
};
