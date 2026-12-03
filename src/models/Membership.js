const mongoose = require('mongoose');

// One document = "this user belongs to this workspace with this role".
// A user can be in many workspaces with a different role in each.
const membershipSchema = new mongoose.Schema(
  {
    workspace: { type: mongoose.Schema.Types.ObjectId, ref: 'Workspace', required: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    role: { type: String, enum: ['OWNER', 'ADMIN', 'MEMBER', 'VIEWER'], required: true },
  },
  { timestamps: true }
);

membershipSchema.index({ workspace: 1, user: 1 }, { unique: true }); // no duplicate memberships

module.exports = mongoose.model('Membership', membershipSchema);
