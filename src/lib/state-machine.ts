/**
 * Finite state machine governing `SubOrder.status` transitions.
 *
 * Allowed lifecycle:
 * - `PENDING -> CONFIRMED` (verified advance capture or checkout verify)
 * - `PENDING | CONFIRMED -> CANCELLED` (buyer/seller cancel or expiry cron)
 * - `CONFIRMED -> AWAITING_PAYMENT` (seller requests remaining payment link)
 * - `AWAITING_PAYMENT -> CONFIRMED` (payment link expired — allows seller regeneration)
 * - `AWAITING_PAYMENT -> READY_FOR_OTP_VERIFICATION` (`payment_link.paid` webhook)
 * - `READY_FOR_OTP_VERIFICATION -> COMPLETED | DISPUTED` (OTP verified or 3 wrong attempts)
 * - `COMPLETED | CANCELLED | DISPUTED` are strictly terminal (INV-02).
 */

import { OrderStatus } from "@prisma/client";
import { AppError } from "./errors";

const TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  PENDING: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["AWAITING_PAYMENT", "CANCELLED"],
  AWAITING_PAYMENT: ["READY_FOR_OTP_VERIFICATION", "CONFIRMED"],
  READY_FOR_OTP_VERIFICATION: ["COMPLETED", "DISPUTED"],
  COMPLETED: [],
  CANCELLED: [],
  DISPUTED: [],
};

/**
 * Validates that moving a SubOrder from `from` to `to` is permitted by the state machine.
 * Throws `409 INVALID_TRANSITION` with diagnostic metadata otherwise.
 */
export function validateTransition(from: OrderStatus, to: OrderStatus): void {
  if (!TRANSITIONS[from].includes(to)) {
    throw new AppError(
      "INVALID_TRANSITION",
      "This status transition is not allowed.",
      409,
      {
        currentStatus: from,
        attemptedStatus: to,
        allowedTransition: TRANSITIONS[from],
      },
    );
  }
}

/** Returns true when `s` has no outgoing state transitions (terminal state). */
export const isTerminal = (s: OrderStatus): boolean =>
  TRANSITIONS[s].length === 0;

/** Returns true when a SubOrder in status `s` may still be cancelled. */
export const isCancellable = (s: OrderStatus): boolean =>
  ["PENDING", "CONFIRMED"].includes(s);
