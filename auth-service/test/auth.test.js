const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const { generateAccessToken, hashToken } = require('../src/services/tokenService');
const config = require('../src/config/env');

test('Token hashing is deterministic and SHA-256 compliant', () => {
  const token = 'sample_refresh_token_xyz_12345';
  const expectedHash = crypto.createHash('sha256').update(token).digest('hex');
  const actualHash = hashToken(token);
  assert.strictEqual(actualHash, expectedHash);
});

test('JWT Access Token generation and decoding', () => {
  const user = {
    _id: '6741b0f51234567890abcdef',
    email: 'admin@college.edu',
    role: 'super_admin',
    hostel_id: null,
    full_name: 'Administrator',
    permissions: ['*']
  };

  const token = generateAccessToken(user);
  assert.ok(typeof token === 'string');

  const decoded = jwt.verify(token, config.jwtSecret);
  assert.strictEqual(decoded.email, user.email);
  assert.strictEqual(decoded.role, user.role);
  assert.strictEqual(decoded.fullName, user.full_name);
  assert.deepStrictEqual(decoded.permissions, ['*']);
});
