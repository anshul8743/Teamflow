const router = require('express').Router();
const crypto = require('crypto');
const mongoose = require('mongoose');
const { z } = require('zod');

const User = require('../models/User');
const Workspace = require('../models/Workspace');
const Membership = require('../models/Membership');
const Invitation = require('../models/Invitation');
const protect = require('../middleware/auth');
const validate = require('../middleware/validate');
const { requireRole } = require('../middleware/workspace');
const { RANK } = require('../utils/roles');
const { sha256 } = require('../utils/tokens');
const sendEmail = require('../utils/sendEmail');

router.use(protect);

const nameField = z.string().trim().min(2, 'Name must be at least 2 characters').max(50, 'Name is too long');
const descField = z.string().trim().max(200, 'Description is too long').default('');
const publicWs = (w) => ({ id: w._id, name: w.name, description: w.description, createdAt: w.createdAt });

// ---------- Workspaces ----------

router.get('/', async (req, res, next) => {
  try {
    const memberships = await Membership.find({ user: req.user._id }).populate('workspace');
    const workspaces = await Promise.all(
      memberships.filter((m) => m.workspace).map(async (m) => ({
        ...publicWs(m.workspace),
        role: m.role,
        memberCount: await Membership.countDocuments({ workspace: m.workspace._id }),
      }))
    );
    res.json({ workspaces });
  } catch (e) { next(e); }
});

router.post('/', validate(z.object({ name: nameField, description: descField })), async (req, res, next) => {
  try {
    const slug = req.body.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') +
      '-' + crypto.randomBytes(3).toString('hex');
    const workspace = await Workspace.create({ ...req.body, slug, owner: req.user._id });
    await Membership.create({ workspace: workspace._id, user: req.user._id, role: 'OWNER' });
    res.status(201).json({ workspace: publicWs(workspace), role: 'OWNER' });
  } catch (e) { next(e); }
});

router.get('/:id', requireRole('VIEWER'), (req, res) => {
  res.json({ workspace: publicWs(req.workspace), role: req.membership.role });
});

router.patch('/:id', requireRole('ADMIN'), validate(z.object({ name: nameField, description: descField })),
  async (req, res, next) => {
    try {
      req.workspace.name = req.body.name;
      req.workspace.description = req.body.description;
      await req.workspace.save();
      res.json({ workspace: publicWs(req.workspace) });
    } catch (e) { next(e); }
  });

router.delete('/:id', requireRole('OWNER'), async (req, res, next) => {
  try {
    await Membership.deleteMany({ workspace: req.workspace._id });
    await Invitation.deleteMany({ workspace: req.workspace._id });
    await req.workspace.deleteOne();
    res.json({ message: 'Workspace deleted' });
  } catch (e) { next(e); }
});

// ---------- Members ----------

router.get('/:id/members', requireRole('VIEWER'), async (req, res, next) => {
  try {
    const list = await Membership.find({ workspace: req.workspace._id }).populate('user', 'name email avatarUrl');
    const members = list
      .filter((m) => m.user)
      .sort((a, b) => RANK[b.role] - RANK[a.role] || a.user.name.localeCompare(b.user.name))
      .map((m) => ({
        userId: m.user._id, name: m.user.name, email: m.user.email,
        avatarUrl: m.user.avatarUrl, role: m.role, joinedAt: m.createdAt,
      }));
    res.json({ members });
  } catch (e) { next(e); }
});

// Finds the target member from :userId, or answers 404.
async function loadTarget(req, res) {
  if (!mongoose.isValidObjectId(req.params.userId)) { res.status(404).json({ message: 'Member not found' }); return null; }
  const target = await Membership.findOne({ workspace: req.workspace._id, user: req.params.userId });
  if (!target) res.status(404).json({ message: 'Member not found' });
  return target;
}

