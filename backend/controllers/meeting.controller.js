import mongoose from 'mongoose';
import Meeting, {
  MAX_CHAT_MESSAGES,
  MAX_NOTES,
  createMeetingSlug,
  pickTone
} from '../models/Meeting.js';
import { Message, Task } from '../models/content.js';
import User from '../models/User.js';
import Notification, { createNotificationsSafe } from '../models/Notification.js';
import { sendMeetingInviteEmail } from '../utils/sendEmail.js';

function getFrontendBase() {
  return (process.env.FRONTEND_URL || process.env.CLIENT_URL || 'http://localhost:5173')
    .split(',')[0]
    .trim();
}

function buildJoinPath(slug) {
  return `/meetings/${slug}`;
}

function formatWhen(date, status) {
  if (status === 'live') return 'Live now';
  if (!date) return 'Scheduled';
  return new Date(date).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  });
}

function pushActivity(meeting, type, message, actorName = 'System') {
  meeting.activity = meeting.activity || [];
  meeting.activity.push({ type, message: message.slice(0, 240), actorName, createdAt: new Date() });
  if (meeting.activity.length > 100) {
    meeting.activity = meeting.activity.slice(-100);
  }
}

async function notifyMeetingUsers({ meeting, recipients, type, title, message, dedupePrefix = '', sendEmails = false, emailHeading = '' }) {
  const uniqueMap = new Map();
  for (const r of recipients || []) {
    const idStr = String(r.userId || r._id || r.id || '');
    if (!idStr) continue;
    uniqueMap.set(idStr, { userId: idStr, email: r.email || '' });
  }
  const unique = [...uniqueMap.values()];
  if (!unique.length) return;

  const joinUrl = buildJoinPath(meeting.slug);
  const fullJoinUrl = `${getFrontendBase()}${joinUrl}`;
  const docs = unique.map((u) => ({
    recipientId: u.userId,
    type,
    title: title.slice(0, 140),
    message: message.slice(0, 400),
    meetingSlug: meeting.slug,
    meetingTitle: meeting.title,
    hostName: meeting.hostName,
    scheduledFor: meeting.scheduledFor || meeting.startedAt || new Date(),
    joinUrl,
    read: false,
    dedupeKey: dedupePrefix ? `${dedupePrefix}:${meeting.slug}:${u.userId}` : undefined
  }));

  await createNotificationsSafe(docs);

  if (sendEmails) {
    const scheduledText = formatWhen(meeting.scheduledFor, meeting.status);
    for (const u of unique) {
      if (!u.email) continue;
      sendMeetingInviteEmail({
        to: u.email,
        meetingTitle: meeting.title,
        hostName: meeting.hostName,
        scheduledText,
        joinUrl: fullJoinUrl,
        heading: emailHeading || title
      }).catch((err) => console.error('Meeting invite email failed:', err.message));
    }
  }
}

function getDisplayName(user) {
  if (!user) return 'Team member';
  return `${user.firstName || ''} ${user.lastName || ''}`.trim() || user.email || 'Team member';
}

function getInitials(user) {
  if (user?.lastName) {
    return `${user.firstName?.[0] || 'V'}${user.lastName[0]}`.toUpperCase();
  }
  return (user?.firstName || user?.email || 'VX').slice(0, 2).toUpperCase();
}

