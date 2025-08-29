import express from 'express';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { dbRun, dbGet } from '../config/database.js';
import { authMiddleware } from '../middleware/auth.js';
import { asyncHandler } from '../middleware/errorHandler.js';

const router = express.Router();
const JWT_SECRET = process.env.JWT_SECRET || 'your-super-secret-jwt-key-change-in-production';

// Helper function to generate JWT token
const generateToken = (userId) => {
  return jwt.sign(
    { userId },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
};

// POST /api/auth/register
router.post('/register', asyncHandler(async (req, res) => {
  const { name, username, email, password, city, phone } = req.body;
  
  // Use name as username if username is not provided
  const finalUsername = username || name;

  // Validation
  if (!finalUsername || !email || !password) {
    return res.status(400).json({
      success: false,
      message: 'Name/username, email, and password are required'
    });
  }

  if (password.length < 6) {
    return res.status(400).json({
      success: false,
      message: 'Password must be at least 6 characters long'
    });
  }

  // Check if user already exists
  const existingUser = await dbGet(
    'SELECT id FROM users WHERE username = ? OR email = ?',
    [finalUsername, email]
  );

  if (existingUser) {
    return res.status(409).json({
      success: false,
      message: 'Username or email already exists'
    });
  }

  // Hash password
  const saltRounds = 12;
  const passwordHash = await bcrypt.hash(password, saltRounds);

  // Create user
  const result = await dbRun(
    'INSERT INTO users (username, email, passwordHash, city, phone) VALUES (?, ?, ?, ?, ?)',
    [finalUsername, email, passwordHash, city || null, phone || null]
  );

  // Generate token
  const token = generateToken(result.id);

  // Set HTTP-only cookie
  res.cookie('token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
  });

  // Get user data (without password)
  const user = await dbGet(
    'SELECT id, username, email, city, phone, role, isVerified, createdAt FROM users WHERE id = ?',
    [result.id]
  );

  res.status(201).json({
    success: true,
    message: 'User registered successfully',
    user,
    token
  });
}));

// POST /api/auth/login
router.post('/login', asyncHandler(async (req, res) => {
  const { username, password } = req.body;

  // Validation
  if (!username || !password) {
    return res.status(400).json({
      success: false,
      message: 'Username and password are required'
    });
  }

  // Find user
  const user = await dbGet(
    'SELECT id, username, email, passwordHash, city, phone, role, isVerified FROM users WHERE username = ? OR email = ?',
    [username, username]
  );

  if (!user) {
    return res.status(401).json({
      success: false,
      message: 'Invalid credentials'
    });
  }

  // Check password
  const isPasswordValid = await bcrypt.compare(password, user.passwordHash);
  if (!isPasswordValid) {
    return res.status(401).json({
      success: false,
      message: 'Invalid credentials'
    });
  }

  // Generate token
  const token = generateToken(user.id);

  // Set HTTP-only cookie
  res.cookie('token', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'strict',
    maxAge: 7 * 24 * 60 * 60 * 1000 // 7 days
  });

  // Remove password from response
  const { passwordHash, ...userWithoutPassword } = user;

  res.json({
    success: true,
    message: 'Login successful',
    user: userWithoutPassword,
    token
  });
}));

// POST /api/auth/logout
router.post('/logout', (req, res) => {
  res.clearCookie('token');
  res.json({
    success: true,
    message: 'Logged out successfully'
  });
});

// GET /api/auth/me (get current user profile)
router.get('/me', authMiddleware, asyncHandler(async (req, res) => {
  const user = await dbGet(
    'SELECT id, username, email, city, phone, role, isVerified, createdAt FROM users WHERE id = ?',
    [req.user.id]
  );

  if (!user) {
    return res.status(404).json({
      success: false,
      message: 'User not found'
    });
  }

  res.json({
    success: true,
    user
  });
}));

// POST /api/auth/verify-email/:token
router.post('/verify-email/:token', asyncHandler(async (req, res) => {
  const { token } = req.params;

  // For now, we'll just mark the user as verified
  // In a real app, you'd verify the token first
  const result = await dbRun(
    'UPDATE users SET isVerified = 1 WHERE id = ?',
    [req.user?.id || 1] // This is a placeholder
  );

  if (result.changes === 0) {
    return res.status(400).json({
      success: false,
      message: 'Invalid verification token'
    });
  }

  res.json({
    success: true,
    message: 'Email verified successfully'
  });
}));

// POST /api/auth/forgot-password
router.post('/forgot-password', asyncHandler(async (req, res) => {
  const { email } = req.body;

  if (!email) {
    return res.status(400).json({
      success: false,
      message: 'Email is required'
    });
  }

  // Check if user exists
  const user = await dbGet('SELECT id FROM users WHERE email = ?', [email]);
  
  if (!user) {
    // Don't reveal if email exists or not
    return res.json({
      success: true,
      message: 'If the email exists, a password reset link has been sent'
    });
  }

  // In a real app, you'd send an email with reset token
  // For now, just return success
  res.json({
    success: true,
    message: 'If the email exists, a password reset link has been sent'
  });
}));

// POST /api/auth/reset-password/:token
router.post('/reset-password/:token', asyncHandler(async (req, res) => {
  const { token } = req.params;
  const { password } = req.body;

  if (!password || password.length < 6) {
    return res.status(400).json({
      success: false,
      message: 'Password must be at least 6 characters long'
    });
  }

  // In a real app, you'd verify the token first
  // For now, this is a placeholder
  res.json({
    success: true,
    message: 'Password reset successfully'
  });
}));

// POST /api/auth/update-password
router.post('/update-password', authMiddleware, asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  if (!currentPassword || !newPassword) {
    return res.status(400).json({
      success: false,
      message: 'Current password and new password are required'
    });
  }

  if (newPassword.length < 6) {
    return res.status(400).json({
      success: false,
      message: 'New password must be at least 6 characters long'
    });
  }

  // Get current user with password
  const user = await dbGet(
    'SELECT passwordHash FROM users WHERE id = ?',
    [req.user.id]
  );

  // Verify current password
  const isCurrentPasswordValid = await bcrypt.compare(currentPassword, user.passwordHash);
  if (!isCurrentPasswordValid) {
    return res.status(401).json({
      success: false,
      message: 'Current password is incorrect'
    });
  }

  // Hash new password
  const saltRounds = 12;
  const newPasswordHash = await bcrypt.hash(newPassword, saltRounds);

  // Update password
  await dbRun(
    'UPDATE users SET passwordHash = ? WHERE id = ?',
    [newPasswordHash, req.user.id]
  );

  res.json({
    success: true,
    message: 'Password updated successfully'
  });
}));

export default router;
