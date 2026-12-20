/**
 * AES-256-GCM authenticated field-level encryption for sensitive KYC/bank columns
 * stored in Supabase PostgreSQL (`accountNumber`, `panNumber`, `gstNumber`, `ifscCode`).
 *
 * Wire format: `enc:v1:<ivHex>:<authTagHex>:<cipherHex>`
 * - Uses a 96-bit random IV per write so identical plaintexts produce distinct ciphertexts.
 * - Backward compatible: `decryptField()` passes through legacy unencrypted strings cleanly.
 * - Key source: `FIELD_ENCRYPTION_KEY` (64 hex chars / 32 bytes). If unset, deterministically
 *   derives a 32-byte key from `JWT_SECRET` (with a one-time production warning) so existing
 *   deployments keep working until a dedicated key is configured in Vercel env vars.
 */

import crypto from "crypto";
import { logger } from "@/lib/logger";

const ENC_PREFIX = "enc:v1:";
const IV_LENGTH = 12; // 96-bit recommended nonce length for AES-GCM
let warnedFallbackKey = false;

/**
 * Resolves the 32-byte AES-256 encryption key from environment configuration.
 * - Prefers dedicated `FIELD_ENCRYPTION_KEY` (64 hex characters = 32 bytes).
 * - Falls back to domain-separated SHA-256 over `JWT_SECRET` (or a dev-only constant in tests)
 *   so key isolation is easy to adopt without breaking boot.
 */
function getEncryptionKey(): Buffer {
  const dedicated = process.env.FIELD_ENCRYPTION_KEY?.trim();
  if (dedicated) {
    if (/^[0-9a-fA-F]{64}$/.test(dedicated)) {
      return Buffer.from(dedicated, "hex");
    }
    return crypto.createHash("sha256").update(dedicated, "utf8").digest();
  }

  if (process.env.NODE_ENV === "production" && !warnedFallbackKey) {
    warnedFallbackKey = true;
    logger.warn(
      { event: "security.field_encryption_fallback" },
      "FIELD_ENCRYPTION_KEY is not set; deriving field key from JWT_SECRET",
    );
  }

  const fallbackSeed =
    process.env.JWT_SECRET ?? "kridha-dev-only-field-encryption-seed";
  return crypto
    .createHash("sha256")
    .update(`kridha-field-enc-v1:${fallbackSeed}`, "utf8")
    .digest();
}

/**
 * Encrypts a sensitive string using AES-256-GCM.
 * - Idempotent: already-encrypted values (`enc:v1:...`) are returned unchanged.
 * - Returns `null` for nullish or empty inputs so optional columns remain cleanly nullable.
 */
export function encryptField(
  plaintext: string | null | undefined,
): string | null {
  if (plaintext === null || plaintext === undefined) return null;
  const trimmed = plaintext.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith(ENC_PREFIX)) return trimmed;

  const key = getEncryptionKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(trimmed, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return `${ENC_PREFIX}${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

/**
 * Decrypts an `enc:v1:...` AES-256-GCM payload back to plaintext.
 * - Legacy plaintext rows (without `enc:v1:` prefix) are returned unchanged for smooth migration.
 * - Returns `null` if authentication tag verification fails (tampered ciphertext or wrong key).
 */
export function decryptField(
  stored: string | null | undefined,
): string | null {
  if (stored === null || stored === undefined) return null;
  if (!stored.startsWith(ENC_PREFIX)) return stored;

  const parts = stored.slice(ENC_PREFIX.length).split(":");
  if (parts.length !== 3) return null;

  const [ivHex, tagHex, cipherHex] = parts;
  try {
    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(ivHex, "hex"),
    );
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(cipherHex, "hex")),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch (err) {
    logger.error(
      { err, event: "security.field_decrypt_failed" },
      "Failed to decrypt sensitive field — check FIELD_ENCRYPTION_KEY",
    );
    return null;
  }
}

/**
 * Decrypts (if encrypted) and masks a bank account number to last 4 digits (`****1234`).
 */
export function maskAccountNumber(
  value: string | null | undefined,
): string | null {
  const plain = decryptField(value);
  if (!plain) return null;
  if (plain.length <= 4) return "****";
  return `****${plain.slice(-4)}`;
}

/**
 * Decrypts (if encrypted) and masks an Indian PAN (`ABCDE1234F` -> `AB******4F`).
 */
export function maskPanNumber(
  value: string | null | undefined,
): string | null {
  const plain = decryptField(value);
  if (!plain) return null;
  if (plain.length < 4) return "****";
  return `${plain.slice(0, 2)}******${plain.slice(-2)}`;
}
