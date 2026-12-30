const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

function getToken() {
  return localStorage.getItem('vynex_token') || sessionStorage.getItem('vynex_token');
}

function saveToken(token) {
  if (localStorage.getItem('vynex_token')) {
    localStorage.setItem('vynex_token', token);
  } else if (sessionStorage.getItem('vynex_token')) {
    sessionStorage.setItem('vynex_token', token);
  } else {
    localStorage.setItem('vynex_token', token);
  }
}

async function request(path, options = {}) {
  const token = getToken();
  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: {
        'Content-Type': options.body instanceof Blob ? 'application/octet-stream' : 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {})
      }
    });
  } catch (err) {
    if (err?.name === 'AbortError') throw err;
    throw new Error('Unable to reach the server. Please check your connection and try again.');
  }
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const err = new Error(data.message || `Request failed (${response.status}).`);
    err.status = response.status;
    err.code = data.code || '';
    throw err;
  }
  return data;
}

const json = (method, body) => ({ method, body: JSON.stringify(body) });

export const authApi = {
  login: (email, password) => request('/auth/login', json('POST', { email, password })),
  me: () => request('/auth/me'),
  generateTempPassword: (email) => request('/auth/generate-temp-password', json('POST', { email })),
  forgotPassword: (email) => request('/auth/generate-temp-password', json('POST', { email })),
  changePassword: async (password) => {
    const res = await request('/auth/change-password', json('POST', { password }));
    if (res?.token) saveToken(res.token);
    return res;
  }
};

export const notificationApi = {
  list: (params = {}, signal) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== '')
    ).toString();
    return request(`/workspace/notifications${qs ? `?${qs}` : ''}`, { signal });
  },
  markRead: (id) => request(`/workspace/notifications/${encodeURIComponent(id)}/read`, { method: 'PATCH' }),
  markAllRead: () => request('/workspace/notifications/read-all', { method: 'PATCH' })
};

export const adminApi = {
  listUsers: () => request('/admin/users'),
  updateUser: (id, changes) => request(`/admin/users/${id}`, json('PATCH', changes))
};

