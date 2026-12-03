const jwt = require('jsonwebtoken');
const User = require('../models/User');

// Protects a route: requires a valid access-token cookie.
module.exports = async function protect(req, res, next) {
  try {
    const token = req.cookies.accessToken;
    if (!token) return res.status(401).json({ message: 'Not authenticated' });
    const payload = jwt.verify(token, process.env.JWT_ACCESS_SECRET);
    const user = await User.findById(payload.sub);
    if (!user) return res.status(401).json({ message: 'User no longer exists' });
    req.user = user;
    next();
  } catch {
    res.status(401).json({ message: 'Session expired' });
  }
};
