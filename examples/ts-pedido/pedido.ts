/** Pedido com pagamento confirmado de forma assíncrona pelo gateway (exemplo do kit: código TypeScript sob teste). */
export type StatusPedido = 'aberto' | 'pagando' | 'pago' | 'cancelado' | 'estornado';

/** Texto que a pessoa vê na tela do pedido. */
export const TELA: Record<StatusPedido, string> = {
  aberto: 'aguardando pagamento', pagando: 'processando pagamento', pago: 'pago',
  cancelado: 'cancelado', estornado: 'cancelado — valor devolvido'
};

export class Pedido {
  status: StatusPedido = 'aberto';
  cobrado = false;

  /** Pede a cobrança; a confirmação chega depois (webhook do gateway). */
  pagar(): void {
    if (this.status === 'aberto') this.status = 'pagando';
  }

  cancelar(): void {
    if (this.status === 'aberto' || this.status === 'pagando') this.status = 'cancelado';
  }

  /** Webhook: confirmação da cobrança. Se o pedido já foi cancelado, a cobrança é devolvida. */
  confirmacao(): void {
    if (this.status === 'pagando') {
      this.status = 'pago';
      this.cobrado = true;
    } else if (this.status === 'cancelado') {
      this.status = 'estornado';
      this.cobrado = false;
    }
  }
}
