const https = require('https');
const jwt = require('jsonwebtoken');
const querystring = require('querystring');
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

function buildMobileRedirect(baseUri, params) {
  const target = baseUri || config.oauth.mobileRedirectUri;
  const sep = target.includes('?') ? '&' : '?';
  return `${target}${sep}${querystring.stringify(params)}`;
}

function signOAuthState(payload) {
  return jwt.sign(payload, config.jwtSecret, { expiresIn: '10m' });
}

function verifyOAuthState(stateToken) {
  return jwt.verify(stateToken, config.jwtSecret);
}

function isAllowedMobileRedirect(uri) {
  if (!uri || typeof uri !== 'string') return false;
  return uri.startsWith('hostelos://') || uri.startsWith('exp://');
}

function formatUserResponse(user) {
  return {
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
    has_password: Boolean(user.password_hash && !String(user.password_hash).startsWith('OAUTH_USER_'))
  };
}

const PORTAL_ALLOWED_ROLES = {
  student: ['student'],
  warden: ['warden', 'assistant_warden', 'mess_inspector', 'professor'],
  admin: ['super_admin']
};

function getRolePortalHint(role) {
  if (role === 'student') return 'Student Portal';
  if (role === 'super_admin') return 'Admin Portal';
  return 'Warden / Staff Portal';
}

/**
 * Shared OAuth user verification & login helper.
 * Checks:
 * 1. Email exists in ApprovedUser or User collection
 * 2. Account is approved (ApprovedUser not revoked, User approval_status === 'approved', is_active, not deleted)
 * 3. Optional role check (e.g. student portal)
 */
