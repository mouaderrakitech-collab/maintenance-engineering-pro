import { describe, it } from 'node:test';
import assert from 'node:assert';
import jwt from 'jsonwebtoken';

const JWT_SECRET = 'test-secret';

function createSessionToken(user) {
  return jwt.sign(
    { userId: user.id, email: user.email, role: user.role, provider: user.provider },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

function verifySessionToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch {
    return null;
  }
}

describe('Authentication - JWT Token Management', () => {
  const testUser = {
    id: 'google-123',
    email: 'test@example.com',
    name: 'Test User',
    role: 'technicien',
    provider: 'google'
  };

  it('should create a valid session token', () => {
    const token = createSessionToken(testUser);
    assert.ok(token);
    assert.ok(typeof token === 'string');
    assert.ok(token.split('.').length === 3);
  });

  it('should verify a valid token and return correct payload', () => {
    const token = createSessionToken(testUser);
    const decoded = verifySessionToken(token);
    
    assert.ok(decoded);
    assert.strictEqual(decoded.userId, testUser.id);
    assert.strictEqual(decoded.email, testUser.email);
    assert.strictEqual(decoded.role, testUser.role);
    assert.strictEqual(decoded.provider, testUser.provider);
  });

  it('should reject an invalid token', () => {
    const decoded = verifySessionToken('invalid.token.here');
    assert.strictEqual(decoded, null);
  });

  it('should reject a token signed with different secret', () => {
    const otherSecret = 'other-secret';
    const token = jwt.sign({ userId: 'test' }, otherSecret, { expiresIn: '7d' });
    const decoded = verifySessionToken(token);
    assert.strictEqual(decoded, null);
  });

  it('should reject an expired token', () => {
    const expiredToken = jwt.sign(
      { userId: testUser.id },
      JWT_SECRET,
      { expiresIn: '-1s' }
    );
    // Small delay to ensure expiration
    setTimeout(() => {
      const decoded = verifySessionToken(expiredToken);
      assert.strictEqual(decoded, null);
    }, 10);
  });

  it('should include all required user fields in token', () => {
    const token = createSessionToken(testUser);
    const decoded = verifySessionToken(token);
    
    assert.ok(decoded.userId);
    assert.ok(decoded.email);
    assert.ok(decoded.role);
    assert.ok(decoded.provider);
    assert.ok(decoded.iat);
    assert.ok(decoded.exp);
  });
});