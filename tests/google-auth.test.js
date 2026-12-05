import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { googleAuth } from '../src/core/google-auth.js';

describe('Google Authentication Module - Core Logic', () => {
  before(() => {
    googleAuth.reset();
  });

  after(() => {
    googleAuth.reset();
  });

  describe('Configuration', () => {
    it('should store client ID', () => {
      const clientId = 'test-client-id.apps.googleusercontent.com';
      googleAuth.clientId = clientId;
      assert.strictEqual(googleAuth.clientId, clientId);
    });

    it('should store credential handler callback', () => {
      let capturedCredential = null;
      const handler = (credential) => { capturedCredential = credential; };
      
      googleAuth.setCredentialHandler(handler);
      assert.strictEqual(googleAuth.credentialHandler, handler);
    });
  });

  describe('State Management', () => {
    it('should reset all state on reset()', () => {
      googleAuth.clientId = 'test-id';
      googleAuth.credentialHandler = () => {};
      googleAuth.buttonContainerId = 'test-btn';
      
      googleAuth.reset();
      
      assert.strictEqual(googleAuth.clientId, null);
      assert.strictEqual(googleAuth.credentialHandler, null);
      assert.strictEqual(googleAuth.buttonContainerId, null);
    });
  });

  describe('Credential Handler', () => {
    it('should call handler when credential received via handleCredential', () => {
      let capturedCredential = null;
      googleAuth.setCredentialHandler((credential) => { capturedCredential = credential; });
      
      const testCredential = 'eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c';
      googleAuth.handleCredential(testCredential);
      
      assert.strictEqual(capturedCredential, testCredential);
    });
  });
});