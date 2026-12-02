import { model } from './model.ts';

export const domains = {
  pedido: { model, slices: { compra: { events: ['pessoa.paga', 'pessoa.cancela'] } }, options: { business: ['pedido', 'cobranca'], screen: ['status'], truth: ['cobrado'] } }
};
