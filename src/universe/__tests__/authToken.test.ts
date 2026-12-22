import { describe, expect, it } from 'vitest';
import { issueVisitorToken, verifyVisitorToken } from '../../middleware/auth.ts';

describe('Visitor HMAC session tokens', () => {
  it('issues and verifies a signed anonymous visitor token', () => {
    const id = '11111111-2222-3333-4444-555555555555';
    const token = issueVisitorToken(id);
    expect(token.startsWith(`vis.${id}.`)).toBe(true);
    expect(verifyVisitorToken(token)).toBe(id);
  });

  it('rejects tampered visitor IDs or modified signatures', () => {
    const id = 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee';
    const token = issueVisitorToken(id);
    const [, , sig] = token.split('.');

    expect(verifyVisitorToken(`vis.forged-visitor-id.${sig}`)).toBeNull();
    expect(verifyVisitorToken(`vis.${id}.${sig.slice(0, -1)}X`)).toBeNull();
    expect(verifyVisitorToken('')).toBeNull();
    expect(verifyVisitorToken('not.a.valid.token')).toBeNull();
  });
});
