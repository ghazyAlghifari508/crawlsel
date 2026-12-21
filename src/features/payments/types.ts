import { z } from "zod";
import { PAID_PLAN_IDS } from "~/features/billing/catalog";

export const checkoutRequestSchema = z.object({
  targetPlan: z.enum(PAID_PLAN_IDS),
  idempotencyKey: z.string().trim().min(16).max(100).optional(),
});

export type CheckoutRequestInput = z.infer<typeof checkoutRequestSchema>;

export const midtransCreateTransactionResponseSchema = z.object({
  token: z.string().min(1),
  redirect_url: z.string().url(),
});

export type MidtransCreateTransactionResponse = z.infer<
  typeof midtransCreateTransactionResponseSchema
>;

export const midtransWebhookPayloadSchema = z.object({
  order_id: z.string().trim().min(1).max(120),
  status_code: z.string().trim().min(1).max(16),
  gross_amount: z.string().trim().min(1).max(64),
  signature_key: z.string().trim().min(1).max(256),
  transaction_status: z.string().trim().min(1).max(64),
  transaction_id: z.string().trim().min(1).max(128).optional(),
  payment_type: z.string().trim().min(1).max(64).optional(),
  fraud_status: z.string().trim().min(1).max(64).optional(),
  currency: z.string().trim().min(1).max(16).optional(),
  settlement_time: z.string().trim().min(1).max(64).optional(),
  expiry_time: z.string().trim().min(1).max(64).optional(),
});

export type MidtransWebhookPayload = z.infer<typeof midtransWebhookPayloadSchema>;

export const midtransStatusResponseSchema = z.object({
  order_id: z.string().trim().min(1).max(120),
  status_code: z.string().trim().min(1).max(16),
  gross_amount: z.string().trim().min(1).max(64),
  transaction_status: z.string().trim().min(1).max(64),
  transaction_id: z.string().trim().min(1).max(128).optional(),
  payment_type: z.string().trim().min(1).max(64).optional(),
  fraud_status: z.string().trim().min(1).max(64).optional(),
  currency: z.string().trim().min(1).max(16).optional(),
  settlement_time: z.string().trim().min(1).max(64).optional(),
  expiry_time: z.string().trim().min(1).max(64).optional(),
});

export type MidtransStatusResponse = z.infer<typeof midtransStatusResponseSchema>;

export class PaymentError extends Error {
  readonly code: string;
  readonly status: number;

  constructor(code: string, status: number, message: string) {
    super(message);
    this.name = "PaymentError";
    this.code = code;
    this.status = status;
  }
}
