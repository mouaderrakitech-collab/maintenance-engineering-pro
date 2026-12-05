import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { chatGPTAuth } from '../src/core/chatgpt-auth.js';

describe('ChatGPT Authentication Module (PKCE) - Core Logic', () => {
  before(() => {
    chatGPTAuth.reset();
  });

  after(() => {
    chatGPTAuth.reset();
  });

  describe('Configuration', () => {
    it('should configure with client ID and redirect URI', () => {
      const config = {
        clientId: 'test-client-id',
        redirectUri: 'http://localhost:3000/callback'
      };
      
      chatGPTAuth.configure(config);
      
      assert.strictEqual(chatGPTAuth.clientId, config.clientId);
      assert.strictEqual(chatGPTAuth.redirectUri, config.redirectUri);
    });
  });

  describe('State Management', () => {
    it('should reset all state on reset()', () => {
      chatGPTAuth.configure({
        clientId: 'test-id',
        redirectUri: 'http://localhost:3000/callback'
      });
      chatGPTAuth.codeVerifier = 'test-verifier';
      chatGPTAuth.state = 'test-state';
      chatGPTAuth.nonce = 'test-nonce';
      
      chatGPTAuth.reset();
      
      assert.strictEqual(chatGPTAuth.clientId, null);
      assert.strictEqual(chatGPTAuth.redirectUri, null);
      assert.strictEqual(chatGPTAuth.codeVerifier, null);
      assert.strictEqual(chatGPTAuth.state, null);
      assert.strictEqual(chatGPTAuth.nonce, null);
    });

    it('should clear PKCE without clearing config', () => {
      chatGPTAuth.configure({
        clientId: 'test-id',
        redirectUri: 'http://localhost:3000/callback'
      });
      chatGPTAuth.codeVerifier = 'test-verifier';
      chatGPTAuth.state = 'test-state';
      chatGPTAuth.nonce = 'test-nonce';
      
      chatGPTAuth.clearPKCE();
      
      assert.strictEqual(chatGPTAuth.clientId, 'test-id');
      assert.strictEqual(chatGPTAuth.codeVerifier, null);
      assert.strictEqual(chatGPTAuth.state, null);
      assert.strictEqual(chatGPTAuth.nonce, null);
    });
  });

  describe('JWT Parsing', () => {
    it('should parse JWT payload correctly', () => {
      const payload = { sub: 'user123', email: 'test@example.com', name: 'Test User' };
      const header = btoa(JSON.stringify({ alg: 'RS256' }));
      const encodedPayload = btoa(JSON.stringify(payload));
      const token = `${header}.${encodedPayload}.signature`;
      
      const parsed = chatGPTAuth.parseJWT(token);
      
      assert.strictEqual(parsed.sub, payload.sub);
      assert.strictEqual(parsed.email, payload.email);
      assert.strictEqual(parsed.name, payload.name);
    });

    it('should handle URL-safe base64', () => {
      const payload = { test: 'value+with/special=chars' };
      const encodedPayload = btoa(JSON.stringify(payload))
        .replace(/\+/g, '-')
        .replace(/\//g, '_')
        .replace(/=/g, '');
      const token = `header.${encodedPayload}.signature`;
      
      const parsed = chatGPTAuth.parseJWT(token);
      assert.strictEqual(parsed.test, 'value+with/special=chars');
    });

    it('should throw on invalid JWT', () => {
      assert.throws(() => chatGPTAuth.parseJWT('invalid'), { message: /Invalid JWT/ });
      assert.throws(() => chatGPTAuth.parseJWT('a.b'), { message: /Invalid JWT/ });
    });
  });

  describe('Constants', () => {
    it('should have correct auth URL structure', () => {
      // The auth URL should be the base OAuth endpoint
      assert.strictEqual(chatGPTAuth.authUrl, 'https://chat.openai.com/api/auth/authorize');
      assert.strictEqual(chatGPTAuth.tokenUrl, 'https://chat.openai.com/api/auth/token');
    });
  });
});