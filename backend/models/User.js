
import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
  firstName: { type: String, trim: true, maxlength: 80 },
  lastName: { type: String, trim: true, maxlength: 80 },
  email: {
    type: String,
    required: true,
    unique: true,
    lowercase: true, 
    trim: true
  },
  passwordHash: { type: String, required: true, select: false },
  tempPasswordHash: { type: String, default: null, select: false },
  tempPasswordIssuedAt: { type: Date, default: null },
  tempPasswordExpires: { type: Date, default: null },
  tempPasswordLocked: { type: Boolean, default: false },
  mustChangePassword: { type: Boolean, default: false },
  permanentPasswordSetAt: { type: Date, default: null },
  organizationId: { type: mongoose.Schema.Types.ObjectId, ref: 'Organization', default: null },
  organizationDomain: { type: String, lowercase: true, trim: true, default: '' },
  role: { type: String, enum: ['member', 'admin'], default: 'member' },
  roles: {
    type: [String],
    enum: ['employee', 'channel_owner', 'team_owner', 'manager', 'hr', 'admin', 'it_security'],
    default: ['employee']
  },
  employeeId: { type: String, trim: true, maxlength: 32, default: '' },
  department: { type: String, trim: true, maxlength: 80, default: 'General' },
  jobTitle: { type: String, trim: true, maxlength: 80, default: '' },
  location: { type: String, trim: true, maxlength: 80, default: '' },
  isActive: { type: Boolean, default: true },
  lastActiveAt: { type: Date, default: Date.now },
  deactivatedAt: { type: Date, default: null },
  deactivationReason: { type: String, trim: true, maxlength: 300, default: '' }
}, {
  collection: 'Users',
  timestamps: true
});

userSchema.index({ isActive: 1, role: 1 });
userSchema.index({ department: 1, isActive: 1 });
userSchema.index({ organizationDomain: 1, isActive: 1 });
userSchema.index({ organizationId: 1, isActive: 1 });

const User = mongoose.model('User', userSchema);

export default User;
