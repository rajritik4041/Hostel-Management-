const mongoose = require('mongoose');

const userSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true, index: true },
  password_hash: { type: String, required: true },
  full_name: { type: String, required: true, trim: true },
  role: { 
    type: String, 
    required: true, 
    enum: ['super_admin', 'warden', 'assistant_warden', 'mess_inspector', 'student', 'professor'],
    default: 'student'
  },
  // Unique Institutional IDs
  staff_id: { type: String, default: null, unique: true, sparse: true, index: true },
  student_id: { type: String, default: null, unique: true, sparse: true, index: true },
  registration_number: { type: String, default: null, index: true },
  employee_id: { type: String, default: null, index: true },

  // Hostel & Room Allocation
  hostel_id: { type: String, default: null, index: true },
  assigned_hostels: [{ type: String }], // Multi-hostel assignment for wardens/staff if permitted
  floor_number: { type: Number, default: null },
  room_number: { type: String, default: null },
  bed_number: { type: String, default: null },

  // Academic & Guardian Info (Students)
  course: { type: String, default: null },
  department: { type: String, default: null },
  academic_year: { type: String, default: null },
  guardian_name: { type: String, default: null },
  guardian_contact: { type: String, default: null },
  emergency_contact: { type: String, default: null },
  admission_date: { type: Date, default: null },

  // Contact & Biometrics
  phone_number: { type: String, default: null },
  profile_photo_url: { type: String, default: null },
  face_reference_photos: [{ type: String }], // 6 photos enrolled at signup/registration
  biometric_consent: { type: Boolean, default: false },

  // Status, Approval & RBAC
  approval_status: {
    type: String,
    enum: ['pending_approval', 'approved', 'rejected'],
    default: 'approved', // Existing users stay approved; new self-registered staff start as pending_approval
    index: true
  },
  is_active: { type: Boolean, default: true },
  is_deleted: { type: Boolean, default: false },
  is_email_verified: { type: Boolean, default: false },
  is_phone_verified: { type: Boolean, default: false },
  permissions: [{ type: String }],
  last_login_at: { type: Date, default: null },
  login_history: [{
    timestamp: { type: Date, default: Date.now },
    ip_address: { type: String, default: null },
    device_info: { type: String, default: null }
  }]
}, {
  timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  collection: 'users'
});

module.exports = mongoose.model('User', userSchema);
