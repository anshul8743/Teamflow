const router = require('express').Router();
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const rateLimit = require('express-rate-limit');
const { z } = require('zod');

const User = require('../models/User');
const validate = require('../middleware/validate');
const sendEmail = require('../utils/sendEmail');
const { sha256, signAccessToken, signRefreshToken, setAuthCookies, clearAuthCookies } = require('../utils/tokens');

const limiter = (max) =>
  rateLimit({ windowMs: 15 * 60 * 1000, max, standardHeaders: true, legacyHeaders: false,
    message: { message: 'Too many attempts. Try again in 15 minutes.' } });

const email = z.string().trim().toLowerCase().email('Enter a valid email address');
const password = z.string().min(8, 'Password must be at least 8 characters').max(72);

async function startSession(res, user) {
  const refreshToken = signRefreshToken(user._id);
  user.refreshTokenHash = sha256(refreshToken);
  await user.save();
  setAuthCookies(res, signAccessToken(user._id), refreshToken);
}

router.post('/register', limiter(20),
  validate(z.object({ name: z.string().trim().min(2, 'Name is too short').max(60), email, password })),
  async (req, res, next) => {
    try {
      const { name, email, password } = req.body;
      if (await User.findOne({ email })) return res.status(409).json({ message: 'That email is already registered' });
      const user = await User.create({ name, email, passwordHash: await bcrypt.hash(password, 12) });
      await startSession(res, user);
      res.status(201).json({ user: user.toPublic() });
    } catch (e) { next(e); }
  });

router.post('/login', limiter(10),
  validate(z.object({ email, password: z.string().min(1, 'Enter your password') })),
  async (req, res, next) => {
    try {
      const user = await User.findOne({ email: req.body.email }).select('+passwordHash +refreshTokenHash');
      const ok = user && (await bcrypt.compare(req.body.password, user.passwordHash));
      if (!ok) return res.status(401).json({ message: 'Incorrect email or password' });
      await startSession(res, user);
      res.json({ user: user.toPublic() });
    } catch (e) { next(e); }
  });

// Rotates the refresh token and issues a new access token.
router.post('/refresh', async (req, res) => {
  try {
    const token = req.cookies.refreshToken;
    if (!token) return res.status(401).json({ message: 'No refresh token' });
    const payload = jwt.verify(token, process.env.JWT_REFRESH_SECRET);
    const user = await User.findById(payload.sub).select('+refreshTokenHash');
    if (!user || user.refreshTokenHash !== sha256(token)) {
      if (user) { user.refreshTokenHash = undefined; await user.save(); } // reuse detected: kill the session
      clearAuthCookies(res);
      return res.status(401).json({ message: 'Session expired. Please log in again.' });
    }
    await startSession(res, user);
    res.json({ ok: true });
  } catch {
    clearAuthCookies(res);
    res.status(401).json({ message: 'Session expired. Please log in again.' });
  }
});

router.post('/logout', async (req, res) => {
  try {
    const token = req.cookies.refreshToken;
    if (token) {
      const { sub } = jwt.decode(token) || {};
      if (sub) await User.updateOne({ _id: sub }, { $unset: { refreshTokenHash: 1 } });
    }
  } catch { /* ignore */ }
  clearAuthCookies(res);
  res.json({ message: 'Logged out' });
});

router.post('/forgot-password', limiter(5), validate(z.object({ email })), async (req, res, next) => {
  try {
    // Same response whether or not the account exists, so emails can't be enumerated.
    const generic = { message: 'If that email is registered, a reset link is on its way.' };
    const user = await User.findOne({ email: req.body.email }).select('+resetTokenHash +resetTokenExpires');
    if (!user) return res.json(generic);

    const raw = crypto.randomBytes(32).toString('hex');
    user.resetTokenHash = sha256(raw);
    user.resetTokenExpires = new Date(Date.now() + 15 * 60 * 1000);
    await user.save();

    const link = `${process.env.CLIENT_URL}/reset.html?token=${raw}`;
    await sendEmail({
      to: user.email,
      subject: 'Reset your TeamFlow password',
      text: `Reset your password (valid for 15 minutes): ${link}`,
      html: `<p>Hi ${user.name},</p><p><a href="${link}">Reset your password</a>. This link expires in 15 minutes.</p>`,
    });
    res.json(generic);
  } catch (e) { next(e); }
});

router.post('/reset-password', limiter(10),
  validate(z.object({ token: z.string().min(10, 'Invalid reset link'), password })),
  async (req, res, next) => {
    try {
      const user = await User.findOne({
        resetTokenHash: sha256(req.body.token),
        resetTokenExpires: { $gt: new Date() },
      }).select('+resetTokenHash +resetTokenExpires +refreshTokenHash +passwordHash');
      if (!user) return res.status(400).json({ message: 'This reset link is invalid or has expired' });

      user.passwordHash = await bcrypt.hash(req.body.password, 12);
      user.resetTokenHash = undefined;       // single use
      user.resetTokenExpires = undefined;
      user.refreshTokenHash = undefined;     // sign out every device
      await user.save();
      res.json({ message: 'Password updated. You can log in now.' });
    } catch (e) { next(e); }
  });

module.exports = router;
