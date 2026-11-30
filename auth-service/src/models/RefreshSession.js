const mongoose = require('mongoose');

const refreshSessionSchema = new mongoose.Schema({
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  refresh_token_hash: { type: String, required: true, index: true },
  device_info: { type: String, default: 'Mobile Device' },
  ip_address: { type: String, default: '' },
  is_revoked: { type: Boolean, default: false },
  expires_at: { type: Date, required: true, index: { expires: 0 } },
  created_at: { type: Date, default: Date.now },
  last_used_at: { type: Date, default: Date.now }
}, {
  collection: 'refresh_sessions'
});

module.exports = mongoose.model('RefreshSession', refreshSessionSchema);
