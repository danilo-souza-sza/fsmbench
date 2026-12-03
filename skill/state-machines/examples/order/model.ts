// Model of machine 01 (order). Runs with plain `node` (Node 22 strips the types); imports only the skill's API.
import { A, is, region, transitions, type Model } from '../../scripts/lib/index.mjs';

// screen = the text the person sees (not the state name), as in the machine's "What the person sees" column
const SCREEN: Record<string, string> = {
  open: 'awaiting payment', paying: 'processing payment', paid: 'paid',
  cancelled: 'cancelled', refunded: 'cancelled — amount refunded'
};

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
  observe: c => ({ status: SCREEN[c.order], charged: String(c.charge === 'YES') }),
  invariants: [{ id: 'I1', description: 'cancelled or refunded is never charged', checkAt: 'always', fidelity: 'exact', holds: c => !['cancelled', 'refunded'].includes(c.order) || c.charge === 'NO' }]
};
