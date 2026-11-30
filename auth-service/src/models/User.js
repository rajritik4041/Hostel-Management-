const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
  password_hash: { type: String, required: true },
  full_name: { type: String, required: true, trim: true },
  role: { 
    type: String, 
    required: true, 
    enum: ['super_admin', 'warden', 'assistant_warden', 'student', 'professor'],
    default: 'student'
  },
  hostel_id: { type: String, default: null, index: true },
  room_number: { type: String, default: null },
  registration_number: { type: String, default: null, index: true },
  employee_id: { type: String, default: null, index: true },
  phone_number: { type: String, default: null },
  profile_photo_url: { type: String, default: null },
  face_reference_photos: [{ type: String }], // 6 photos enrolled at signup
  is_active: { type: Boolean, default: true },
  is_email_verified: { type: Boolean, default: false },
  is_phone_verified: { type: Boolean, default: false },
  biometric_consent: { type: Boolean, default: false },
  permissions: [{ type: String }],
  last_login_at: { type: Date, default: null }
}, {
  timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  collection: 'users'
});

module.exports = mongoose.model('User', userSchema);
