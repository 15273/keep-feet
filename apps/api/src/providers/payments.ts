import { env } from "../config.js";
import { adminPool } from "../db/pool.js";

export type PaymentProvider = {
  charge(opts: {
    orderId: string;
    amountIls: number;
    clientId: string;
    description?: string;
  }): Promise<{ ok: boolean; providerRef?: string; status: string }>;
};

/** Records intent only; no real charge (MVP / feature off). */
export class NoopPaymentProvider implements PaymentProvider {
  async charge(opts: {
    orderId: string;
    amountIls: number;
    clientId: string;
    description?: string;
  }) {
    try {
      await adminPool.query(
        `INSERT INTO payments (order_id, amount_ils, status, processor, processor_id, invoice_ref)
         VALUES ($1,$2,'recorded','noop',$3,$4)`,
        [
          opts.orderId,
          opts.amountIls,
          `noop-${opts.orderId}`,
          opts.description ?? `client:${opts.clientId}`,
        ],
      );
    } catch {
      /* best-effort record */
    }
    return { ok: true, providerRef: `noop-${opts.orderId}`, status: "recorded" };
  }
}

export function getPaymentProvider(): PaymentProvider {
  if (!env.features.payments) return new NoopPaymentProvider();
  // Real processor when FEATURE_PAYMENTS + credentials — see docs/integrations-owner.md
  return new NoopPaymentProvider();
}
