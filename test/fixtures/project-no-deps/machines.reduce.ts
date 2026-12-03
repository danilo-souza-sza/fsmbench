import { model } from './model.ts';

export const domains = {
  order: { model, slices: { purchase: { events: ['person.pays', 'person.cancels'] } }, options: { business: ['order', 'charge'], screen: ['status'], truth: ['charged'] } }
};
