/**
 * POST /api/webhooks/razorpay
 *
 * Four strict webhook invariants:
 * 1. Read exact raw text before JSON parsing; verify HMAC-SHA256 in constant time (length-safe).
 * 2. Acquire idempotency lock via `WebhookLog` `@unique` constraint catching Prisma P2002
 *    (eliminates race conditions under concurrent duplicate deliveries).
 * 3. Support all 8 Razorpay event types via namespaced idempotency keys (`extractWebhookIdempotencyKey`).
 * 4. Always return HTTP 200 to verified/ignored payloads so Razorpay never enters infinite retry storms.
 */

import { NextRequest, NextResponse } from "next/server";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db";
import { logger } from "@/lib/logger";
import { metrics } from "@/lib/metrics";
import { withLogger } from "@/lib/withLogger";
import {
  extractWebhookIdempotencyKey,
  verifyWebhookSignature,
} from "@/lib/razorpay";
import {
  paymentService,
  type RazorpayWebhookPayload,
} from "@/services/payment.service";

export const POST = withLogger(async (req: NextRequest) => {
  try {
    const rawBody = await req.text();
    const signature = req.headers.get("x-razorpay-signature");

    // Step 1: Length-safe constant-time HMAC-SHA256 verification
    if (!verifyWebhookSignature(rawBody, signature)) {
      metrics.paymentEvent("webhook_signature_invalid");
      metrics.paymentError("webhook", "invalid_signature");
      logger.warn(
        { event: "webhook.signature_invalid" },
        "Rejected Razorpay webhook with invalid or missing signature",
      );
      return NextResponse.json({ received: true }, { status: 200 });
    }

    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(rawBody) as Record<string, unknown>;
    } catch {
      logger.warn({ event: "webhook.malformed_json" }, "Invalid webhook JSON");
      return NextResponse.json({ received: true }, { status: 200 });
    }

    const event = typeof parsed.event === "string" ? parsed.event : "";
    const extracted = extractWebhookIdempotencyKey(event, parsed);

    if (!extracted) {
      logger.info(
        { event: "webhook.unstructured", razorpayEvent: event },
        "Ignored webhook without extractable entity ID",
      );
      return NextResponse.json({ received: true }, { status: 200 });
    }

    logger.info(
      {
        event: "webhook.received",
        razorpayEvent: event,
        idempotencyKey: extracted.key,
      },
      "Verified Razorpay webhook received",
    );

    // Step 2: Atomic idempotency claim via DB @unique constraint (catches P2002 on concurrent duplicates)
    try {
      await prisma.webhookLog.create({
        data: {
          razorpayPaymentId: extracted.key,
          eventType: event,
        },
      });
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === "P2002"
      ) {
        metrics.paymentEvent("webhook_duplicate");
        logger.info(
          {
            event: "webhook.duplicate",
            razorpayEvent: event,
            idempotencyKey: extracted.key,
          },
          "Duplicate webhook ignored via DB unique constraint",
        );
        return NextResponse.json({ received: true }, { status: 200 });
      }
      metrics.dbError("query", "connection");
      throw err;
    }

    // Step 3: Dispatch to typed handler
    const webhookPayload = parsed as unknown as RazorpayWebhookPayload;
    try {
      switch (event) {
        case "payment.captured":
          await paymentService.handlePaymentCaptured(
            webhookPayload,
            extracted.paymentId,
          );
          break;

        case "payment.failed":
          await paymentService.handlePaymentFailed(webhookPayload);
          break;

        case "payment_link.paid":
          await paymentService.handlePaymentLinkPaid(
            webhookPayload,
            extracted.paymentId,
          );
          break;

        case "payment_link.expired":
          await paymentService.handlePaymentLinkExpired(webhookPayload);
          break;

        case "refund.processed":
          await paymentService.handleRefundProcessed(webhookPayload);
          break;

        case "refund.failed":
          await paymentService.handleRefundFailed(webhookPayload);
          break;

        case "payment.dispute.created":
          await paymentService.handleDisputeCreated(webhookPayload);
          break;

        case "payment.dispute.won":
        case "payment.dispute.lost":
          await paymentService.handleDisputeResolved(webhookPayload, event);
          break;

        default:
          logger.info(
            { event: "webhook.unhandled", razorpayEvent: event },
            "Unhandled Razorpay event recorded",
          );
      }
    } catch (err) {
      metrics.paymentError("webhook", "handler_failed");
      logger.error(
        { err, event, idempotencyKey: extracted.key },
        "Webhook handler failed — logged and acknowledged with 200",
      );
    }

    return NextResponse.json({ received: true }, { status: 200 });
  } catch (err) {
    logger.error({ err }, "Unexpected top-level error in Razorpay webhook");
    return NextResponse.json({ received: true }, { status: 200 });
  }
}, "webhook.razorpay");