export const adminCenterApi = {
  overview: (signal) => request('/admin/overview', { signal }),
  employees: (params = {}, signal) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== '' && v !== 'all')
    ).toString();
    return request(`/admin/employees${qs ? `?${qs}` : ''}`, { signal });
  },
  createEmployee: (payload) => request('/admin/employees', json('POST', payload)),
  bulkUpdateEmployees: (payload) => request('/admin/employees/bulk', json('PATCH', payload)),
  deactivationPreview: (id) => request(`/admin/employees/${encodeURIComponent(id)}/deactivation-preview`),
  deactivateEmployee: (id, payload) => request(`/admin/employees/${encodeURIComponent(id)}/deactivate`, json('POST', payload)),
  reactivateEmployee: (id) => request(`/admin/employees/${encodeURIComponent(id)}/reactivate`, { method: 'POST' }),
  reissueTempPassword: (id) => request(`/admin/employees/${encodeURIComponent(id)}/reissue-temp-password`, { method: 'POST' }),
  roles: (signal) => request('/admin/roles', { signal }),
  teams: (params = {}, signal) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== '' && v !== 'all')
    ).toString();
    return request(`/admin/teams${qs ? `?${qs}` : ''}`, { signal });
  },
  createTeam: (payload) => request('/admin/teams', json('POST', payload)),
  updateTeam: (id, payload) => request(`/admin/teams/${encodeURIComponent(id)}`, json('PATCH', payload)),
  deleteTeam: (id) => request(`/admin/teams/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  meetings: (signal) => request('/admin/meetings', { signal }),
  updateMeetingPolicy: (slug, payload) =>
    request(`/admin/meetings/${encodeURIComponent(slug)}/policy`, json('PATCH', payload)),
  endMeeting: (slug) => request(`/admin/meetings/${encodeURIComponent(slug)}/end`, { method: 'POST' }),
  auditLogs: (params = {}, signal) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== '' && v !== 'all')
    ).toString();
    return request(`/admin/audit-logs${qs ? `?${qs}` : ''}`, { signal });
  },
  exportAuditCsv: async () => {
    const res = await fetch(`${API_URL}/admin/audit-logs/export`, {
      headers: { Authorization: `Bearer ${getToken()}` }
    });
    if (!res.ok) throw new Error('Export failed.');
    const blob = await res.blob();
    const link = Object.assign(document.createElement('a'), {
      href: URL.createObjectURL(blob),
      download: 'vynex-audit-log.csv'
    });
    link.click();
    URL.revokeObjectURL(link.href);
  },
  approvals: (signal) => request('/admin/approvals', { signal }),
  createApproval: (payload) => request('/admin/approvals', json('POST', payload)),
  nudgeApproval: (id) => request(`/admin/approvals/${encodeURIComponent(id)}/nudge`, { method: 'POST' }),
  decideApproval: (id, payload) => request(`/admin/approvals/${encodeURIComponent(id)}/decide`, json('PATCH', payload)),
  settings: (signal) => request('/admin/settings', { signal }),
  saveSettings: (payload) => request('/admin/settings', json('PATCH', payload))
};

export const workspaceApi = {
  overview: (signal) => request('/workspace/overview', { signal })
};

export const meetingApi = {
  list: (includeEnded = false, signal) =>
    request(`/workspace/meetings${includeEnded ? '?includeEnded=true' : ''}`, { signal }),
  directory: (search = '', signal) =>
    request(`/workspace/meetings/directory${search ? `?search=${encodeURIComponent(search)}` : ''}`, { signal }),
  create: (payload) =>
    request('/workspace/meetings', json('POST', payload)),
  get: (slug, signal) =>
    request(`/workspace/meetings/${encodeURIComponent(slug)}`, { signal }),
  update: (slug, payload) =>
    request(`/workspace/meetings/${encodeURIComponent(slug)}`, json('PATCH', payload)),
  cancel: (slug) =>
    request(`/workspace/meetings/${encodeURIComponent(slug)}/cancel`, { method: 'POST' }),
  addInvites: (slug, payload) =>
    request(`/workspace/meetings/${encodeURIComponent(slug)}/invites`, json('POST', payload)),
  removeInvite: (slug, userId) =>
    request(`/workspace/meetings/${encodeURIComponent(slug)}/invites/${encodeURIComponent(userId)}`, { method: 'DELETE' }),
  requestJoin: (slug, { micOn, cameraOn, mediaPermission }) =>
    request(
      `/workspace/meetings/${encodeURIComponent(slug)}/join-request`,
      json('POST', { micOn, cameraOn, mediaPermission })
    ),
  decideLobby: (slug, userId, decision) =>
    request(
      `/workspace/meetings/${encodeURIComponent(slug)}/admit`,
      json('POST', { userId, decision })
    ),
  leave: (slug) =>
    request(`/workspace/meetings/${encodeURIComponent(slug)}/leave`, { method: 'POST' }),
  end: (slug) =>
    request(`/workspace/meetings/${encodeURIComponent(slug)}/end`, { method: 'POST' }),
  updateMyMedia: (slug, changes) =>
    request(`/workspace/meetings/${encodeURIComponent(slug)}/participants/me/media`, json('PATCH', changes)),
  setRecording: (slug, recording) =>
    request(`/workspace/meetings/${encodeURIComponent(slug)}/recording`, json('PATCH', { recording })),
  toggleHand: (slug, participantId, handRaised, doubtText = '') =>
    request(
      `/workspace/meetings/${encodeURIComponent(slug)}/participants/${encodeURIComponent(participantId)}/hand`,
      json('PATCH', typeof handRaised === 'boolean' ? { handRaised, doubtText } : { doubtText })
    ),
  removeParticipant: (slug, participantId) =>
    request(`/workspace/meetings/${encodeURIComponent(slug)}/participants/${encodeURIComponent(participantId)}`, { method: 'DELETE' }),
  addNote: (slug, text) =>
    request(`/workspace/meetings/${encodeURIComponent(slug)}/notes`, json('POST', { text })),
  turnActionsIntoTasks: (slug) =>
    request(`/workspace/meetings/${encodeURIComponent(slug)}/actions-to-tasks`, { method: 'POST' }),
  sendChat: (slug, text) =>
    request(`/workspace/meetings/${encodeURIComponent(slug)}/chat`, json('POST', { text }))
};

export const accountApi = {
  saveName: (name) => request('/account', json('PATCH', name)),
  changePassword: (current, password) => request('/account/password', json('POST', { current, password }))
};

export const workApi = {
  list: (kind, params = {}) => {
    const qs = new URLSearchParams(
      Object.entries(params).filter(([, v]) => v !== undefined && v !== '')
    ).toString();
    return request(`/workspace/${kind}${qs ? `?${qs}` : ''}`);
  },
  add: (kind, body) => request(`/workspace/${kind}`, json('POST', body)),
  toggle: (id, done) => request(`/workspace/tasks/${id}`, json('PATCH', { done })),
  remove: (kind, id) => request(`/workspace/${kind}/${id}`, { method: 'DELETE' }),
  upload: (file) => request(`/workspace/files?name=${encodeURIComponent(file.name)}`, { method: 'POST', body: file }),
  download: async (file) => {
    const res = await fetch(`${API_URL}/workspace/files/${file._id}/download`, {
      headers: { Authorization: `Bearer ${getToken()}` }
    });
    if (!res.ok) throw new Error('Download failed.');
    const link = Object.assign(document.createElement('a'), {
      href: URL.createObjectURL(await res.blob()),
      download: file.name
    });
    link.click();
    URL.revokeObjectURL(link.href);
  }
};

export function clearAuth() {
  localStorage.removeItem('vynex_token');
  sessionStorage.removeItem('vynex_token');
}