// Change a role.
// Rules: you can only change people ranked BELOW you, and only to roles BELOW yours.
// Only the Owner can hand over ownership (the old Owner becomes Admin), so a workspace always has exactly one Owner.
router.patch('/:id/members/:userId', requireRole('ADMIN'),
  validate(z.object({ role: z.enum(['OWNER', 'ADMIN', 'MEMBER', 'VIEWER'], { message: 'Invalid role' }) })),
  async (req, res, next) => {
    try {
      const target = await loadTarget(req, res);
      if (!target) return;
      const actorRole = req.membership.role;
      const { role } = req.body;

      if (target.user.equals(req.user._id)) return res.status(400).json({ message: 'You cannot change your own role' });

      if (role === 'OWNER') {
        if (actorRole !== 'OWNER') return res.status(403).json({ message: 'Only the owner can transfer ownership' });
        target.role = 'OWNER';
        req.membership.role = 'ADMIN';
        req.workspace.owner = target.user;
        await Promise.all([target.save(), req.membership.save(), req.workspace.save()]);
        return res.json({ message: 'Ownership transferred' });
      }

      if (RANK[target.role] >= RANK[actorRole]) {
        return res.status(403).json({ message: 'You can only change the role of people ranked below you' });
      }
      if (RANK[role] >= RANK[actorRole]) {
        return res.status(403).json({ message: 'You can only assign roles below your own' });
      }
      target.role = role;
      await target.save();
      res.json({ message: 'Role updated' });
    } catch (e) { next(e); }
  });

// Remove a member. Admins/Owner can remove people ranked below them; anyone (except the Owner) can remove themselves = leave.
router.delete('/:id/members/:userId', requireRole('VIEWER'), async (req, res, next) => {
  try {
    const target = await loadTarget(req, res);
    if (!target) return;
    const actorRole = req.membership.role;

    if (target.user.equals(req.user._id)) {
      if (actorRole === 'OWNER') {
        return res.status(400).json({ message: 'The owner cannot leave. Transfer ownership or delete the workspace.' });
      }
      await target.deleteOne();
      return res.json({ message: 'You left the workspace' });
    }

    if (RANK[actorRole] < RANK.ADMIN) return res.status(403).json({ message: 'You do not have permission to do that' });
    if (RANK[target.role] >= RANK[actorRole]) {
      return res.status(403).json({ message: 'You can only remove people ranked below you' });
    }
    await target.deleteOne();
    res.json({ message: 'Member removed' });
  } catch (e) { next(e); }
});

// ---------- Invitations ----------

router.get('/:id/invitations', requireRole('ADMIN'), async (req, res, next) => {
  try {
    const list = await Invitation.find({ workspace: req.workspace._id, status: 'PENDING', expiresAt: { $gt: new Date() } })
      .sort({ createdAt: -1 });
    res.json({ invitations: list.map((i) => ({ id: i._id, email: i.email, role: i.role, expiresAt: i.expiresAt })) });
  } catch (e) { next(e); }
});

router.post('/:id/invitations', requireRole('ADMIN'),
  validate(z.object({
    email: z.string().trim().toLowerCase().email('Enter a valid email address'),
    role: z.enum(['ADMIN', 'MEMBER', 'VIEWER'], { message: 'Invalid role' }),
  })),
  async (req, res, next) => {
    try {
      const { email, role } = req.body;
      if (RANK[role] >= RANK[req.membership.role]) {
        return res.status(403).json({ message: 'You can only invite people to roles below your own' });
      }

      const existingUser = await User.findOne({ email });
      if (existingUser && (await Membership.exists({ workspace: req.workspace._id, user: existingUser._id }))) {
        return res.status(409).json({ message: 'That person is already a member' });
      }

      // One live invite per email: a new invite replaces the old one.
      await Invitation.deleteMany({ workspace: req.workspace._id, email, status: 'PENDING' });

      const raw = crypto.randomBytes(32).toString('hex');
      await Invitation.create({
        workspace: req.workspace._id, email, role, invitedBy: req.user._id,
        tokenHash: sha256(raw), expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      });

      const link = `${process.env.CLIENT_URL}/accept-invite.html?token=${raw}`;
      await sendEmail({
        to: email,
        subject: `${req.user.name} invited you to ${req.workspace.name} on TeamFlow`,
        text: `${req.user.name} invited you to join "${req.workspace.name}" as ${role}. Accept (valid 7 days): ${link}`,
        html: `<p>${req.user.name} invited you to join <b>${req.workspace.name}</b> as ${role}.</p><p><a href="${link}">Accept invitation</a> (valid for 7 days)</p>`,
      });
      res.status(201).json({ message: `Invitation sent to ${email}` });
    } catch (e) { next(e); }
  });

router.delete('/:id/invitations/:invId', requireRole('ADMIN'), async (req, res, next) => {
  try {
    if (!mongoose.isValidObjectId(req.params.invId)) return res.status(404).json({ message: 'Invitation not found' });
    const inv = await Invitation.findOneAndDelete({ _id: req.params.invId, workspace: req.workspace._id });
    if (!inv) return res.status(404).json({ message: 'Invitation not found' });
    res.json({ message: 'Invitation cancelled' });
  } catch (e) { next(e); }
});

module.exports = router;
