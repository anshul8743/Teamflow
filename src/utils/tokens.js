const jwt = require('jsonwebtoken');
const crypto = require('crypto');

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

const signAccessToken = (userId) =>
  jwt.sign({ sub: userId }, process.env.JWT_ACCESS_SECRET, { expiresIn: '15m' });

const signRefreshToken = (userId) =>
  jwt.sign({ sub: userId, jti: crypto.randomUUID() }, process.env.JWT_REFRESH_SECRET, { expiresIn: '7d' });

const cookieBase = () => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
});

function setAuthCookies(res, accessToken, refreshToken) {
  res.cookie('accessToken', accessToken, { ...cookieBase(), maxAge: 15 * 60 * 1000 });
  res.cookie('refreshToken', refreshToken, { ...cookieBase(), maxAge: 7 * 24 * 60 * 60 * 1000, path: '/api/auth' });
}

function clearAuthCookies(res) {
  res.clearCookie('accessToken', cookieBase());
  res.clearCookie('refreshToken', { ...cookieBase(), path: '/api/auth' });
}

module.exports = { sha256, signAccessToken, signRefreshToken, setAuthCookies, clearAuthCookies };