function formatClock(date = new Date()) {
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function isHostOrAdmin(meeting, req) {
  return String(meeting.hostId) === String(req.auth.sub) || req.auth.role === 'admin';
}

function normalizeChannel(channel = '#general') {
  const cleaned = String(channel || '#general')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9#-]/g, '');
  if (!cleaned) return '#general';
  return cleaned.startsWith('#') ? cleaned.slice(0, 60) : `#${cleaned}`.slice(0, 60);
}

export function serializeMeetingSummary(meeting, viewerId = '') {
  const obj = typeof meeting.toObject === 'function' ? meeting.toObject() : meeting;
  const participants = obj.participants || [];
  const lobby = obj.lobby || [];
  const invitedUsers = obj.invitedUsers || [];
  const raisedHands = participants.filter((p) => p.handRaised);
  const viewerIdStr = String(viewerId || '');
  const isParticipant = Boolean(viewerIdStr && participants.some((p) => String(p.userId) === viewerIdStr));
  const isInvited = Boolean(viewerIdStr && invitedUsers.some((i) => String(i.userId) === viewerIdStr));
  const lobbyEntry = viewerIdStr ? lobby.find((l) => String(l.userId) === viewerIdStr) : null;

  let accessState = 'not-joined';
  if (isParticipant) accessState = 'admitted';
  else if (lobbyEntry?.status === 'pending') accessState = 'pending';
  else if (lobbyEntry?.status === 'denied') accessState = 'denied';

  return {
    slug: obj.slug,
    title: obj.title,
    description: obj.description || '',
    channel: obj.channel,
    hostId: String(obj.hostId),
    hostName: obj.hostName,
    status: obj.status,
    live: obj.status === 'live',
    requiresApproval: Boolean(obj.requiresApproval),
    recording: Boolean(obj.recording),
    recordingStartedBy: obj.recordingStartedBy || '',
    recordingsCount: (obj.recordings || []).length,
    scheduledFor: obj.scheduledFor,
    startedAt: obj.startedAt,
    endedAt: obj.endedAt,
    maxParticipants: obj.maxParticipants || 500,
    participantCount: participants.length,
    invitedCount: invitedUsers.length,
    isInvited,
    waitingCount: lobby.filter((l) => l.status === 'pending').length,
    raisedHandsCount: raisedHands.length,
    raisedHandNames: raisedHands.map((p) => p.name),
    isHost: Boolean(viewerIdStr && String(obj.hostId) === viewerIdStr),
    accessState
  };
}

export function serializeMeetingFull(meeting, req) {
  const obj = typeof meeting.toObject === 'function' ? meeting.toObject() : meeting;
  const viewerId = String(req.auth.sub);
  const summary = serializeMeetingSummary(obj, viewerId);
  const canManage = isHostOrAdmin(obj, req);
  const canSeeRoom = summary.accessState === 'admitted';

  if (!canSeeRoom) {
    return {
      ...summary,
      participants: [],
      invitedUsers: canManage
        ? (obj.invitedUsers || []).map((i) => ({ ...i, userId: String(i.userId) }))
        : [],
      lobby: canManage ? (obj.lobby || []).filter((l) => l.status === 'pending') : [],
      notes: [],
      chat: [],
      captionSpeaker: '',
      captionText: ''
    };
  }

  const participants = (obj.participants || []).map((p) => ({
    ...p,
    id: String(p.userId),
    userId: String(p.userId),
    isSelf: String(p.userId) === viewerId
  }));

  return {
    ...summary,
    captionSpeaker: obj.captionSpeaker || '',
    captionText: obj.captionText || '',
    participants,
    invitedUsers: (obj.invitedUsers || []).map((i) => ({ ...i, userId: String(i.userId) })),
    lobby: canManage
      ? (obj.lobby || [])
          .filter((l) => l.status === 'pending')
          .map((l) => ({ ...l, userId: String(l.userId) }))
      : [],
    notes: (obj.notes || []).slice(-MAX_NOTES),
    chat: (obj.chat || []).slice(-100),
    recordings: obj.recordings || [],
    activity: (obj.activity || []).slice(-30)
  };
}

export async function listMemberDirectory(req, res) {
  const search = String(req.query.search || '').trim();
  const filter = { isActive: true };
  if (req.auth.organizationDomain) {
    filter.$and = [
      {
        $or: [
          { organizationDomain: req.auth.organizationDomain },
          { organizationDomain: '' },
          { organizationDomain: { $exists: false } }
        ]
      }
    ];
  }
  if (search) {
    const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ firstName: rx }, { lastName: rx }, { email: rx }, { department: rx }];
  }

  const users = await User.find(filter)
    .select('firstName lastName email department jobTitle role')
    .sort({ firstName: 1, lastName: 1 })
    .limit(50)
    .lean();

  res.json({
    members: users.map((u) => ({
      id: String(u._id),
      userId: String(u._id),
      name: getDisplayName(u),
      email: u.email,
      department: u.department || 'General',
      jobTitle: u.jobTitle || '',
      initials: getInitials(u),
      tone: pickTone(u._id),
      isSelf: String(u._id) === String(req.auth.sub)
    }))
  });
}

export async function listMeetings(req, res) {
  const limit = Math.min(Math.max(Number(req.query.limit) || 20, 1), 100);
  const includeEnded = req.query.includeEnded === 'true';
  const filter = includeEnded ? {} : { status: { $in: ['live', 'scheduled'] } };
  if (req.auth.organizationDomain) {
    filter.$or = [
      { organizationDomain: req.auth.organizationDomain },
      { organizationDomain: '' },
      { organizationDomain: { $exists: false } }
    ];
  }

  const meetings = await Meeting.find(filter)
    .select(
      'slug title description channel hostId hostName status requiresApproval recording scheduledFor startedAt endedAt maxParticipants participants lobby invitedUsers createdAt'
    )
    .sort({ status: 1, scheduledFor: 1, createdAt: -1 })
    .limit(limit)
    .lean();

  res.json({
    meetings: meetings.map((m) => serializeMeetingSummary(m, req.auth.sub))
  });
}

