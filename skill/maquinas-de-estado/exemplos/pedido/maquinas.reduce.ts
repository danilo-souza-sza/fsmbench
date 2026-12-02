import { withExternalDeliveries } from '../../scripts/lib/index.mjs';
import { model } from './model.ts';

const options = { business: ['pedido', 'cobranca'], screen: ['status'], truth: ['cobrado'] };
export const domains = {
  pedido: { model, slices: { compra: { events: ['pessoa.paga', 'pessoa.cancela'] } }, options },
  // entregas como eventos externos: a redução passa a ver "pagando" e "cancelado com confirmação a caminho"
  'pedido-entregas': { model: withExternalDeliveries(model), slices: { tudo: { events: ['pessoa.paga', 'pessoa.cancela', 'gateway.confirma'] } }, options }
};
