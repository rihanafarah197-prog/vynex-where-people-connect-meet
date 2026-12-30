import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { authApi, meetingApi } from '../services/api.js';
import MeetingLobby from '../components/MeetingLobby.jsx';
import LiveMeeting from '../components/LiveMeeting.jsx';

export default function MeetingPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [meeting, setMeeting] = useState(null);
  const [stage, setStage] = useState('loading'); // loading | lobby | room | error
  const [initialMedia, setInitialMedia] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const ctrl = new AbortController();
    Promise.all([authApi.me(), meetingApi.get(slug, ctrl.signal)])
      .then(([meRes, mtRes]) => {
        setUser(meRes.user);
        setMeeting(mtRes.meeting);
        if (mtRes.meeting.status === 'cancelled' || mtRes.meeting.status === 'ended') {
          setError(
            mtRes.meeting.status === 'cancelled'
              ? 'This meeting has been cancelled by the host.'
              : 'This meeting has already ended.'
          );
          setStage('error');
        } else {
          // Always pass through the pre-join permission lobby on direct link entry
          setStage('lobby');
        }
      })
      .catch((err) => {
        if (err?.name !== 'AbortError') {
          setError(err.message || 'Could not load this meeting.');
          setStage('error');
        }
      });
    return () => ctrl.abort();
  }, [slug]);

  const homeTarget = user?.role === 'admin' ? '/admin/meetings' : '/home';

  const initials = user?.lastName
    ? `${user.firstName?.[0] || 'V'}${user.lastName[0]}`.toUpperCase()
    : (user?.firstName || user?.email || 'VX').slice(0, 2).toUpperCase();

  const handleLeave = useCallback(
    async (silent = false) => {
      if (slug && !silent) {
        await meetingApi.leave(slug).catch(() => {});
      }
      navigate(homeTarget);
    },
    [slug, navigate, homeTarget]
  );

  const handleEnd = useCallback(
    async (targetSlug) => {
      await meetingApi.end(targetSlug);
      navigate(homeTarget);
    },
    [navigate, homeTarget]
  );

  if (stage === 'loading') {
    return (
      <div className="route-loading">
        <span className="loader" /> Opening meeting room…
      </div>
    );
  }

  if (stage === 'error') {
    return (
      <div className="lobby-shell">
        <div className="lobby-card" style={{ maxWidth: 480, textAlign: 'center' }}>
          <h1 style={{ marginTop: 0 }}>Meeting unavailable</h1>
          <p style={{ color: '#9ba8ca', marginBottom: 22 }}>{error}</p>
          <button type="button" className="lobby-join-btn" onClick={() => navigate(homeTarget)}>
            Return to dashboard
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ minHeight: '100dvh', background: '#080c1c' }}>
      {stage === 'lobby' ? (
        <MeetingLobby
          meeting={meeting}
          user={user}
          initials={initials}
          onAdmitted={(admittedMeeting, mediaChoices) => {
            setMeeting(admittedMeeting);
            setInitialMedia(mediaChoices || null);
            setStage('room');
          }}
          onCancel={() => navigate(homeTarget)}
        />
      ) : (
        <LiveMeeting
          user={user}
          initials={initials}
          meeting={meeting}
          initialMedia={initialMedia}
          onMeetingUpdate={setMeeting}
          onLeave={handleLeave}
          onEndMeeting={handleEnd}
          onOpenTasks={() => navigate('/home')}
        />
      )}
    </div>
  );
}
