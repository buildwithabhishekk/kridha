import {
  validateTransition,
  isTerminal,
  isCancellable,
} from "@/lib/state-machine";
import { AppError } from "@/lib/errors";
import { OrderStatus } from "@prisma/client";

function expectInvalidTransition(from: OrderStatus, to: OrderStatus) {
  let caught: unknown;
  try {
    validateTransition(from, to);
  } catch (err) {
    caught = err;
  }
  expect(caught).toBeInstanceOf(AppError);
  expect((caught as AppError).code).toBe("INVALID_TRANSITION");
  expect((caught as AppError).statusCode).toBe(409);
}

describe("validateTransition", () => {
  it("allows PENDING → CONFIRMED", () =>
    expect(() => validateTransition("PENDING", "CONFIRMED")).not.toThrow());
  it("allows PENDING → CANCELLED", () =>
    expect(() => validateTransition("PENDING", "CANCELLED")).not.toThrow());
  it("allows CONFIRMED → AWAITING_PAYMENT", () =>
    expect(() =>
      validateTransition("CONFIRMED", "AWAITING_PAYMENT"),
    ).not.toThrow());
  it("allows AWAITING_PAYMENT → CONFIRMED (expired payment link recovery)", () =>
    expect(() =>
      validateTransition("AWAITING_PAYMENT", "CONFIRMED"),
    ).not.toThrow());
  it("allows CONFIRMED → CANCELLED", () =>
    expect(() => validateTransition("CONFIRMED", "CANCELLED")).not.toThrow());
  it("allows AWAITING_PAYMENT → READY_FOR_OTP", () =>
    expect(() =>
      validateTransition("AWAITING_PAYMENT", "READY_FOR_OTP_VERIFICATION"),
    ).not.toThrow());
  it("allows READY_FOR_OTP → COMPLETED", () =>
    expect(() =>
      validateTransition("READY_FOR_OTP_VERIFICATION", "COMPLETED"),
    ).not.toThrow());
  it("allows READY_FOR_OTP → DISPUTED", () =>
    expect(() =>
      validateTransition("READY_FOR_OTP_VERIFICATION", "DISPUTED"),
    ).not.toThrow());

  it("throws INVALID_TRANSITION on COMPLETED → any", () =>
    expectInvalidTransition("COMPLETED", "PENDING"));
  it("throws INVALID_TRANSITION on CANCELLED → any", () =>
    expectInvalidTransition("CANCELLED", "CONFIRMED"));
  it("throws INVALID_TRANSITION on DISPUTED → any", () =>
    expectInvalidTransition("DISPUTED", "COMPLETED"));
  it("throws INVALID_TRANSITION on PENDING → COMPLETED (skip)", () =>
    expectInvalidTransition("PENDING", "COMPLETED"));
  it("throws INVALID_TRANSITION on AWAITING_PAYMENT → COMPLETED (skip OTP)", () =>
    expectInvalidTransition("AWAITING_PAYMENT", "COMPLETED"));

  it("error contains currentStatus in meta", () => {
    try {
      validateTransition("COMPLETED", "PENDING");
      fail("should have thrown");
    } catch (e) {
      const err = e as { meta: { currentStatus: OrderStatus } };
      expect(err.meta.currentStatus).toBe("COMPLETED");
    }
  });
});

describe("isTerminal", () => {
  it("COMPLETED is terminal", () => expect(isTerminal("COMPLETED")).toBe(true));
  it("CANCELLED is terminal", () => expect(isTerminal("CANCELLED")).toBe(true));
  it("DISPUTED is terminal", () => expect(isTerminal("DISPUTED")).toBe(true));
  it("PENDING is not terminal", () =>
    expect(isTerminal("PENDING")).toBe(false));
  it("CONFIRMED is not terminal", () =>
    expect(isTerminal("CONFIRMED")).toBe(false));
});

describe("isCancellable", () => {
  it("PENDING is cancellable", () =>
    expect(isCancellable("PENDING")).toBe(true));
  it("CONFIRMED is cancellable", () =>
    expect(isCancellable("CONFIRMED")).toBe(true));
  it("AWAITING_PAYMENT is not", () =>
    expect(isCancellable("AWAITING_PAYMENT")).toBe(false));
  it("READY_FOR_OTP_VERIFICATION is not", () =>
    expect(isCancellable("READY_FOR_OTP_VERIFICATION")).toBe(false));
  it("COMPLETED is not", () => expect(isCancellable("COMPLETED")).toBe(false));
});
