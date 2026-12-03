const express = require('express');
const router = express.Router();
const otpController = require('../controllers/otpController');
const authController = require('../controllers/authController');
const oauthController = require('../controllers/oauthController');
const { authLimiter, otpRequestLimiter } = require('../middleware/rateLimiter');
const { requireAuth } = require('../middleware/authMiddleware');

// OTP Endpoints
router.post('/send-email-otp', otpRequestLimiter, otpController.sendEmailOtp);
router.post('/verify-email-otp', authLimiter, otpController.verifyEmailOtp);
router.post('/send-mobile-otp', otpRequestLimiter, otpController.sendMobileOtp);
router.post('/verify-mobile-otp', authLimiter, otpController.verifyMobileOtp);

// Password recovery
router.post('/forgot-password', otpRequestLimiter, otpController.forgotPassword);
router.post('/reset-password', authLimiter, otpController.resetPassword);

// Registration & Login
router.post('/register', authLimiter, authController.register);
router.post('/register-staff', authLimiter, authController.registerStaff);
router.post('/login', authLimiter, authController.login);
router.post('/refresh', authController.refreshToken);
router.post('/logout', authController.logout);
router.get('/me', requireAuth, authController.getMe);
router.post('/set-password', requireAuth, authController.setPassword);

// OAuth Endpoints
router.get('/google/authorize', oauthController.authorizeGoogle);
router.get('/google/callback', oauthController.handleGoogleCallback);
router.get('/github/authorize', oauthController.authorizeGithub);
router.get('/github/callback', oauthController.handleGithubCallback);
router.post('/google', authLimiter, oauthController.handleGoogleAuth);
router.post('/github', authLimiter, oauthController.handleGithubAuth);

module.exports = router;
