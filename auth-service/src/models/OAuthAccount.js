const mongoose = require('mongoose');

const oauthAccountSchema = new mongoose.Schema({
  user_id: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  provider: { type: String, required: true, enum: ['google', 'github'] },
  provider_user_id: { type: String, required: true },
  email: { type: String, required: true, lowercase: true },
  profile_data: { type: Object, default: {} },
  created_at: { type: Date, default: Date.now }
}, {
  collection: 'oauth_accounts'
});

oauthAccountSchema.index({ provider: 1, provider_user_id: 1 }, { unique: true });

module.exports = mongoose.model('OAuthAccount', oauthAccountSchema);
