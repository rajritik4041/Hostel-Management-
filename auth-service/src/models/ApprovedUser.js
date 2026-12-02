const mongoose = require('mongoose');

const approvedUserSchema = new mongoose.Schema({
  full_name: { type: String, required: true, trim: true },
  official_email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  registration_number: { type: String, default: null, trim: true, index: true },
  employee_id: { type: String, default: null, trim: true, index: true },
  user_type: { 
    type: String, 
    required: true, 
    enum: ['student', 'professor', 'warden', 'assistant_warden', 'mess_inspector', 'super_admin'] 
  },
  assigned_hostel: { type: String, default: null },
  room_number: { type: String, default: null },
  account_status: { 
    type: String, 
    enum: ['approved', 'registered', 'revoked'], 
    default: 'approved' 
  },
  phone_number: { type: String, default: null },
  approved_by: { type: String, default: 'Administration' },
  approved_at: { type: Date, default: Date.now }
}, {
  timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
  collection: 'approved_users'
});

module.exports = mongoose.model('ApprovedUser', approvedUserSchema);
