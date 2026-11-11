import { describe, it, expect } from 'vitest';
import { passwordPolicyProblem, passwordSchema } from '../password.js';

describe('password policy', () => {
  it('rejects defaults and published placeholders', () => {
    for (const pw of ['admin123', 'Admin123', 'replace-with-strong-password', 'Replace-With-Strong-Password1', 'Password123']) {
      expect(passwordPolicyProblem(pw), pw).not.toBeNull();
      expect(passwordSchema.safeParse(pw).success, pw).toBe(false);
    }
  });

  it('rejects passwords missing a character class or too short', () => {
    expect(passwordPolicyProblem('alllowercase1')).not.toBeNull();
    expect(passwordPolicyProblem('NoDigitsHere')).not.toBeNull();
    expect(passwordPolicyProblem('Sh0rt')).not.toBeNull();
  });

  it('accepts a compliant password', () => {
    expect(passwordPolicyProblem('Corr3ct-Horse-Battery')).toBeNull();
    expect(passwordSchema.safeParse('Corr3ct-Horse-Battery').success).toBe(true);
  });
});