export async function createMeeting(req, res) {
  const title = String(req.body?.title || '').trim();
  if (!title || title.length > 120) {
    return res.status(400).json({ message: 'Enter a meeting title between 1 and 120 characters.' });
  }

  const user = await User.findById(req.auth.sub).select('firstName lastName email').lean();
  if (!user) return res.status(404).json({ message: 'User not found.' });

  const description = String(req.body?.description || '').trim().slice(0, 300);
  const channel = normalizeChannel(req.body?.channel);
  const isScheduled = req.body?.status === 'scheduled';
  const requiresApproval = req.body?.requiresApproval !== false;
  const maxParticipants = Math.min(Math.max(Number(req.body?.maxParticipants) || 500, 2), 10000);

  let scheduledFor = new Date();
  if (isScheduled && req.body?.scheduledFor) {
    const parsed = new Date(req.body.scheduledFor);
    if (!Number.isNaN(parsed.getTime())) scheduledFor = parsed;
  }

  // Optional manually invited members at creation time
  const rawInviteIds = Array.isArray(req.body?.invitedUserIds)
    ? [...new Set(req.body.invitedUserIds.filter((id) => mongoose.isValidObjectId(id) && String(id) !== String(req.auth.sub)))]
    : [];
  let invitedUsers = [];
  if (rawInviteIds.length) {
    const invitees = await User.find({ _id: { $in: rawInviteIds }, isActive: true })
      .select('firstName lastName email')
      .lean();
    invitedUsers = invitees.map((u) => ({
      userId: u._id,
      name: getDisplayName(u),
      email: u.email,
      initials: getInitials(u),
      tone: pickTone(u._id),
      invitedBy: req.auth.sub,
      invitedAt: new Date()
    }));
  }

  const meeting = await Meeting.create({
    slug: createMeetingSlug(title),
    title,
    description,
    channel,
    hostId: req.auth.sub,
    hostName: getDisplayName(user),
    organizationId: req.auth.organizationId || null,
    organizationDomain: req.auth.organizationDomain || '',
    meetingType: req.body?.meetingType === 'one-on-one' || invitedUsers.length === 1 ? 'one-on-one' : 'group',
    status: isScheduled ? 'scheduled' : 'live',
    requiresApproval,
    recording: false, // Recording must NEVER start automatically
    recordingStartedBy: '',
    recordings: [],
    activity: [
      {
        type: 'created',
        message: `${getDisplayName(user)} created this ${isScheduled ? 'scheduled' : 'live'} meeting.`,
        actorName: getDisplayName(user),
        createdAt: new Date()
      }
    ],
    scheduledFor,
    startedAt: isScheduled ? null : new Date(),
    maxParticipants,
    participants: [],
    lobby: [],
    invitedUsers,
    notes: [],
    chat: []
  });

  if (invitedUsers.length) {
    await notifyMeetingUsers({
      meeting,
      recipients: invitedUsers,
      type: 'meeting_invite',
      title: `Meeting invite: ${meeting.title}`,
      message: `${meeting.hostName} invited you to "${meeting.title}" (${formatWhen(meeting.scheduledFor, meeting.status)}).`,
      dedupePrefix: 'invite',
      sendEmails: true,
      emailHeading: `You were invited by ${meeting.hostName}`
    });
  }

  res.status(201).json({ meeting: serializeMeetingFull(meeting, req) });
}

export async function updateMeeting(req, res) {
  const slug = String(req.params.slug || '').trim().toLowerCase();
  const meeting = await Meeting.findOne({ slug });
  if (!meeting) return res.status(404).json({ message: 'Meeting not found.' });
  if (!isHostOrAdmin(meeting, req)) {
    return res.status(403).json({ message: 'Only the host or admin can update this meeting.' });
  }
  if (meeting.status === 'ended' || meeting.status === 'cancelled') {
    return res.status(409).json({ message: 'Cannot update an ended or cancelled meeting.' });
  }

  const changed = [];
  if (typeof req.body?.title === 'string' && req.body.title.trim()) {
    meeting.title = req.body.title.trim().slice(0, 120);
    changed.push('title');
  }
  if (typeof req.body?.description === 'string') {
    meeting.description = req.body.description.trim().slice(0, 300);
    changed.push('details');
  }
  if (typeof req.body?.channel === 'string' && req.body.channel.trim()) {
    meeting.channel = normalizeChannel(req.body.channel);
    changed.push('channel');
  }
  if (req.body?.scheduledFor) {
    const parsed = new Date(req.body.scheduledFor);
    if (!Number.isNaN(parsed.getTime())) {
      meeting.scheduledFor = parsed;
      changed.push('schedule');
    }
  }
  if (typeof req.body?.requiresApproval === 'boolean') {
    meeting.requiresApproval = req.body.requiresApproval;
    changed.push('lobby policy');
  }

  if (changed.length) {
    pushActivity(meeting, 'updated', `Meeting updated (${changed.join(', ')}).`, meeting.hostName);
    await meeting.save();
    await notifyMeetingUsers({
      meeting,
      recipients: [...(meeting.invitedUsers || []), ...(meeting.participants || [])].filter(
        (u) => String(u.userId) !== String(req.auth.sub)
      ),
      type: 'meeting_updated',
      title: `Meeting updated: ${meeting.title}`,
      message: `${meeting.hostName} updated "${meeting.title}" (${changed.join(', ')}). New time: ${formatWhen(meeting.scheduledFor, meeting.status)}.`,
      sendEmails: changed.includes('schedule'),
      emailHeading: `Meeting updated by ${meeting.hostName}`
    });
  }

  res.json({ meeting: serializeMeetingFull(meeting, req), message: 'Meeting updated and participants notified.' });
}

