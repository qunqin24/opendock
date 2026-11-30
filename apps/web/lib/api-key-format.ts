/** Key format for the external API. Pure, so tests can import it. */
import { createHash, randomBytes } from 'node:crypto';

const ALPHABET = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';
export const KEY_PATTERN = /^odk_[0-9A-Za-z]{40}$/;

/** `odk_` + 40 base62 characters (~238 bits). */
export function generateApiKey(): string {
  const bytes = randomBytes(40);
  let out = 'odk_';
  // 256 % 62 leaves a small bias; drop bytes >= 248 instead of skewing.
  for (let i = 0; out.length < 44; i++) {
    const b = i < bytes.length ? bytes[i] : randomBytes(1)[0];
    if (b < 248) out += ALPHABET[b % 62];
  }
  return out;
}

export const hashApiKey = (key: string) => createHash('sha256').update(key).digest('hex');

/** What the admin sees to tell keys apart: `odk_AbC1…`. */
export const keyPrefix = (key: string) => key.slice(0, 8);
