import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Test utilities
function assertEqual(actual, expected, message) {
  assert.strictEqual(actual, expected, message);
}

function assertDeepEqual(actual, expected, message) {
  assert.deepStrictEqual(actual, expected, message);
}

function assertThrows(fn, message) {
  assert.throws(fn, message);
}

function assertDoesNotThrow(fn, message) {
  assert.doesNotThrow(fn, message);
}

export { describe, it, before, after, assertEqual, assertDeepEqual, assertThrows, assertDoesNotThrow };