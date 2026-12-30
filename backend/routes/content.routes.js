import express, { Router } from 'express';
import mongoose from 'mongoose';
import requireAuth from '../middleware/requireAuth.js';
import { Message, Task, File } from '../models/content.js';

const router = Router();
router.use(requireAuth);
const wrap = (fn) => (req, res, next) => fn(req, res).catch(next);
const fail = (res, code, message) => res.status(code).json({ message });
const mine = (item, req) => String(item.author) === req.auth.sub || req.auth.role === 'admin';

function orgFilter(req) {
  if (!req.auth.organizationDomain) return {};
  // Keep legacy records without organizationDomain accessible safely
  return { $or: [{ organizationDomain: req.auth.organizationDomain }, { organizationDomain: '' }, { organizationDomain: { $exists: false } }] };
}

// Messages supporting both Group Chat and 1-on-1 Direct Chat (org-scoped)
router.get('/messages', wrap(async (req, res) => {
  const type = req.query.conversationType === 'direct' ? 'direct' : req.query.conversationType === 'group' ? 'group' : null;
  const peerId = String(req.query.peerId || '').trim();
  const base = orgFilter(req);

  let filter = base;
  if (type === 'direct' && mongoose.isValidObjectId(peerId)) {
    filter = {
      ...base,
      conversationType: 'direct',
      $and: [
        {
          $or: [
            { author: req.auth.sub, recipientId: peerId },
            { author: peerId, recipientId: req.auth.sub }
          ]
        }
      ]
    };
  } else if (type === 'group') {
    filter = { ...base, $and: [{ $or: [{ conversationType: 'group' }, { conversationType: { $exists: false } }] }] };
    if (req.query.channel) filter.channel = String(req.query.channel).trim();
  }

  const items = await Message.find(filter)
    .sort({ createdAt: -1 })
    .limit(200)
    .populate('author', 'firstName lastName email organizationDomain')
    .populate('recipientId', 'firstName lastName email')
    .lean();
  res.json({ items });
}));

router.post('/messages', wrap(async (req, res) => {
  const text = String(req.body.text || '').trim();
  if (!text || text.length > 2000) return fail(res, 400, 'Write 1 to 2000 characters.');

  const isDirect = req.body.conversationType === 'direct' && mongoose.isValidObjectId(req.body.recipientId);
  const channel = isDirect ? 'DM' : String(req.body.channel || '#general').trim().slice(0, 60) || '#general';

  const msg = await Message.create({
    text,
    channel,
    conversationType: isDirect ? 'direct' : 'group',
    recipientId: isDirect ? req.body.recipientId : null,
    organizationDomain: req.auth.organizationDomain || '',
    author: req.auth.sub
  });
  res.status(201).json({ item: msg });
}));

for (const [path, Model] of [['tasks', Task], ['files', File]]) {
  router.get(`/${path}`, wrap(async (req, res) => {
    const items = await Model.find(orgFilter(req))
      .sort({ createdAt: -1 })
      .limit(200)
      .populate('author', 'firstName lastName email')
      .lean();
    res.json({ items });
  }));
}

for (const [path, Model] of [['messages', Message], ['tasks', Task], ['files', File]]) {
  router.delete(`/${path}/:id`, wrap(async (req, res) => {
    const item = await Model.findById(req.params.id);
    if (!item) return fail(res, 404, 'Not found.');
    if (!mine(item, req)) return fail(res, 403, 'You can only delete your own items.');
    await item.deleteOne();
    res.json({ message: 'Deleted.' });
  }));
}

router.post('/tasks', wrap(async (req, res) => {
  const title = String(req.body.title || '').trim();
  if (!title || title.length > 200) return fail(res, 400, 'Write 1 to 200 characters.');
  await Task.create({ title, organizationDomain: req.auth.organizationDomain || '', author: req.auth.sub });
  res.status(201).json({});
}));

router.patch('/tasks/:id', wrap(async (req, res) => {
  await Task.findByIdAndUpdate(req.params.id, { done: req.body.done === true });
  res.json({});
}));

router.post('/files', express.raw({ type: 'application/octet-stream', limit: '5mb' }), wrap(async (req, res) => {
  const name = String(req.query.name || '').trim().slice(0, 200);
  if (!name || !Buffer.isBuffer(req.body) || !req.body.length) return fail(res, 400, 'Choose a file that is not empty.');
  await File.create({
    name,
    size: req.body.length,
    data: req.body,
    organizationDomain: req.auth.organizationDomain || '',
    author: req.auth.sub
  });
  res.status(201).json({});
}));

router.get('/files/:id/download', wrap(async (req, res) => {
  const file = await File.findById(req.params.id).select('+data');
  if (!file) return fail(res, 404, 'File not found.');
  res.attachment(file.name).type('application/octet-stream').send(file.data);
}));

export default router;
