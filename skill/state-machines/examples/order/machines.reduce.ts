import { withExternalDeliveries } from '../../scripts/lib/index.mjs';
import { model } from './model.ts';

const options = { business: ['order', 'charge'], screen: ['status'], truth: ['charged'] };
export const domains = {
  order: { model, slices: { purchase: { events: ['person.pays', 'person.cancels'] } }, options },
  // deliveries as external events: the reduction now sees "paying" and "cancelled with a confirmation in flight"
  'order-deliveries': { model: withExternalDeliveries(model), slices: { all: { events: ['person.pays', 'person.cancels', 'gateway.confirms'] } }, options }
};
