/** Order whose payment is confirmed asynchronously by the gateway (kit example: TypeScript code under test). */
export type OrderStatus = 'open' | 'paying' | 'paid' | 'cancelled' | 'refunded';

/** Text the person sees on the order screen. */
export const SCREEN: Record<OrderStatus, string> = {
  open: 'awaiting payment', paying: 'processing payment', paid: 'paid',
  cancelled: 'cancelled', refunded: 'cancelled — amount refunded'
};

export class Order {
  status: OrderStatus = 'open';
  charged = false;

  /** Requests the charge; the confirmation arrives later (gateway webhook). */
  pay(): void {
    if (this.status === 'open') this.status = 'paying';
  }

  cancel(): void {
    if (this.status === 'open' || this.status === 'paying') this.status = 'cancelled';
  }

  /** Webhook: charge confirmed. If the order was already cancelled, the charge is refunded. */
  confirmation(): void {
    if (this.status === 'paying') {
      this.status = 'paid';
      this.charged = true;
    } else if (this.status === 'cancelled') {
      this.status = 'refunded';
      this.charged = false;
    }
  }
}
