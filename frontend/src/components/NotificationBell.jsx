import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { notificationApi } from '../services/api.js';
import { BellIcon, CheckIcon, VideoIcon } from './Icons.jsx';

function formatNotifTime(date) {
  if (!date) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 1000));
  if (diffSec < 60) return 'just now';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return new Date(date).toLocaleDateString();
}

export default function NotificationBell({ className = '' }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(false);
  const wrapRef = useRef(null);
  const navigate = useNavigate();

  const load = useCallback(async (signal) => {
    try {
      const res = await notificationApi.list({ limit: 25 }, signal);
      setItems(res.notifications || []);
      setUnreadCount(res.unreadCount || 0);
    } catch {
      // Fail quietly during background polls
    }
  }, []);

  useEffect(() => {
    const ctrl = new AbortController();
    load(ctrl.signal);
    const id = setInterval(() => {
      if (!document.hidden) load(ctrl.signal);
    }, 8000);
    return () => {
      ctrl.abort();
      clearInterval(id);
    };
  }, [load]);

  useEffect(() => {
    function handleOutside(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    if (open) document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [open]);

  async function handleToggle() {
    const next = !open;
    setOpen(next);
    if (next) {
      setLoading(true);
      await load();
      setLoading(false);
    }
  }

  async function handleMarkRead(n) {
    if (!n.read) {
      try {
        const res = await notificationApi.markRead(n.id);
        setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, read: true } : x)));
        setUnreadCount(res.unreadCount ?? Math.max(0, unreadCount - 1));
      } catch {
        // ignore
      }
    }
  }

  async function handleOpenNotification(n) {
    await handleMarkRead(n);
    setOpen(false);
    if (n.joinUrl && n.type !== 'meeting_cancelled' && n.type !== 'meeting_ended') {
      navigate(n.joinUrl);
    }
  }

  async function handleMarkAllRead() {
    try {
      await notificationApi.markAllRead();
      setItems((prev) => prev.map((x) => ({ ...x, read: true })));
      setUnreadCount(0);
    } catch {
      // ignore
    }
  }

  return (
    <div className={`notif-wrap ${className}`} ref={wrapRef}>
      <button
        type="button"
        className="icon-button bell-button"
        title="Notifications"
        aria-label={`Notifications${unreadCount ? ` (${unreadCount} unread)` : ''}`}
        aria-expanded={open}
        onClick={handleToggle}
      >
        <BellIcon size={17} className="bell-icon" />
        {unreadCount > 0 && (
          <span className="notif-count-badge">{unreadCount > 9 ? '9+' : unreadCount}</span>
        )}
      </button>

      {open && (
        <div className="notif-panel" role="dialog" aria-label="Notifications">
          <div className="notif-panel-head">
            <strong>Notifications</strong>
            {unreadCount > 0 && (
              <button type="button" className="notif-mark-all" onClick={handleMarkAllRead}>
                <CheckIcon size={12} />
                <span>Mark all read</span>
              </button>
            )}
          </div>

          <div className="notif-list">
            {loading && items.length === 0 ? (
              <div className="notif-empty">Loading notifications…</div>
            ) : items.length === 0 ? (
              <div className="notif-empty">You’re all caught up! No notifications yet.</div>
            ) : (
              items.map((n) => {
                const canJoin =
                  Boolean(n.joinUrl) &&
                  n.type !== 'meeting_cancelled' &&
                  n.type !== 'meeting_ended';
                return (
                  <article
                    key={n.id}
                    className={`notif-item ${n.read ? 'is-read' : 'is-unread'} type-${n.type}`}
                  >
                    <div className="notif-item-top">
                      <strong>{n.title}</strong>
                      <small>{formatNotifTime(n.createdAt)}</small>
                    </div>
                    <p>{n.message}</p>
                    {(n.hostName || n.scheduledFor) && (
                      <div className="notif-meta">
                        {n.hostName && <span>Host: {n.hostName}</span>}
                        {n.scheduledFor && (
                          <span>
                            {new Date(n.scheduledFor).toLocaleString(undefined, {
                              month: 'short',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit'
                            })}
                          </span>
                        )}
                      </div>
                    )}
                    <div className="notif-actions">
                      {canJoin && (
                        <button
                          type="button"
                          className="notif-join-btn"
                          onClick={() => handleOpenNotification(n)}
                        >
                          <VideoIcon size={12} />
                          <span>Join meeting</span>
                        </button>
                      )}
                      {!n.read && (
                        <button
                          type="button"
                          className="notif-read-btn"
                          onClick={() => handleMarkRead(n)}
                        >
                          Mark as read
                        </button>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </div>
      )}
    </div>
  );
}
