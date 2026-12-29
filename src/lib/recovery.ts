/**
 * Recovery codes are 120-bit random keys shown once at account creation.
 * Format: XXXX-XXXX-XXXX-XXXX-XXXX-XXXX using Crockford base32
 * (0-9 and A-Z without I, L, O, U), 24 symbols = 120 bits.
 */

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

export const RECOVERY_CODE_LENGTH = 24;
export const RECOVERY_GROUPS = 6;
export const RECOVERY_GROUP_SIZE = 4;

/** Normalise user input: uppercase and strip separators/spaces. */
export function normalizeRecoveryCode(input: string): string {
  return input.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function isValidRecoveryFormat(normalized: string): boolean {
  if (normalized.length !== RECOVERY_CODE_LENGTH) return false;
  for (const char of normalized) {
    if (!ALPHABET.includes(char)) return false;
  }
  return true;
}

export function formatRecoveryCode(normalized: string): string {
  const groups: string[] = [];
  for (let i = 0; i < normalized.length; i += RECOVERY_GROUP_SIZE) {
    groups.push(normalized.slice(i, i + RECOVERY_GROUP_SIZE));
  }
  return groups.join('-');
}

function encodeBase32(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += ALPHABET[(value << (5 - bits)) & 31];
  }
  return out;
}

/** Generate 15 random bytes -> 24 base32 characters -> 6 groups of 4. */
export function generateRecoveryCode(randomBytes: Uint8Array = crypto.getRandomValues(new Uint8Array(15))): string {
  if (randomBytes.length !== 15) throw new Error('Recovery codes need exactly 15 random bytes.');
  return formatRecoveryCode(encodeBase32(randomBytes).slice(0, RECOVERY_CODE_LENGTH));
}

/** Canonical lookup form for hashing and comparison. */
export function canonicalRecoveryCode(input: string): string | null {
  const normalized = normalizeRecoveryCode(input);
  return isValidRecoveryFormat(normalized) ? normalized : null;
}