async function authenticateOAuthUser({
  provider,
  providerUserId,
  email,
  name,
  avatarUrl,
  profileData,
  ipAddress,
  deviceInfo,
  expectedRole
}) {
  const cleanEmail = email.toLowerCase().trim();
  const approved = await ApprovedUser.findOne({ official_email: cleanEmail });
  let user = await User.findOne({ email: cleanEmail });

  if (!approved && !user) {
    return {
      ok: false,
      status: 403,
      code: 'EMAIL_NOT_FOUND',
      message: 'This email does not exist in hostel records or is not approved by administration.'
    };
  }

  if (approved && approved.account_status === 'revoked') {
    return {
      ok: false,
      status: 403,
      code: 'NOT_APPROVED',
      message: 'Your account approval has been revoked by the college administration.'
    };
  }

  if (user) {
    if (user.is_deleted) {
      return {
        ok: false,
        status: 403,
        code: 'EMAIL_NOT_FOUND',
        message: 'This account has been removed. Please contact hostel administration.'
      };
    }
    if (user.approval_status === 'pending_approval') {
      return {
        ok: false,
        status: 403,
        code: 'PENDING_APPROVAL',
        message: 'Your account is pending approval. You cannot log in until approved.'
      };
    }
    if (user.approval_status === 'rejected') {
      return {
        ok: false,
        status: 403,
        code: 'ACCOUNT_REJECTED',
        message: 'Your registration request was rejected by administration.'
      };
    }
    if (!user.is_active) {
      return {
        ok: false,
        status: 403,
        code: 'ACCOUNT_INACTIVE',
        message: 'Account has been deactivated or suspended. Please contact hostel administration.'
      };
    }
  }

  const resolvedRole = user ? user.role : approved.user_type;
  if (expectedRole && PORTAL_ALLOWED_ROLES[expectedRole] && !PORTAL_ALLOWED_ROLES[expectedRole].includes(resolvedRole)) {
    return {
      ok: false,
      status: 403,
      code: 'ROLE_MISMATCH',
      message: `This email is registered under ${getRolePortalHint(resolvedRole)}. Please switch to the ${getRolePortalHint(resolvedRole)} to sign in.`
    };
  }

  if (!user) {
    if (approved.registration_number) {
      const dupReg = await User.findOne({
        registration_number: { $regex: new RegExp(`^${approved.registration_number.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'i') },
        is_deleted: { $ne: true }
      });
      if (dupReg) {
        return {
          ok: false,
          status: 409,
          code: 'DUPLICATE_ID',
          message: 'A student account with this registration number already exists.'
        };
      }
    }
    user = await User.create({
      email: cleanEmail,
      password_hash: 'OAUTH_USER_' + Date.now(),
      full_name: approved.full_name || name || cleanEmail.split('@')[0],
      role: approved.user_type,
      hostel_id: approved.assigned_hostel,
      room_number: approved.room_number,
      registration_number: approved.registration_number,
      employee_id: approved.employee_id,
      profile_photo_url: avatarUrl || null,
      approval_status: 'approved',
      is_active: true,
      is_email_verified: true
    });
    approved.account_status = 'registered';
    await approved.save();
  }

  user.last_login_at = new Date();
  const history = Array.isArray(user.login_history) ? user.login_history : [];
  history.unshift({ timestamp: new Date(), ip_address: ipAddress, device_info: deviceInfo });
  user.login_history = history.slice(0, 25);
  await user.save();

  await OAuthAccount.findOneAndUpdate(
    { provider, provider_user_id: String(providerUserId) },
    { user_id: user._id, email: cleanEmail, profile_data: profileData },
    { upsert: true, new: true }
  );

  const accessToken = generateAccessToken(user);
  const { refreshToken } = await createRefreshSession(user._id, deviceInfo, ipAddress);

  return {
    ok: true,
    status: 200,
    data: {
      success: true,
      message: `${provider === 'google' ? 'Google' : 'GitHub'} authentication successful`,
      access_token: accessToken,
      refresh_token: refreshToken,
      user: formatUserResponse(user)
    }
  };
}

async function fetchGithubVerifiedEmail(accessToken) {
  const userRes = await fetchJson('https://api.github.com/user', {
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'User-Agent': 'HostelOS-App'
    }
  });
  if (userRes.status !== 200 || !userRes.data) {
    return { error: { status: 401, message: 'Invalid GitHub token' } };
  }

  const emailsRes = await fetchJson('https://api.github.com/user/emails', {
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'User-Agent': 'HostelOS-App'
    }
  });

  let primaryEmail = null;
  if (Array.isArray(emailsRes.data)) {
    const verified = emailsRes.data.find((e) => e.primary && e.verified) || emailsRes.data.find((e) => e.verified);
    if (verified) primaryEmail = verified.email;
  }
  if (!primaryEmail && userRes.data.email) {
    primaryEmail = userRes.data.email;
  }

  if (!primaryEmail) {
    return { error: { status: 400, message: 'No verified email found on GitHub account' } };
  }

  return { user: userRes.data, email: primaryEmail };
}

/**
 * Start Google OAuth2 Authorization Code Flow (for Mobile / Browser)
 */
exports.authorizeGoogle = (req, res) => {
  const mobileRedirect = isAllowedMobileRedirect(req.query.redirect_uri)
    ? req.query.redirect_uri
    : config.oauth.mobileRedirectUri;
  const portal = req.query.portal || '';

  if (!config.oauth.google.isConfigured()) {
    return res.redirect(
      buildMobileRedirect(mobileRedirect, {
        error: 'OAUTH_NOT_CONFIGURED',
        message: 'Google OAuth is not configured on the server. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.'
      })
    );
  }

  const state = signOAuthState({ provider: 'google', portal, mobileRedirect });
  const params = querystring.stringify({
    client_id: config.oauth.google.clientId,
    redirect_uri: config.oauth.google.redirectUri,
    response_type: 'code',
    scope: 'openid email profile',
    state,
    prompt: 'select_account'
  });

  return res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
};

/**
 * Handle Google OAuth2 Callback and redirect back to Mobile App
 */
exports.handleGoogleCallback = async (req, res) => {
  let mobileRedirect = config.oauth.mobileRedirectUri;
  let portal = '';

  try {
    if (req.query.state) {
      const decoded = verifyOAuthState(req.query.state);
      if (isAllowedMobileRedirect(decoded.mobileRedirect)) {
        mobileRedirect = decoded.mobileRedirect;
      }
      portal = decoded.portal || '';
    }
  } catch (err) {
    return res.redirect(
      buildMobileRedirect(mobileRedirect, {
        error: 'INVALID_STATE',
        message: 'OAuth session expired. Please try again.'
      })
    );
  }

  if (req.query.error || !req.query.code) {
    return res.redirect(
      buildMobileRedirect(mobileRedirect, {
        error: 'OAUTH_CANCELLED',
        message: req.query.error_description || 'Google sign-in was cancelled.'
      })
    );
  }

  try {
    const tokenBody = querystring.stringify({
      code: req.query.code,
      client_id: config.oauth.google.clientId,
      client_secret: config.oauth.google.clientSecret,
      redirect_uri: config.oauth.google.redirectUri,
      grant_type: 'authorization_code'
    });

    const tokenRes = await fetchJson('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(tokenBody)
      },
      body: tokenBody
    });

    if (tokenRes.status !== 200 || !tokenRes.data || !tokenRes.data.access_token) {
      return res.redirect(
        buildMobileRedirect(mobileRedirect, {
          error: 'TOKEN_EXCHANGE_FAILED',
          message: 'Failed to verify Google authorization code.'
        })
      );
    }

    const userInfoRes = await fetchJson('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { 'Authorization': `Bearer ${tokenRes.data.access_token}` }
    });

    if (userInfoRes.status !== 200 || !userInfoRes.data || !userInfoRes.data.email) {
      return res.redirect(
        buildMobileRedirect(mobileRedirect, {
          error: 'USERINFO_FAILED',
          message: 'Could not retrieve email from Google.'
        })
      );
    }

    const { email, sub: googleId, name, picture, email_verified } = userInfoRes.data;
    if (!email_verified) {
      return res.redirect(
        buildMobileRedirect(mobileRedirect, {
          error: 'EMAIL_NOT_VERIFIED',
          message: 'Google account email is not verified.'
        })
      );
    }

    const result = await authenticateOAuthUser({
      provider: 'google',
      providerUserId: googleId,
      email,
      name,
      avatarUrl: picture,
      profileData: userInfoRes.data,
      ipAddress: req.ip || req.connection.remoteAddress,
      deviceInfo: req.headers['user-agent'] || 'Mobile Google OAuth',
      expectedRole: portal || undefined
    });

    if (!result.ok) {
      return res.redirect(
        buildMobileRedirect(mobileRedirect, {
          error: result.code || 'AUTH_FAILED',
          message: result.message
        })
      );
    }

    return res.redirect(
      buildMobileRedirect(mobileRedirect, {
        access_token: result.data.access_token,
        refresh_token: result.data.refresh_token
      })
    );
  } catch (error) {
    console.error('[handleGoogleCallback] Error:', error);
    return res.redirect(
      buildMobileRedirect(mobileRedirect, {
        error: 'SERVER_ERROR',
        message: 'Google authentication failed on server.'
      })
    );
  }
};

/**
 * Start GitHub OAuth2 Authorization Code Flow (for Mobile / Browser)
 */
exports.authorizeGithub = (req, res) => {
  const mobileRedirect = isAllowedMobileRedirect(req.query.redirect_uri)
    ? req.query.redirect_uri
    : config.oauth.mobileRedirectUri;
  const portal = req.query.portal || '';

  if (!config.oauth.github.isConfigured()) {
    return res.redirect(
      buildMobileRedirect(mobileRedirect, {
        error: 'OAUTH_NOT_CONFIGURED',
        message: 'GitHub OAuth is not configured on the server. Set GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET.'
      })
    );
  }

  const state = signOAuthState({ provider: 'github', portal, mobileRedirect });
  const params = querystring.stringify({
    client_id: config.oauth.github.clientId,
    redirect_uri: config.oauth.github.redirectUri,
    scope: 'read:user user:email',
    state
  });

  return res.redirect(`https://github.com/login/oauth/authorize?${params}`);
};

/**
 * Handle GitHub OAuth2 Callback and redirect back to Mobile App
 */
exports.handleGithubCallback = async (req, res) => {
  let mobileRedirect = config.oauth.mobileRedirectUri;
  let portal = '';

  try {
    if (req.query.state) {
      const decoded = verifyOAuthState(req.query.state);
      if (isAllowedMobileRedirect(decoded.mobileRedirect)) {
        mobileRedirect = decoded.mobileRedirect;
      }
      portal = decoded.portal || '';
    }
  } catch (err) {
    return res.redirect(
      buildMobileRedirect(mobileRedirect, {
        error: 'INVALID_STATE',
        message: 'OAuth session expired. Please try again.'
      })
    );
  }

  if (req.query.error || !req.query.code) {
    return res.redirect(
      buildMobileRedirect(mobileRedirect, {
        error: 'OAUTH_CANCELLED',
        message: req.query.error_description || 'GitHub sign-in was cancelled.'
      })
    );
  }

  try {
    const tokenBody = querystring.stringify({
      client_id: config.oauth.github.clientId,
      client_secret: config.oauth.github.clientSecret,
      code: req.query.code,
      redirect_uri: config.oauth.github.redirectUri
    });

    const tokenRes = await fetchJson('https://github.com/login/oauth/access_token', {
      method: 'POST',
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(tokenBody)
      },
      body: tokenBody
    });

    if (tokenRes.status !== 200 || !tokenRes.data || !tokenRes.data.access_token) {
      return res.redirect(
        buildMobileRedirect(mobileRedirect, {
          error: 'TOKEN_EXCHANGE_FAILED',
          message: 'Failed to verify GitHub authorization code.'
        })
      );
    }

    const ghProfile = await fetchGithubVerifiedEmail(tokenRes.data.access_token);
    if (ghProfile.error) {
      return res.redirect(
        buildMobileRedirect(mobileRedirect, {
          error: 'USERINFO_FAILED',
          message: ghProfile.error.message
        })
      );
    }

    const result = await authenticateOAuthUser({
      provider: 'github',
      providerUserId: ghProfile.user.id,
      email: ghProfile.email,
      name: ghProfile.user.name || ghProfile.user.login,
      avatarUrl: ghProfile.user.avatar_url,
      profileData: ghProfile.user,
      ipAddress: req.ip || req.connection.remoteAddress,
      deviceInfo: req.headers['user-agent'] || 'Mobile GitHub OAuth',
      expectedRole: portal || undefined
    });

    if (!result.ok) {
      return res.redirect(
        buildMobileRedirect(mobileRedirect, {
          error: result.code || 'AUTH_FAILED',
          message: result.message
        })
      );
    }

    return res.redirect(
      buildMobileRedirect(mobileRedirect, {
        access_token: result.data.access_token,
        refresh_token: result.data.refresh_token
      })
    );
  } catch (error) {
    console.error('[handleGithubCallback] Error:', error);
    return res.redirect(
      buildMobileRedirect(mobileRedirect, {
        error: 'SERVER_ERROR',
        message: 'GitHub authentication failed on server.'
      })
    );
  }
};

/**
 * Handle Google OAuth Token verification (Direct SDK id_token)
 */
exports.handleGoogleAuth = async (req, res) => {
  try {
    const { id_token, portal } = req.body;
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

    const response = await fetchJson(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(id_token)}`);
    if (response.status !== 200 || !response.data || !response.data.email) {
      return res.status(401).json({ success: false, message: 'Invalid or expired Google token' });
    }

    const { email, sub: googleId, name, picture, email_verified } = response.data;
    if (email_verified !== true && email_verified !== 'true') {
      return res.status(400).json({ success: false, message: 'Google account email is not verified' });
    }

    const result = await authenticateOAuthUser({
      provider: 'google',
      providerUserId: googleId,
      email,
      name,
      avatarUrl: picture,
      profileData: response.data,
      ipAddress: req.ip || req.connection.remoteAddress,
      deviceInfo: req.headers['user-agent'] || 'Mobile Google OAuth',
      expectedRole: portal || undefined
    });

    if (!result.ok) {
      return res.status(result.status).json({
        success: false,
        code: result.code,
        message: result.message
      });
    }

    return res.status(200).json(result.data);
  } catch (error) {
    console.error('[handleGoogleAuth] Error:', error);
    return res.status(500).json({ success: false, message: 'Google authentication failed' });
  }
};

/**
 * Handle GitHub OAuth Token verification (Direct access_token)
 */
exports.handleGithubAuth = async (req, res) => {
  try {
    const { access_token, portal } = req.body;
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

    const ghProfile = await fetchGithubVerifiedEmail(access_token);
    if (ghProfile.error) {
      return res.status(ghProfile.error.status).json({ success: false, message: ghProfile.error.message });
    }

    const result = await authenticateOAuthUser({
      provider: 'github',
      providerUserId: ghProfile.user.id,
      email: ghProfile.email,
      name: ghProfile.user.name || ghProfile.user.login,
      avatarUrl: ghProfile.user.avatar_url,
      profileData: ghProfile.user,
      ipAddress: req.ip || req.connection.remoteAddress,
      deviceInfo: req.headers['user-agent'] || 'Mobile GitHub OAuth',
      expectedRole: portal || undefined
    });

    if (!result.ok) {
      return res.status(result.status).json({
        success: false,
        code: result.code,
        message: result.message
      });
    }

    return res.status(200).json(result.data);
  } catch (error) {
    console.error('[handleGithubAuth] Error:', error);
    return res.status(500).json({ success: false, message: 'GitHub authentication failed' });
  }
};
