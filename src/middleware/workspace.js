const mongoose = require('mongoose');
const Workspace = require('../models/Workspace');
const Membership = require('../models/Membership');
const { RANK } = require('../utils/roles');

// requireRole('ADMIN') = "the logged-in user must be at least an ADMIN of the workspace in :id".
// This runs on the SERVER, so hiding buttons in the UI is never the only protection.
const requireRole = (minRole = 'VIEWER') => async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return res.status(404).json({ message: 'Workspace not found' });

    const membership = await Membership.findOne({ workspace: id, user: req.user._id });
    // Non-members get 404 (not 403) so outsiders can't discover which workspaces exist.
    if (!membership) return res.status(404).json({ message: 'Workspace not found' });
    if (RANK[membership.role] < RANK[minRole]) {
      return res.status(403).json({ message: 'You do not have permission to do that' });
    }

    const workspace = await Workspace.findById(id);
    if (!workspace) return res.status(404).json({ message: 'Workspace not found' });

    req.workspace = workspace;
    req.membership = membership;
    next();
  } catch (e) { next(e); }
};

module.exports = { requireRole };
