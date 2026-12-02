// Modelo da máquina 01 (pedido). Roda com `node` puro (Node 22 remove os tipos); importa só a API da skill.
import { A, is, region, transitions, type Model } from '../../scripts/lib/index.mjs';

// tela = o texto que a pessoa vê (não o nome do estado), como na coluna "O que a pessoa vê" da máquina
const TELA: Record<string, string> = {
  aberto: 'aguardando pagamento', pagando: 'processando pagamento', pago: 'pago',
  cancelado: 'cancelado', estornado: 'cancelado — valor devolvido'
};

const { list, t } = transitions();
t(['01#1'], 'pedido', 'aberto', 'pagando', 'pessoa.paga', undefined, A('gateway.confirma'));
t(['01#2'], 'pedido', ['aberto', 'pagando'], 'cancelado', 'pessoa.cancela');
t(['01#3'], 'pedido', 'pagando', 'pago', 'gateway.confirma');
t(['01#3'], 'cobranca', 'NAO', 'SIM', 'gateway.confirma', is('pedido', 'pagando'));
t(['01#4'], 'pedido', 'cancelado', 'estornado', 'gateway.confirma');

export const model: Model<{ status: string; cobrado: string }> = {
  regions: [region('pedido', '01', ['aberto', 'pagando', 'pago', 'cancelado', 'estornado'], 'aberto'), region('cobranca', '01', ['NAO', 'SIM'], 'NAO')],
  transitions: list,
  externalEvents: ['pessoa.paga', 'pessoa.cancela'],
  initial: () => ({ pedido: 'aberto', cobranca: 'NAO' }),
  observe: c => ({ status: TELA[c.pedido], cobrado: String(c.cobranca === 'SIM') }),
  invariants: [{ id: 'I1', description: 'cancelado não fica cobrado', checkAt: 'sempre', fidelity: 'exata', holds: c => !['cancelado', 'estornado'].includes(c.pedido) || c.cobranca === 'NAO' }]
};