export async function cancelMeeting(req, res) {
  const slug = String(req.params.slug || '').trim().toLowerCase();
  const meeting = await Meeting.findOne({ slug });
  if (!meeting) return res.status(404).json({ message: 'Meeting not found.' });
  if (!isHostOrAdmin(meeting, req)) {
    return res.status(403).json({ message: 'Only the host or admin can cancel this meeting.' });
  }

  const recipients = [...(meeting.invitedUsers || []), ...(meeting.participants || [])].filter(
    (u) => String(u.userId) !== String(req.auth.sub)
  );
  if (meeting.recording) {
    const openRec = (meeting.recordings || []).find((r) => r.status === 'recording');
    if (openRec) {
      openRec.status = 'stopped';
      openRec.stoppedAt = new Date();
      openRec.durationSec = Math.max(0, Math.floor((Date.now() - new Date(openRec.startedAt).getTime()) / 1000));
    }
  }
  meeting.status = 'cancelled';
  meeting.recording = false;
  meeting.recordingStartedBy = '';
  meeting.endedAt = new Date();
  meeting.participants = [];
  meeting.lobby = [];
  pushActivity(meeting, 'cancelled', 'Meeting was cancelled.', meeting.hostName);
  await meeting.save();

  await notifyMeetingUsers({
    meeting,
    recipients,
    type: 'meeting_cancelled',
    title: `Meeting cancelled: ${meeting.title}`,
    message: `${meeting.hostName} cancelled "${meeting.title}".`,
    dedupePrefix: 'cancelled'
  });

  res.json({ meeting: serializeMeetingSummary(meeting, req.auth.sub), message: 'Meeting cancelled and participants notified.' });
}

export async function removeParticipant(req, res) {
  const slug = String(req.params.slug || '').trim().toLowerCase();
  const targetUserId = String(req.params.participantId || '').trim();
  const meeting = await Meeting.findOne({ slug });
  if (!meeting) return res.status(404).json({ message: 'Meeting not found.' });
  if (!isHostOrAdmin(meeting, req)) {
    return res.status(403).json({ message: 'Only the host or admin can remove participants.' });
  }

  const target = meeting.participants.find((p) => String(p.userId) === targetUserId);
  if (!target) return res.status(404).json({ message: 'Participant not found in meeting.' });

  meeting.participants = meeting.participants.filter((p) => String(p.userId) !== targetUserId);
  meeting.lobby = meeting.lobby.filter((l) => String(l.userId) !== targetUserId);
  pushActivity(meeting, 'removed', `${target.name} was removed from the meeting.`, meeting.hostName);
  await meeting.save();

  res.json({ meeting: serializeMeetingFull(meeting, req), message: `Removed ${target.name} from the meeting.` });
}

export async function addMeetingInvites(req, res) {
  const slug = String(req.params.slug || '').trim().toLowerCase();
  const meeting = await Meeting.findOne({ slug });
  if (!meeting) return res.status(404).json({ message: 'Meeting not found.' });

  const viewerId = String(req.auth.sub);
  const isInRoom = meeting.participants.some((p) => String(p.userId) === viewerId);
  if (!isHostOrAdmin(meeting, req) && !isInRoom) {
    return res.status(403).json({ message: 'Only the host, admin, or participants can invite members.' });
  }

  const userIds = Array.isArray(req.body?.userIds)
    ? req.body.userIds.filter((id) => mongoose.isValidObjectId(id))
    : [];
  const email = String(req.body?.email || '').trim().toLowerCase();

  let candidates = [];
  if (userIds.length) {
    candidates = await User.find({ _id: { $in: userIds }, isActive: true })
      .select('firstName lastName email')
      .lean();
  } else if (email) {
    const found = await User.findOne({ email, isActive: true })
      .select('firstName lastName email')
      .lean();
    if (!found) {
      return res.status(404).json({ message: 'No active workspace member found with that email.' });
    }
    candidates = [found];
  } else {
    return res.status(400).json({ message: 'Select at least one member or enter an email.' });
  }

  const existingIds = new Set((meeting.invitedUsers || []).map((i) => String(i.userId)));
  let addedCount = 0;
  const newlyInvited = [];

  for (const u of candidates) {
    const uid = String(u._id);
    if (uid === String(meeting.hostId) || existingIds.has(uid)) continue;
    const inviteDoc = {
      userId: u._id,
      name: getDisplayName(u),
      email: u.email,
      initials: getInitials(u),
      tone: pickTone(u._id),
      invitedBy: req.auth.sub,
      invitedAt: new Date()
    };
    meeting.invitedUsers.push(inviteDoc);
    newlyInvited.push(inviteDoc);
    existingIds.add(uid);
    addedCount++;
  }

  if (addedCount > 0) {
    pushActivity(meeting, 'invite', `${addedCount} member${addedCount === 1 ? '' : 's'} invited to the meeting.`, meeting.hostName);
    await meeting.save();
    await notifyMeetingUsers({
      meeting,
      recipients: newlyInvited,
      type: 'meeting_invite',
      title: `Meeting invite: ${meeting.title}`,
      message: `${meeting.hostName} invited you to "${meeting.title}" (${formatWhen(meeting.scheduledFor, meeting.status)}).`,
      dedupePrefix: 'invite',
      sendEmails: true,
      emailHeading: `You were invited by ${meeting.hostName}`
    });
  }

  res.status(addedCount > 0 ? 201 : 200).json({
    meeting: serializeMeetingFull(meeting, req),
    addedCount,
    message:
      addedCount > 0
        ? `Invited ${addedCount} member${addedCount === 1 ? '' : 's'} and sent notifications.`
        : 'Selected member(s) are already invited.'
  });
}

