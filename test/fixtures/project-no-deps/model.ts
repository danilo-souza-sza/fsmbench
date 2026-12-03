// Project that uses only the skill: imports the bundled API and runs with plain `node` (Node 22 strips the types)
import { A, is, region, transitions, type Model } from '../../../skill/state-machines/scripts/lib/index.mjs';

const { list, t } = transitions();
t(['01#1'], 'order', 'open', 'paying', 'person.pays', undefined, A('gateway.confirms'));
t(['01#2'], 'order', ['open', 'paying'], 'cancelled', 'person.cancels');
t(['01#3'], 'order', 'paying', 'paid', 'gateway.confirms');
t(['01#3'], 'charge', 'NO', 'YES', 'gateway.confirms', is('order', 'paying'));
t(['01#4'], 'order', 'cancelled', 'refunded', 'gateway.confirms');

export const model: Model<{ status: string; charged: string }> = {
  regions: [region('order', '01', ['open', 'paying', 'paid', 'cancelled', 'refunded'], 'open'), region('charge', '01', ['NO', 'YES'], 'NO')],
  transitions: list,
  externalEvents: ['person.pays', 'person.cancels'],
  initial: () => ({ order: 'open', charge: 'NO' }),
  observe: c => ({ status: c.order, charged: String(c.charge === 'YES') }),
  invariants: []
};
