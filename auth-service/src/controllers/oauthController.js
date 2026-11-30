const https = require('https');
const User = require('../models/User');
const ApprovedUser = require('../models/ApprovedUser');
const OAuthAccount = require('../models/OAuthAccount');
const config = require('../config/env');
const { generateAccessToken, createRefreshSession } = require('../services/tokenService');

function fetchJson(url, options = {}) {
  return new Promise((resolve, reject) => {
    const req = https.request(url, options, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try {
          resolve({ status: res.statusCode, data: JSON.parse(data) });
        } catch (e) {
          resolve({ status: res.statusCode, raw: data });
        }
      });
    });
    req.on('error', reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

/**
 * Handle Google OAuth Token verification
 * Accepts id_token from Google Sign-In SDK
 */
exports.handleGoogleAuth = async (req, res) => {
  try {
    const { id_token } = req.body;
    if (!id_token) {
      return res.status(400).json({ success: false, message: 'Google id_token is required' });
    }

    if (!config.oauth.google.isConfigured()) {
      return res.status(503).json({
        success: false,
        code: 'OAUTH_NOT_CONFIGURED',
        message: 'Google OAuth is not configured on this server. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.'
      });
    }

    // Verify token with Google TokenInfo API
    const response = await fetchJson(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(id_token)}`);
    if (response.status !== 200 || !response.data || !response.data.email) {
      return res.status(401).json({ success: false, message: 'Invalid or expired Google token' });
    }

    const { email, sub: googleId, name, picture, email_verified } = response.data;
    if (!email_verified) {
      return res.status(400).json({ success: false, message: 'Google account email is not verified' });
    }

    const cleanEmail = email.toLowerCase().trim();

    // Verify in approved_users
    const approved = await ApprovedUser.findOne({ official_email: cleanEmail });
    if (!approved) {
      return res.status(403).json({
        success: false,
        code: 'NOT_APPROVED',
        message: 'Your Google email is not approved by the college administration for registration.'
      });
    }

    let user = await User.findOne({ email: cleanEmail });
    if (!user) {
      // Auto-register approved user
      user = await User.create({
        email: cleanEmail,
        password_hash: 'OAUTH_USER_' + Date.now(),
        full_name: approved.full_name || name,
        role: approved.user_type,
        hostel_id: approved.assigned_hostel,
        room_number: approved.room_number,
        registration_number: approved.registration_number,
        employee_id: approved.employee_id,
        profile_photo_url: picture,
        is_active: true,
        is_email_verified: true
      });
      approved.account_status = 'registered';
      await approved.save();
    }

    // Upsert OAuth account link
    await OAuthAccount.findOneAndUpdate(
      { provider: 'google', provider_user_id: googleId },
      { user_id: user._id, email: cleanEmail, profile_data: response.data },
      { upsert: true, new: true }
    );

    const accessToken = generateAccessToken(user);
    const ipAddress = req.ip || req.connection.remoteAddress;
    const { refreshToken } = await createRefreshSession(user._id, 'Mobile Google OAuth', ipAddress);

    return res.status(200).json({
      success: true,
      message: 'Google authentication successful',
      access_token: accessToken,
      refresh_token: refreshToken,
      user: {
        id: user._id,
        email: user.email,
        full_name: user.full_name,
        role: user.role,
        hostel_id: user.hostel_id,
        profile_photo_url: user.profile_photo_url
      }
    });
  } catch (error) {
    console.error('[handleGoogleAuth] Error:', error);
    return res.status(500).json({ success: false, message: 'Google authentication failed' });
  }
};

/**
 * Handle GitHub OAuth Code / Token
 */
exports.handleGithubAuth = async (req, res) => {
  try {
    const { access_token } = req.body;
    if (!access_token) {
      return res.status(400).json({ success: false, message: 'GitHub access_token is required' });
    }

    if (!config.oauth.github.isConfigured()) {
      return res.status(503).json({
        success: false,
        code: 'OAUTH_NOT_CONFIGURED',
        message: 'GitHub OAuth is not configured on this server. Set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET.'
      });
    }

    // Fetch user profile from GitHub API
    const userRes = await fetchJson('https://api.github.com/user', {
      headers: {
        'Authorization': `Bearer ${access_token}`,
        'User-Agent': 'HostelOS-App'
      }
    });

    if (userRes.status !== 200 || !userRes.data) {
      return res.status(401).json({ success: false, message: 'Invalid GitHub token' });
    }

    // Fetch user emails to get verified primary email
    const emailsRes = await fetchJson('https://api.github.com/user/emails', {
      headers: {
        'Authorization': `Bearer ${access_token}`,
        'User-Agent': 'HostelOS-App'
      }
    });

    let primaryEmail = null;
    if (Array.isArray(emailsRes.data)) {
      const verified = emailsRes.data.find(e => e.primary && e.verified);
      if (verified) primaryEmail = verified.email;
    }
    if (!primaryEmail && userRes.data.email) {
      primaryEmail = userRes.data.email;
    }

    if (!primaryEmail) {
      return res.status(400).json({ success: false, message: 'No verified email found on GitHub account' });
    }

    const cleanEmail = primaryEmail.toLowerCase().trim();

    // Verify against approved_users
    const approved = await ApprovedUser.findOne({ official_email: cleanEmail });
    if (!approved) {
      return res.status(403).json({
        success: false,
        code: 'NOT_APPROVED',
        message: 'Your GitHub email is not approved by the college administration.'
      });
    }

    let user = await User.findOne({ email: cleanEmail });
    if (!user) {
      user = await User.create({
        email: cleanEmail,
        password_hash: 'OAUTH_USER_' + Date.now(),
        full_name: approved.full_name || userRes.data.name || userRes.data.login,
        role: approved.user_type,
        hostel_id: approved.assigned_hostel,
        room_number: approved.room_number,
        registration_number: approved.registration_number,
        employee_id: approved.employee_id,
        profile_photo_url: userRes.data.avatar_url,
        is_active: true,
        is_email_verified: true
      });
      approved.account_status = 'registered';
      await approved.save();
    }

    await OAuthAccount.findOneAndUpdate(
      { provider: 'github', provider_user_id: String(userRes.data.id) },
      { user_id: user._id, email: cleanEmail, profile_data: userRes.data },
      { upsert: true, new: true }
    );

    const accessToken = generateAccessToken(user);
    const ipAddress = req.ip || req.connection.remoteAddress;
    const { refreshToken } = await createRefreshSession(user._id, 'Mobile GitHub OAuth', ipAddress);

    return res.status(200).json({
      success: true,
      message: 'GitHub authentication successful',
      access_token: accessToken,
      refresh_token: refreshToken,
      user: {
        id: user._id,
        email: user.email,
        full_name: user.full_name,
        role: user.role,
        hostel_id: user.hostel_id,
        profile_photo_url: user.profile_photo_url
      }
    });
  } catch (error) {
    console.error('[handleGithubAuth] Error:', error);
    return res.status(500).json({ success: false, message: 'GitHub authentication failed' });
  }
};
