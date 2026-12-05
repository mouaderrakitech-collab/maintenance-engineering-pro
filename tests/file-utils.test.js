import { describe, it } from 'node:test';
import assert from 'node:assert';
import {
  ALLOWED_MIME_TYPES,
  MAX_FILE_SIZE,
  isValidFileType,
  isValidFileSize,
  getFileExtension,
  fileToBase64,
  base64ToBlob,
  extractTextFromFile
} from '../src/core/file-utils.js';

describe('File Utilities', () => {
  describe('MIME Type Validation', () => {
    it('should accept allowed MIME types', () => {
      for (const type of ALLOWED_MIME_TYPES) {
        assert.ok(isValidFileType(type), `${type} should be valid`);
      }
    });

    it('should reject disallowed MIME types', () => {
      const disallowed = [
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'image/gif',
        'image/svg+xml',
        'text/html',
        'application/zip',
        'video/mp4'
      ];
      
      for (const type of disallowed) {
        assert.ok(!isValidFileType(type), `${type} should be invalid`);
      }
    });

    it('should reject empty or null MIME types', () => {
      assert.ok(!isValidFileType(''));
      assert.ok(!isValidFileType(null));
      assert.ok(!isValidFileType(undefined));
    });
  });

  describe('File Size Validation', () => {
    it('should accept files within size limit', () => {
      assert.ok(isValidFileSize(100));
      assert.ok(isValidFileSize(1024 * 1024)); // 1 MB
      assert.ok(isValidFileSize(5 * 1024 * 1024)); // 5 MB
      assert.ok(isValidFileSize(MAX_FILE_SIZE)); // exactly at limit
    });

    it('should reject files exceeding size limit', () => {
      assert.ok(!isValidFileSize(MAX_FILE_SIZE + 1));
      assert.ok(!isValidFileSize(20 * 1024 * 1024)); // 20 MB
    });

    it('should reject negative sizes', () => {
      assert.ok(!isValidFileSize(-1));
    });
  });

  describe('File Extension Mapping', () => {
    it('should return correct extensions for allowed types', () => {
      assert.strictEqual(getFileExtension('application/pdf'), '.pdf');
      assert.strictEqual(getFileExtension('image/jpeg'), '.jpg');
      assert.strictEqual(getFileExtension('image/png'), '.png');
      assert.strictEqual(getFileExtension('text/plain'), '.txt');
      assert.strictEqual(getFileExtension('text/csv'), '.csv');
      assert.strictEqual(getFileExtension('text/markdown'), '.md');
    });

    it('should return empty string for unknown types', () => {
      assert.strictEqual(getFileExtension('application/unknown'), '');
      assert.strictEqual(getFileExtension(''), '');
    });
  });

  describe('Base64 Conversion', () => {
    it('should convert blob to base64 and back', async () => {
      const originalText = 'Hello, World!';
      const blob = new Blob([originalText], { type: 'text/plain' });
      
      // Use Node.js Buffer instead of FileReader
      const arrayBuffer = await blob.arrayBuffer();
      const base64 = Buffer.from(arrayBuffer).toString('base64');
      
      const restoredBlob = base64ToBlob(base64, 'text/plain');
      const restoredText = await restoredBlob.text();
      
      assert.strictEqual(restoredText, originalText);
    });

    it('should handle binary data correctly', async () => {
      const binaryData = new Uint8Array([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);
      const blob = new Blob([binaryData], { type: 'image/png' });
      
      const arrayBuffer = await blob.arrayBuffer();
      const base64 = Buffer.from(arrayBuffer).toString('base64');
      
      const restoredBlob = base64ToBlob(base64, 'image/png');
      const restoredData = new Uint8Array(await restoredBlob.arrayBuffer());
      
      assert.deepStrictEqual(Array.from(restoredData), Array.from(binaryData));
    });
  });

  describe('Constants', () => {
    it('should have correct allowed MIME types', () => {
      assert.deepStrictEqual(ALLOWED_MIME_TYPES, [
        'application/pdf',
        'image/jpeg',
        'image/png',
        'text/plain',
        'text/csv',
        'text/markdown'
      ]);
    });

    it('should have correct max file size (10 MB)', () => {
      assert.strictEqual(MAX_FILE_SIZE, 10 * 1024 * 1024);
    });
  });
});