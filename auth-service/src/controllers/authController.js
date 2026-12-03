const bcrypt = require('bcryptjs');
const User = require('../models/User');
const ApprovedUser = require('../models/ApprovedUser');
const OtpVerification = require('../models/OtpVerification');
const {
  generateAccessToken,
  createRefreshSession,
  verifyAndRotateRefreshToken,
  revokeAllUserSessions,
  hashToken
} = require('../services/tokenService');
const { sendWelcomeEmail } = require('../services/emailService');
const RefreshSession = require('../models/RefreshSession');

const PORTAL_ALLOWED_ROLES = {
  student: ['student'],
  warden: ['warden', 'assistant_warden', 'mess_inspector', 'professor'],
  admin: ['super_admin']
};

function hasUsablePassword(user) {
  return Boolean(user && user.password_hash && !String(user.password_hash).startsWith('OAUTH_USER_'));
}

function getRolePortalHint(role) {
  if (role === 'student') return 'Student Portal';
  if (role === 'super_admin') return 'Admin Portal';
  return 'Warden / Staff Portal';
}

/**
 * Register approved user
 */
exports.register = async (req, res) => {
  try {
    const { email, password, phone_number, biometric_consent, photos } = req.body;

    if (!email || !password) {
      return res.status(400).json({ success: false, message: 'Email and password are required' });
    }

    if (password.length < 8) {
      return res.status(400).json({ success: false, message: 'Password must be at least 8 characters long' });
    }

    const cleanEmail = email.toLowerCase().trim();

    // 1. Verify email in approved_users
    const approved = await ApprovedUser.findOne({ official_email: cleanEmail });
    if (!approved) {
      return res.status(403).json({
        success: false,
        code: 'NOT_APPROVED',
        message: 'This email is not approved for registration by the college administration.'
      });
    }

    if (approved.account_status === 'registered') {
      return res.status(409).json({
        success: false,
        code: 'ALREADY_REGISTERED',
        message: 'An account is already registered with this email. Please log in.'
      });
    }

    // 2. Verify that email OTP was verified
    const verifiedOtp = await OtpVerification.findOne({
      identifier: cleanEmail,
      type: 'email',
      is_verified: true
    }).sort({ created_at: -1 });

    if (!verifiedOtp) {
      return res.status(400).json({
        success: false,
        code: 'OTP_NOT_VERIFIED',
        message: 'Email verification code has not been verified yet.'
      });
    }

    // 3. Ensure no existing user record in users (by email or registration/employee ID)
    const existingUser = await User.findOne({ email: cleanEmail, is_deleted: { $ne: true } });
    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: 'User account already exists with this email.'
      });
    }

    if (approved.registration_number) {
      const dupReg = await User.findOne({
        registration_number: { $regex: new RegExp(`^${approved.registration_number.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
        is_deleted: { $ne: true }
      });
      if (dupReg) {
        return res.status(409).json({
          success: false,
          message: 'A student account with this registration number already exists.'
        });
      }
    }

    // 4. Hash password
    const salt = await bcrypt.genSalt(12);
    const passwordHash = await bcrypt.hash(password, salt);

    // Photos: 1st photo is official profile photo, remaining 5 are reference photos for attendance
    const photoList = Array.isArray(photos) ? photos : [];
    const profilePhotoUrl = photoList.length > 0 ? photoList[0] : null;

    // 5. Create user record
    const newUser = await User.create({
      email: cleanEmail,
      password_hash: passwordHash,
      full_name: approved.full_name,
      role: approved.user_type,
      hostel_id: approved.assigned_hostel,
      room_number: approved.room_number,
      registration_number: approved.registration_number,
      employee_id: approved.employee_id,
      phone_number: phone_number || approved.phone_number,
      profile_photo_url: profilePhotoUrl,
      face_reference_photos: photoList,
      is_active: true,
      is_email_verified: true,
      is_phone_verified: Boolean(phone_number),
      biometric_consent: Boolean(biometric_consent !== false),
      permissions: approved.user_type === 'super_admin' ? ['*'] : []
    });

    // Also persist in student_face_enrollments collection for facial attendance
    if (photoList.length > 0) {
      const { mongoose } = require('../config/db');
      await mongoose.connection.collection('student_face_enrollments').updateOne(
        { student_id: newUser._id.toString() },
        {
          $set: {
            student_id: newUser._id.toString(),
            enrolled_at: new Date(),
            is_active: true,
            photos: photoList.map((p, idx) => ({
              photo_index: idx + 1,
              angle: idx === 0 ? 'frontal_profile' : `angle_${idx + 1}`,
              secure_url: p,
              cloudinary_public_id: `HostelOS/face-enrollment/ref_${newUser._id}_${idx + 1}`
            }))
          }
        },
        { upsert: true }
      );
    }

    // 6. Update approved_users status to registered
    approved.account_status = 'registered';
    await approved.save();

    // 7. Cleanup verified OTP
    await OtpVerification.deleteMany({ identifier: cleanEmail });

    // 8. Generate JWT and refresh tokens
    const accessToken = generateAccessToken(newUser);
    const ipAddress = req.ip || req.connection.remoteAddress;
    const deviceInfo = req.headers['user-agent'] || 'Mobile Device';
    const { refreshToken } = await createRefreshSession(newUser._id, deviceInfo, ipAddress);

    // 9. Send welcome email (async, non-blocking)
    sendWelcomeEmail(cleanEmail, newUser.full_name, newUser.role, newUser.hostel_id).catch(() => {});

    return res.status(201).json({
      success: true,
      message: 'Account registered and activated successfully with 6 enrollment photos.',
      access_token: accessToken,
      refresh_token: refreshToken,
      user: {
        id: newUser._id,
        email: newUser.email,
        full_name: newUser.full_name,
        role: newUser.role,
        hostel_id: newUser.hostel_id,
        room_number: newUser.room_number,
        registration_number: newUser.registration_number,
        employee_id: newUser.employee_id,
        profile_photo_url: newUser.profile_photo_url,
        face_reference_photos: newUser.face_reference_photos,
        biometric_consent: newUser.biometric_consent
      }
    });
  } catch (error) {
    console.error('[register] Error:', error);
    return res.status(500).json({ success: false, message: 'Server error during registration' });
  }
};

/**
 * Login with email and password
 */
exports.login = async (req, res) => {
  try {
    const { email, identifier, password, portal } = req.body;
    const rawId = (identifier || email || '').trim();
    if (!rawId || !password) {
      return res.status(400).json({ success: false, message: 'Email/Registration Number and password are required' });
    }

    const cleanLower = rawId.toLowerCase();
    const user = await User.findOne({
      $or: [
        { email: cleanLower },
        { registration_number: { $regex: new RegExp(`^${rawId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') } },
        { student_id: { $regex: new RegExp(`^${rawId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') } },
        { staff_id: { $regex: new RegExp(`^${rawId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') } }
      ]
    });

    if (!user || user.is_deleted) {
      return res.status(401).json({ success: false, message: 'Invalid email or password' });
    }

    if (user.approval_status === 'pending_approval') {
      return res.status(403).json({
        success: false,
        code: 'PENDING_APPROVAL',
        message: 'Your staff account is pending Super Admin approval. You cannot log in until approved.'
      });
    }

    if (user.approval_status === 'rejected') {
      return res.status(403).json({
        success: false,
        code: 'ACCOUNT_REJECTED',
        message: 'Your registration request was rejected by administration.'
      });
    }

    if (!user.is_active) {
      return res.status(403).json({
        success: false,
        code: 'ACCOUNT_INACTIVE',
        message: 'Account has been deactivated or suspended. Please contact hostel administration.'
      });
    }

    if (portal && PORTAL_ALLOWED_ROLES[portal] && !PORTAL_ALLOWED_ROLES[portal].includes(user.role)) {
      return res.status(403).json({
        success: false,
        code: 'ROLE_MISMATCH',
        message: `This account is registered under ${getRolePortalHint(user.role)}. Please switch to the ${getRolePortalHint(user.role)} to sign in.`
      });
    }

    if (!hasUsablePassword(user)) {
      return res.status(401).json({
        success: false,
        code: 'OAUTH_NO_PASSWORD',
        message: 'This account was created via Google/GitHub and has no password yet. Please sign in with Google/GitHub to set a password, or use Forgot Password.'
      });
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return res.status(401).json({ success: false, message: 'Invalid email or password' });
    }

    const ipAddress = req.ip || req.connection.remoteAddress;
    const deviceInfo = req.headers['user-agent'] || 'Mobile Device';

    // Update last login and append to login_history (keep latest 25)
    user.last_login_at = new Date();
    const history = Array.isArray(user.login_history) ? user.login_history : [];
    history.unshift({ timestamp: new Date(), ip_address: ipAddress, device_info: deviceInfo });
    user.login_history = history.slice(0, 25);
    await user.save();

    // Generate tokens
    const accessToken = generateAccessToken(user);
    const { refreshToken } = await createRefreshSession(user._id, deviceInfo, ipAddress);

    return res.status(200).json({
      success: true,
      message: 'Login successful',
      access_token: accessToken,
      refresh_token: refreshToken,
      user: {
        id: user._id,
        email: user.email,
        full_name: user.full_name,
        role: user.role,
        staff_id: user.staff_id,
        student_id: user.student_id,
        hostel_id: user.hostel_id,
        assigned_hostels: user.assigned_hostels || [],
        room_number: user.room_number,
        bed_number: user.bed_number,
        registration_number: user.registration_number,
        employee_id: user.employee_id,
        profile_photo_url: user.profile_photo_url,
        face_reference_photos: user.face_reference_photos || [],
        biometric_consent: user.biometric_consent,
        permissions: user.permissions,
        approval_status: user.approval_status,
        has_password: hasUsablePassword(user)
      }
    });
  } catch (error) {
    console.error('[login] Error:', error);
    return res.status(500).json({ success: false, message: 'Server error during login' });
  }
};

/**
 * Rotate Refresh Token
 */
exports.refreshToken = async (req, res) => {
  try {
    const { refresh_token } = req.body;
    if (!refresh_token) {
      return res.status(400).json({ success: false, message: 'Refresh token is required' });
    }

    const ipAddress = req.ip || req.connection.remoteAddress;
    const deviceInfo = req.headers['user-agent'] || 'Mobile Device';

    const { userId, newRefreshToken } = await verifyAndRotateRefreshToken(refresh_token, deviceInfo, ipAddress);
    const user = await User.findById(userId);

    if (!user || !user.is_active || user.is_deleted || user.approval_status !== 'approved') {
      return res.status(401).json({ success: false, message: 'User not found, inactive, or not approved' });
    }

    const newAccessToken = generateAccessToken(user);

    return res.status(200).json({
      success: true,
      access_token: newAccessToken,
      refresh_token: newRefreshToken
    });
  } catch (error) {
    return res.status(401).json({ success: false, message: error.message || 'Invalid refresh token' });
  }
};

/**
 * Logout and revoke session
 */
exports.logout = async (req, res) => {
  try {
    const { refresh_token, revoke_all } = req.body;

    if (revoke_all && req.user) {
      await revokeAllUserSessions(req.user._id);
    } else if (refresh_token) {
      const hashed = hashToken(refresh_token);
      await RefreshSession.updateOne({ refresh_token_hash: hashed }, { is_revoked: true });
    }

    return res.status(200).json({
      success: true,
      message: 'Logged out successfully'
    });
  } catch (error) {
    console.error('[logout] Error:', error);
    return res.status(500).json({ success: false, message: 'Server error during logout' });
  }
};

/**
 * Get profile of currently authenticated user
 */
exports.getMe = async (req, res) => {
  try {
    const user = req.user;
    const userWithPassword = await User.findById(user._id).select('password_hash').lean();
    return res.status(200).json({
      success: true,
      user: {
        id: user._id,
        email: user.email,
        full_name: user.full_name,
        role: user.role,
        hostel_id: user.hostel_id,
        room_number: user.room_number,
        registration_number: user.registration_number,
        employee_id: user.employee_id,
        phone_number: user.phone_number,
        profile_photo_url: user.profile_photo_url,
        face_reference_photos: user.face_reference_photos || [],
        biometric_consent: user.biometric_consent,
        permissions: user.permissions,
        has_password: hasUsablePassword(userWithPassword),
        created_at: user.created_at
      }
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: 'Server error retrieving profile' });
  }
};

/**
 * Set or update password for authenticated user (especially OAuth users)
 */
exports.setPassword = async (req, res) => {
  try {
    const { new_password, current_password } = req.body;
    if (!new_password || String(new_password).length < 8) {
      return res.status(400).json({
        success: false,
        message: 'New password must be at least 8 characters long'
      });
    }

    const user = await User.findById(req.user._id);
    if (!user || user.is_deleted) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }

    if (hasUsablePassword(user)) {
      if (!current_password) {
        return res.status(400).json({
          success: false,
          message: 'Current password is required to change your existing password'
        });
      }
      const isMatch = await bcrypt.compare(current_password, user.password_hash);
      if (!isMatch) {
        return res.status(401).json({ success: false, message: 'Current password is incorrect' });
      }
    }

    const salt = await bcrypt.genSalt(12);
    user.password_hash = await bcrypt.hash(String(new_password), salt);
    await user.save();

    return res.status(200).json({
      success: true,
      message: 'Password saved successfully. You can now log in with email and password.',
      has_password: true
    });
  } catch (error) {
    console.error('[setPassword] Error:', error);
    return res.status(500).json({ success: false, message: 'Server error while setting password' });
  }
};

/**
 * Staff Registration (Warden / Assistant Warden) - Enters Pending Approval Workflow
 */
exports.registerStaff = async (req, res) => {
  try {
    const { email, password, full_name, role, phone_number, hostel_id } = req.body;

    if (!email || !password || !full_name || !role) {
      return res.status(400).json({
        success: false,
        message: 'Full name, email, password, and role are required'
      });
    }

    if (!['warden', 'assistant_warden'].includes(role)) {
      return res.status(400).json({
        success: false,
        message: 'Staff registration is only valid for warden or assistant_warden roles'
      });
    }

    if (password.length < 8) {
      return res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters long'
      });
    }

    const cleanEmail = email.toLowerCase().trim();
    const existing = await User.findOne({ email: cleanEmail });
    if (existing) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email already exists'
      });
    }

    const salt = await bcrypt.genSalt(12);
    const passwordHash = await bcrypt.hash(password, salt);

    // Generate unique Staff ID
    const year = new Date().getFullYear();
    const randSuffix = Math.floor(1000 + Math.random() * 9000);
    const prefix = role === 'warden' ? 'WRD' : 'AWRD';
    const staffId = `${prefix}-${year}-${randSuffix}`;

    const newStaff = await User.create({
      email: cleanEmail,
      password_hash: passwordHash,
      full_name: full_name.trim(),
      role,
      staff_id: staffId,
      employee_id: staffId,
      hostel_id: hostel_id || null,
      assigned_hostels: hostel_id ? [hostel_id] : [],
      phone_number: phone_number || null,
      approval_status: 'pending_approval',
      is_active: false, // Cannot log in until approved by Super Admin
      is_email_verified: false,
      permissions: role === 'warden'
        ? ['manage_rooms', 'manage_attendance', 'manage_complaints', 'manage_leave', 'manage_inventory', 'manage_notices', 'view_students']
        : ['view_students', 'mark_attendance', 'view_attendance_reports']
    });

    // Also insert into approval_requests collection
    const { mongoose } = require('../config/db');
    await mongoose.connection.collection('approval_requests').insertOne({
      user_id: newStaff._id.toString(),
      staff_id: staffId,
      email: cleanEmail,
      full_name: newStaff.full_name,
      role,
      hostel_id: hostel_id || null,
      status: 'pending_approval',
      requested_at: new Date()
    });

    return res.status(201).json({
      success: true,
      message: 'Staff registration submitted! Your account is in PENDING APPROVAL status until Super Admin approves it.',
      staff: {
        id: newStaff._id,
        staff_id: staffId,
        email: cleanEmail,
        full_name: newStaff.full_name,
        role: newStaff.role,
        approval_status: 'pending_approval'
      }
    });
  } catch (error) {
    console.error('[registerStaff] Error:', error);
    return res.status(500).json({ success: false, message: 'Server error during staff registration' });
  }
};
