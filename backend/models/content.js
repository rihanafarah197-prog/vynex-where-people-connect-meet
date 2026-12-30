import mongoose from 'mongoose';

const author = { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true };

const messageSchema = new mongoose.Schema(
  {
    text: { type: String, required: true, trim: true, maxlength: 2000 },
    channel: { type: String, default: '#general', trim: true, maxlength: 60 },
    conversationType: { type: String, enum: ['group', 'direct'], default: 'group' },
    recipientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    organizationDomain: { type: String, lowercase: true, trim: true, default: '' },
    author
  },
  { timestamps: true }
);
messageSchema.index({ createdAt: -1 });
messageSchema.index({ channel: 1, createdAt: -1 });
messageSchema.index({ author: 1, createdAt: -1 });
messageSchema.index({ organizationDomain: 1, conversationType: 1, createdAt: -1 });
messageSchema.index({ recipientId: 1, author: 1, createdAt: -1 });

const taskSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    done: { type: Boolean, default: false },
    organizationDomain: { type: String, lowercase: true, trim: true, default: '' },
    author
  },
  { timestamps: true }
);
taskSchema.index({ done: 1, createdAt: -1 });
taskSchema.index({ author: 1, createdAt: -1 });

const fileSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, maxlength: 200 },
    size: Number,
    data: { type: Buffer, select: false },
    organizationDomain: { type: String, lowercase: true, trim: true, default: '' },
    author
  },
  { timestamps: true }
);
fileSchema.index({ createdAt: -1 });
fileSchema.index({ author: 1, createdAt: -1 });
fileSchema.index({ organizationDomain: 1, createdAt: -1 });

export const Message = mongoose.model('Message', messageSchema);
export const Task = mongoose.model('Task', taskSchema);
export const File = mongoose.model('File', fileSchema);
