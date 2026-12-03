const router = require('express').Router();
const Membership = require('../models/Membership');
const Invitation = require('../models/Invitation');
const protect = require('../middleware/auth');
const { sha256 } = require('../utils/tokens');

const findLive = (token) =>
  Invitation.findOne({ tokenHash: sha256(token), status: 'PENDING', expiresAt: { $gt: new Date() } })
    .populate('workspace', 'name').populate('invitedBy', 'name');

// Anyone with the link can see who invited them (needed before they log in).
router.get('/:token', async (req, res, next) => {
  try {
    const inv = await findLive(req.params.token);
    if (!inv || !inv.workspace) return res.status(404).json({ message: 'This invitation is invalid or has expired' });
    res.json({
      workspaceName: inv.workspace.name, role: inv.role, email: inv.email,
      invitedBy: inv.invitedBy ? inv.invitedBy.name : 'A teammate',
    });
  } catch (e) { next(e); }
});

// Accepting requires login, and the logged-in email must match the invited email.
router.post('/:token/accept', protect, async (req, res, next) => {
  try {
    const inv = await findLive(req.params.token);
    if (!inv || !inv.workspace) return res.status(404).json({ message: 'This invitation is invalid or has expired' });
    if (inv.email !== req.user.email) {
      return res.status(403).json({ message: 'This invitation was sent to a different email address. Log in with that account.' });
    }
    const already = await Membership.exists({ workspace: inv.workspace._id, user: req.user._id });
    if (!already) await Membership.create({ workspace: inv.workspace._id, user: req.user._id, role: inv.role });
    inv.status = 'ACCEPTED'; // single use
    await inv.save();
    res.json({ workspaceId: inv.workspace._id });
  } catch (e) { next(e); }
});

module.exports = router;