export async function removeMeetingInvite(req, res) {
  const slug = String(req.params.slug || '').trim().toLowerCase();
  const targetUserId = String(req.params.userId || '').trim();
  const meeting = await Meeting.findOne({ slug });
  if (!meeting) return res.status(404).json({ message: 'Meeting not found.' });
  if (!isHostOrAdmin(meeting, req)) {
    return res.status(403).json({ message: 'Only the host or admin can remove invites.' });
  }

  meeting.invitedUsers = (meeting.invitedUsers || []).filter(
    (i) => String(i.userId) !== targetUserId
  );
  await meeting.save();

  res.json({
    meeting: serializeMeetingFull(meeting, req),
    message: 'Invite removed.'
  });
}

export async function getMeeting(req, res) {
  const slug = String(req.params.slug || '').trim().toLowerCase();
  const meeting = await Meeting.findOne({ slug }).lean();
  if (!meeting) return res.status(404).json({ message: 'Meeting not found.' });

  res.json({ meeting: serializeMeetingFull(meeting, req) });
}

export async function requestJoinMeeting(req, res) {
  const slug = String(req.params.slug || '').trim().toLowerCase();
  const [meeting, user] = await Promise.all([
    Meeting.findOne({ slug }),
    User.findById(req.auth.sub).select('firstName lastName email role').lean()
  ]);
  if (!meeting) return res.status(404).json({ message: 'Meeting not found.' });
  if (!user) return res.status(404).json({ message: 'User not found.' });

  if (meeting.status === 'ended' || meeting.status === 'cancelled') {
    return res.status(409).json({
      message: meeting.status === 'cancelled'
        ? 'This meeting has been cancelled.'
        : 'This meeting has already ended.'
    });
  }

  const viewerId = String(req.auth.sub);
  const micOn = Boolean(req.body?.micOn);
  const cameraOn = Boolean(req.body?.cameraOn);
  const allowedMedia = ['granted', 'audio-only', 'video-only', 'denied', 'skipped'];
  const mediaPermission = allowedMedia.includes(req.body?.mediaPermission)
    ? req.body.mediaPermission
    : 'skipped';

  const canBypassLobby = isHostOrAdmin(meeting, req) || !meeting.requiresApproval;

  if (meeting.status === 'scheduled' && isHostOrAdmin(meeting, req)) {
    meeting.status = 'live';
    meeting.startedAt = meeting.startedAt || new Date();
  }

  if (canBypassLobby) {
    const existingIdx = meeting.participants.findIndex((p) => String(p.userId) === viewerId);
    if (existingIdx === -1 && meeting.participants.length >= meeting.maxParticipants) {
      return res.status(429).json({ message: 'This meeting has reached capacity.' });
    }

    const participantDoc = {
      userId: req.auth.sub,
      name: getDisplayName(user),
      initials: getInitials(user),
      role: String(meeting.hostId) === viewerId ? 'Host' : '',
      tone: pickTone(viewerId),
      micOn,
      cameraOn,
      screenSharing: false,
      handRaised: false,
      handRaisedAt: null,
      doubtText: '',
      mediaPermission,
      joinedAt: new Date()
    };

    if (existingIdx >= 0) {
      meeting.participants[existingIdx] = {
        ...meeting.participants[existingIdx].toObject(),
        ...participantDoc
      };
    } else {
      meeting.participants.push(participantDoc);
    }
    meeting.lobby = meeting.lobby.filter((l) => String(l.userId) !== viewerId);
    await meeting.save();

    return res.json({
      accessState: 'admitted',
      meeting: serializeMeetingFull(meeting, req)
    });
  }

  // Non-host joining a meeting that requires host approval -> enter lobby
  meeting.lobby = meeting.lobby.filter((l) => String(l.userId) !== viewerId);
  meeting.lobby.push({
    userId: req.auth.sub,
    name: getDisplayName(user),
    initials: getInitials(user),
    tone: pickTone(viewerId),
    micOn,
    cameraOn,
    mediaPermission,
    status: 'pending',
    requestedAt: new Date()
  });
  await meeting.save();

  res.status(202).json({
    accessState: 'pending',
    meeting: serializeMeetingFull(meeting, req)
  });
}

