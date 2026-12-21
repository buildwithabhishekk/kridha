/**
 * Unit tests covering AES-256-GCM field encryption/masking and IST timezone conversion.
 */

import {
  decryptField,
  encryptField,
  maskAccountNumber,
  maskPanNumber,
} from "@/lib/crypto";
import { istDayOfWeek, istTimeToUTCDate } from "@/lib/time";
import { logger } from "@/lib/logger";

describe("AES-256-GCM field encryption (src/lib/crypto.ts)", () => {
  it("encrypts and round-trips plaintext back accurately", () => {
    const plain = "123456789012";
    const cipher = encryptField(plain);

    expect(cipher).not.toBeNull();
    expect(cipher).not.toBe(plain);
    expect(cipher!.startsWith("enc:v1:")).toBe(true);
    expect(decryptField(cipher)).toBe(plain);
  });

  it("produces distinct ciphertexts for identical plaintexts (random 96-bit IV)", () => {
    const a = encryptField("ABCDE1234F");
    const b = encryptField("ABCDE1234F");
    expect(a).not.toBe(b);
    expect(decryptField(a)).toBe("ABCDE1234F");
    expect(decryptField(b)).toBe("ABCDE1234F");
  });

  it("is idempotent on already-encrypted values and passes through legacy plaintext", () => {
    const encrypted = encryptField("SBIN0001234");
    expect(encryptField(encrypted)).toBe(encrypted);
    expect(decryptField("LEGACY_PLAIN")).toBe("LEGACY_PLAIN");
  });

  it("returns null on tampered ciphertext auth tag and logs a security alert", () => {
    const errSpy = jest.spyOn(logger, "error").mockImplementation(() => undefined as never);
    try {
      const encrypted = encryptField("999988887777")!;
      const tampered =
        encrypted.slice(0, -2) + (encrypted.endsWith("00") ? "ff" : "00");
      expect(decryptField(tampered)).toBeNull();
      expect(errSpy).toHaveBeenCalledTimes(1);
    } finally {
      errSpy.mockRestore();
    }
  });

  it("masks encrypted bank account and PAN numbers cleanly", () => {
    const encAcc = encryptField("123456789012");
    const encPan = encryptField("ABCDE1234F");
    expect(maskAccountNumber(encAcc)).toBe("****9012");
    expect(maskPanNumber(encPan)).toBe("AB******4F");
  });
});

describe("IST timezone conversion (src/lib/time.ts)", () => {
  it("preserves hours and minutes when converting IST HH:MM to UTC", () => {
    // 2026-05-25 20:00 IST === 2026-05-25 14:30:00.000Z
    const baseDate = new Date("2026-05-25T00:00:00.000Z");
    const result = istTimeToUTCDate("20:00", baseDate);
    expect(result.toISOString()).toBe("2026-05-25T14:30:00.000Z");
  });

  it("handles early morning IST times that land on the previous UTC day", () => {
    // 2026-05-25 04:00 IST === 2026-05-24 22:30:00.000Z
    const baseDate = new Date("2026-05-25T06:00:00.000Z");
    const result = istTimeToUTCDate("04:00", baseDate);
    expect(result.toISOString()).toBe("2026-05-24T22:30:00.000Z");
  });

  it("rejects invalid HH:MM strings", () => {
    expect(() => istTimeToUTCDate("25:99")).toThrow();
  });

  it("maps IST weekdays as Mon=1 .. Sun=7", () => {
    // 2026-05-25 is Monday in IST
    expect(istDayOfWeek(new Date("2026-05-25T06:00:00.000Z"))).toBe(1);
    // 2026-05-24 is Sunday in IST
    expect(istDayOfWeek(new Date("2026-05-24T06:00:00.000Z"))).toBe(7);
  });
});
