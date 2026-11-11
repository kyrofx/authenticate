import { z } from 'zod';

// The single password policy for every path that sets a password:
// registration, reset, change, admin-created users, and the bootstrap admin.

export const PASSWORD_MIN_LENGTH = 8;
export const PASSWORD_MAX_LENGTH = 128;
export const PASSWORD_POLICY_MESSAGE =
  'Password must be 8-128 characters and contain at least one uppercase letter, one lowercase letter, and one digit';

// Values that are published in this repository (defaults, example files,
// documentation) or are otherwise trivially guessable. Compared
// case-insensitively. A bootstrap credential must never be one of these.
const KNOWN_WEAK_PASSWORDS = new Set([
  'admin123',
  'admin1234',
  'administrator',
  'password',
  'password1',
  'password123',
  'changeme',
  'changeme123',
  'letmein',
  'qwerty123',
  'replace-with-strong-password',
]);

export function isKnownWeakPassword(password: string): boolean {
  const normalized = password.trim().toLowerCase();
  return (
    KNOWN_WEAK_PASSWORDS.has(normalized) ||
    // Any untouched `replace-with-...` template placeholder.
    normalized.startsWith('replace-with')
  );
}

// Returns a human-readable reason the password is unacceptable, or null.
export function passwordPolicyProblem(password: string): string | null {
  if (password.length < PASSWORD_MIN_LENGTH || password.length > PASSWORD_MAX_LENGTH) {
    return PASSWORD_POLICY_MESSAGE;
  }
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
    return PASSWORD_POLICY_MESSAGE;
  }
  if (isKnownWeakPassword(password)) {
    return 'Password is a known default or placeholder value';
  }
  return null;
}

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH)
  .max(PASSWORD_MAX_LENGTH)
  .superRefine((pw, ctx) => {
    const problem = passwordPolicyProblem(pw);
    if (problem) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: problem });
    }
  });