export async function decideLobbyEntry(req, res) {
  const slug = String(req.params.slug || '').trim().toLowerCase();
  const targetUserId = String(req.body?.userId || '').trim();
  const decision = req.body?.decision === 'deny' ? 'deny' : 'admit';

  const meeting = await Meeting.findOne({ slug });
  if (!meeting) return res.status(404).json({ message: 'Meeting not found.' });
  if (!isHostOrAdmin(meeting, req)) {
    return res.status(403).json({ message: 'Only the host or workspace admin can admit participants.' });
  }

  const entry = meeting.lobby.find((l) => String(l.userId) === targetUserId);
  if (!entry) return res.status(404).json({ message: 'Join request not found.' });

  if (decision === 'deny') {
    entry.status = 'denied';
    await meeting.save();
    return res.json({ meeting: serializeMeetingFull(meeting, req), message: `Denied ${entry.name}.` });
  }

  if (meeting.participants.length >= meeting.maxParticipants) {
    return res.status(429).json({ message: 'Meeting is at maximum capacity.' });
  }

  const alreadyIn = meeting.participants.some((p) => String(p.userId) === targetUserId);
  if (!alreadyIn) {
    meeting.participants.push({
      userId: entry.userId,
      name: entry.name,
      initials: entry.initials,
      role: String(meeting.hostId) === targetUserId ? 'Host' : '',
      tone: entry.tone || pickTone(targetUserId),
      micOn: entry.micOn,
      cameraOn: entry.cameraOn,
      screenSharing: false,
      handRaised: false,
      handRaisedAt: null,
      doubtText: '',
      mediaPermission: entry.mediaPermission || 'skipped',
      joinedAt: new Date()
    });
  }
  meeting.lobby = meeting.lobby.filter((l) => String(l.userId) !== targetUserId);
  await meeting.save();

  res.json({ meeting: serializeMeetingFull(meeting, req), message: `Admitted ${entry.name}.` });
}

export async function leaveMeeting(req, res) {
  const slug = String(req.params.slug || '').trim().toLowerCase();
  const viewerId = String(req.auth.sub);

  const meeting = await Meeting.findOne({ slug });
  if (!meeting) return res.status(404).json({ message: 'Meeting not found.' });

  meeting.participants = meeting.participants.filter((p) => String(p.userId) !== viewerId);
  meeting.lobby = meeting.lobby.filter((l) => String(l.userId) !== viewerId);
  await meeting.save();

  res.json({ meeting: serializeMeetingSummary(meeting, viewerId) });
}

export async function endMeeting(req, res) {
  const slug = String(req.params.slug || '').trim().toLowerCase();
  const meeting = await Meeting.findOne({ slug });
  if (!meeting) return res.status(404).json({ message: 'Meeting not found.' });
  if (!isHostOrAdmin(meeting, req)) {
    return res.status(403).json({ message: 'Only the host or workspace admin can end this meeting.' });
  }

  const recipients = [...(meeting.invitedUsers || []), ...(meeting.participants || [])].filter(
    (u) => String(u.userId) !== String(req.auth.sub)
  );
  if (meeting.recording) {
    const openRec = (meeting.recordings || []).find((r) => r.status === 'recording');
    if (openRec) {
      openRec.status = 'stopped';
      openRec.stoppedAt = new Date();
      openRec.durationSec = Math.max(0, Math.floor((Date.now() - new Date(openRec.startedAt).getTime()) / 1000));
    }
  }
  meeting.status = 'ended';
  meeting.endedAt = new Date();
  meeting.recording = false;
  meeting.recordingStartedBy = '';
  meeting.participants = [];
  meeting.lobby = [];
  pushActivity(meeting, 'ended', 'Meeting ended for all participants.', meeting.hostName);
  await meeting.save();

  await notifyMeetingUsers({
    meeting,
    recipients,
    type: 'meeting_ended',
    title: `Meeting ended: ${meeting.title}`,
    message: `${meeting.hostName} ended "${meeting.title}".`,
    dedupePrefix: 'ended'
  });

  res.json({ meeting: serializeMeetingSummary(meeting, req.auth.sub) });
}

