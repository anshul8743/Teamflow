const router = require('express').Router();
const bcrypt = require('bcryptjs');
const fs = require('fs');
const path = require('path');
const { z } = require('zod');

const User = require('../models/User');
const protect = require('../middleware/auth');
const validate = require('../middleware/validate');
const upload = require('../middleware/upload');

router.use(protect);

router.get('/me', (req, res) => res.json({ user: req.user.toPublic() }));

router.patch('/me',
  validate(z.object({
    name: z.string().trim().min(2, 'Name is too short').max(60),
    email: z.string().trim().toLowerCase().email('Enter a valid email address'),
  })),
  async (req, res, next) => {
    try {
      const taken = await User.findOne({ email: req.body.email, _id: { $ne: req.user._id } });
      if (taken) return res.status(409).json({ message: 'That email is already in use' });
      req.user.name = req.body.name;
      req.user.email = req.body.email;
      await req.user.save();
      res.json({ user: req.user.toPublic() });
    } catch (e) { next(e); }
  });

router.patch('/me/password',
  validate(z.object({
    currentPassword: z.string().min(1, 'Enter your current password'),
    newPassword: z.string().min(8, 'New password must be at least 8 characters').max(72),
  })),
  async (req, res, next) => {
    try {
      const user = await User.findById(req.user._id).select('+passwordHash');
      if (!(await bcrypt.compare(req.body.currentPassword, user.passwordHash))) {
        return res.status(400).json({ message: 'Current password is incorrect' });
      }
      user.passwordHash = await bcrypt.hash(req.body.newPassword, 12);
      await user.save();
      res.json({ message: 'Password changed' });
    } catch (e) { next(e); }
  });

router.post('/me/avatar', upload.single('avatar'), async (req, res, next) => {
  try {
    if (!req.file) return res.status(400).json({ message: 'Choose an image to upload' });
    if (req.user.avatarUrl) { // delete the previous picture
      fs.unlink(path.join(__dirname, '..', '..', req.user.avatarUrl), () => {});
    }
    req.user.avatarUrl = `/uploads/${req.file.filename}`;
    await req.user.save();
    res.json({ user: req.user.toPublic() });
  } catch (e) { next(e); }
});

module.exports = router;