export async function updateMyMedia(req, res) {
  const slug = String(req.params.slug || '').trim().toLowerCase();
  const viewerId = String(req.auth.sub);
  const meeting = await Meeting.findOne({ slug });
  if (!meeting) return res.status(404).json({ message: 'Meeting not found.' });

  const participant = meeting.participants.find((p) => String(p.userId) === viewerId);
  if (!participant) return res.status(403).json({ message: 'Join the meeting before updating media.' });

  if (typeof req.body?.micOn === 'boolean') participant.micOn = req.body.micOn;
  if (typeof req.body?.cameraOn === 'boolean') participant.cameraOn = req.body.cameraOn;
  if (typeof req.body?.screenSharing === 'boolean') participant.screenSharing = req.body.screenSharing;

  await meeting.save();
  res.json({ meeting: serializeMeetingFull(meeting, req) });
}

export async function updateRecording(req, res) {
  const slug = String(req.params.slug || '').trim().toLowerCase();
  const [meeting, actor] = await Promise.all([
    Meeting.findOne({ slug }),
    User.findById(req.auth.sub).select('firstName lastName email').lean()
  ]);
  if (!meeting) return res.status(404).json({ message: 'Meeting not found.' });

  // Strict backend authorization: ONLY host or workspace admin can start/stop recording
  if (!isHostOrAdmin(meeting, req)) {
    return res.status(403).json({
      message: 'Only the meeting host or an authorized admin can start or stop recording.'
    });
  }

  const next = typeof req.body?.recording === 'boolean' ? req.body.recording : !meeting.recording;
  const actorName = getDisplayName(actor);

  if (next === meeting.recording) {
    return res.json({ meeting: serializeMeetingFull(meeting, req) });
  }

  if (next) {
    // Store recording metadata ONLY when host explicitly initiates recording
    meeting.recording = true;
    meeting.recordingStartedBy = actorName;
    meeting.recordings.push({
      id: `rec-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      startedBy: req.auth.sub,
      startedByName: actorName,
      startedAt: new Date(),
      stoppedAt: null,
      durationSec: 0,
      status: 'recording'
    });
    meeting.captionSpeaker = 'Recording';
    meeting.captionText = `${actorName} started recording this meeting.`;
    pushActivity(meeting, 'recording_started', `${actorName} started recording.`, actorName);
  } else {
    meeting.recording = false;
    meeting.recordingStartedBy = '';
    const openRec = [...(meeting.recordings || [])].reverse().find((r) => r.status === 'recording');
    if (openRec) {
      openRec.status = 'stopped';
      openRec.stoppedAt = new Date();
      openRec.durationSec = Math.max(0, Math.floor((Date.now() - new Date(openRec.startedAt).getTime()) / 1000));
    }
    meeting.captionSpeaker = 'Recording';
    meeting.captionText = `${actorName} stopped recording this meeting.`;
    pushActivity(meeting, 'recording_stopped', `${actorName} stopped recording.`, actorName);
  }

  await meeting.save();

  // Notify all active participants in the meeting (except actor)
  const others = (meeting.participants || []).filter((p) => String(p.userId) !== String(req.auth.sub));
  await notifyMeetingUsers({
    meeting,
    recipients: others,
    type: next ? 'recording_started' : 'recording_stopped',
    title: next ? `Recording started: ${meeting.title}` : `Recording stopped: ${meeting.title}`,
    message: next
      ? `${actorName} started recording "${meeting.title}". By remaining in the meeting, you acknowledge the recording.`
      : `${actorName} stopped recording "${meeting.title}".`
  });

  res.json({
    meeting: serializeMeetingFull(meeting, req),
    message: next
      ? 'Recording started. All participants have been notified.'
      : 'Recording stopped.'
  });
}

export async function toggleParticipantHand(req, res) {
  const slug = String(req.params.slug || '').trim().toLowerCase();
  const participantId = String(req.params.participantId || '').trim();
  const meeting = await Meeting.findOne({ slug });
  if (!meeting) return res.status(404).json({ message: 'Meeting not found.' });

  const viewerId = String(req.auth.sub);
  const targetId = participantId === 'me' || participantId === 'you' ? viewerId : participantId;
  const participant = meeting.participants.find((p) => String(p.userId) === targetId);
  if (!participant) return res.status(404).json({ message: 'Participant not found in meeting.' });

  // Only yourself or host/admin can lower/raise a participant's hand
  if (targetId !== viewerId && !isHostOrAdmin(meeting, req)) {
    return res.status(403).json({ message: 'Only the host can lower another participant’s hand.' });
  }

  const next =
    typeof req.body?.handRaised === 'boolean' ? req.body.handRaised : !participant.handRaised;
  participant.handRaised = next;
  participant.handRaisedAt = next ? new Date() : null;
  participant.doubtText = next ? String(req.body?.doubtText || '').trim().slice(0, 200) : '';

  await meeting.save();
  res.json({ meeting: serializeMeetingFull(meeting, req) });
}

export async function addMeetingNote(req, res) {
  const slug = String(req.params.slug || '').trim().toLowerCase();
  const text = String(req.body?.text || '').trim();
  if (!text || text.length > 300) {
    return res.status(400).json({ message: 'Write a note between 1 and 300 characters.' });
  }

  const [meeting, user] = await Promise.all([
    Meeting.findOne({ slug }),
    User.findById(req.auth.sub).select('firstName lastName email').lean()
  ]);
  if (!meeting) return res.status(404).json({ message: 'Meeting not found.' });

  const isInRoom = meeting.participants.some((p) => String(p.userId) === String(req.auth.sub));
  if (!isInRoom) return res.status(403).json({ message: 'Join the meeting before adding notes.' });

  const isActionPrefix = /^(action|todo|task)\b/i.test(text);
  const isDecisionPrefix = /^decision\b/i.test(text);
  const isQuestionPrefix = /^(question|doubt|open|\?)/i.test(text) || text.endsWith('?');
  const firstName = (user?.firstName || 'NOTE').toUpperCase();

  const note = {
    id: `n-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: isActionPrefix
      ? `ACTION · ${firstName}`
      : isDecisionPrefix
      ? 'DECISION'
      : isQuestionPrefix
      ? 'OPEN QUESTION'
      : `NOTE · ${firstName}`,
    text,
    isAction: isActionPrefix || !isDecisionPrefix,
    synced: false,
    author: req.auth.sub,
    authorName: getDisplayName(user),
    createdAt: new Date()
  };

  meeting.notes.push(note);
  if (meeting.notes.length > MAX_NOTES) {
    meeting.notes = meeting.notes.slice(-MAX_NOTES);
  }
  await meeting.save();
  res.status(201).json({ meeting: serializeMeetingFull(meeting, req), note });
}

export async function turnActionsIntoTasks(req, res) {
  const slug = String(req.params.slug || '').trim().toLowerCase();
  const meeting = await Meeting.findOne({ slug });
  if (!meeting) return res.status(404).json({ message: 'Meeting not found.' });

  const isInRoom = meeting.participants.some((p) => String(p.userId) === String(req.auth.sub));
  if (!isInRoom) return res.status(403).json({ message: 'Join the meeting before creating tasks.' });

  const unsyncedActions = meeting.notes.filter((n) => n.isAction && !n.synced);
  const targets = unsyncedActions.length
    ? unsyncedActions
    : meeting.notes.filter((n) => !n.synced);

  if (!targets.length) {
    return res.json({
      meeting: serializeMeetingFull(meeting, req),
      createdCount: 0,
      tasks: [],
      message: 'All meeting notes are already synced to Tasks.'
    });
  }

  const createdTasks = [];
  for (const item of targets) {
    const title = `[${meeting.title}] ${item.text}`.slice(0, 200);
    const task = await Task.create({ title, author: req.auth.sub });
    item.synced = true;
    item.taskId = task._id;
    createdTasks.push(task);
  }

  await meeting.save();
  res.status(201).json({
    meeting: serializeMeetingFull(meeting, req),
    createdCount: createdTasks.length,
    tasks: createdTasks,
    message: `Added ${createdTasks.length} task${createdTasks.length > 1 ? 's' : ''} to Tasks.`
  });
}

export async function sendMeetingChat(req, res) {
  const slug = String(req.params.slug || '').trim().toLowerCase();
  const text = String(req.body?.text || '').trim();
  if (!text || text.length > 600) {
    return res.status(400).json({ message: 'Write a message between 1 and 600 characters.' });
  }

  const [meeting, user] = await Promise.all([
    Meeting.findOne({ slug }),
    User.findById(req.auth.sub).select('firstName lastName email').lean()
  ]);
  if (!meeting) return res.status(404).json({ message: 'Meeting not found.' });

  const selfParticipant = meeting.participants.find(
    (p) => String(p.userId) === String(req.auth.sub)
  );
  if (!selfParticipant) {
    return res.status(403).json({ message: 'Join the meeting before sending chat messages.' });
  }

  const fullName = getDisplayName(user);
  const message = {
    id: `c-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    author: fullName,
    initials: getInitials(user),
    tone: selfParticipant.tone || pickTone(req.auth.sub),
    time: formatClock(),
    hasDoubt: Boolean(selfParticipant.handRaised),
    text,
    userId: req.auth.sub,
    createdAt: new Date()
  };

  meeting.chat.push(message);
  if (meeting.chat.length > MAX_CHAT_MESSAGES) {
    meeting.chat = meeting.chat.slice(-MAX_CHAT_MESSAGES);
  }
  meeting.captionSpeaker = (user?.firstName || fullName).split(' ')[0];
  meeting.captionText = text.slice(0, 300);

  await Promise.all([
    meeting.save(),
    Message.create({ text: `[${meeting.channel}] ${text}`, channel: meeting.channel, author: req.auth.sub })
  ]);

  res.status(201).json({ meeting: serializeMeetingFull(meeting, req), message });
}
