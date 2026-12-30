import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { clearAuth } from '../services/api.js';
import { ArrowRightIcon, ClockIcon, ShieldCheckIcon } from './Icons.jsx';

function formatRemaining(expiresAt) {
  if (!expiresAt) return '';
  const diff = new Date(expiresAt).getTime() - Date.now();
  if (diff <= 0) return 'EXPIRED';
  const hrs = Math.floor(diff / (1000 * 60 * 60));
  const mins = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
  return `${hrs}h ${String(mins).padStart(2, '0')}m remaining`;
}

/**
 * Non-dismissible side popup shown on the Home Page (or Admin Center root)
 * whenever the user logged in with a temporary password and has not yet
 * set a permanent password. Navigates to /change-password and blocks all
 * other navigation until the permanent password is saved.
 */
export default function ForcePasswordModal({ user, pulse = false }) {
  const [remaining, setRemaining] = useState(() => formatRemaining(user?.tempPasswordExpires));
  const navigate = useNavigate();
  const isVisible = Boolean(user?.mustChangePassword);

  useEffect(() => {
    if (!isVisible || !user?.tempPasswordExpires) return;
    const update = () => setRemaining(formatRemaining(user.tempPasswordExpires));
    update();
    const id = setInterval(update, 30000);
    return () => clearInterval(id);
  }, [isVisible, user?.tempPasswordExpires]);

  if (!isVisible) return null;

  const isExpired = remaining === 'EXPIRED' || Boolean(user?.tempPasswordLocked);

  return (
    <aside
      className={`force-pw-side-popup ${pulse ? 'is-pulsing' : ''} ${isExpired ? 'is-expired' : ''}`}
      role="alertdialog"
      aria-live="assertive"
      aria-labelledby="force-pw-side-title"
    >
      <div className="force-pw-side-bar" aria-hidden="true" />

      <div className="force-pw-side-head">
        <span className={`force-pw-icon ${isExpired ? 'expired' : ''}`} style={{ width: 40, height: 40 }}>
          <ShieldCheckIcon size={20} />
        </span>
        <div>
          <strong id="force-pw-side-title">
            {isExpired ? 'Temporary Password Expired' : 'Action Required: Change Password'}
          </strong>
          {!isExpired && remaining && (
            <span className="force-pw-timer">
              <ClockIcon size={11} />
              <span>{remaining}</span>
            </span>
          )}
        </div>
      </div>

      <p className="force-pw-side-text">
        {isExpired
          ? 'Your 24-hour temporary password has expired. You cannot access the app or generate another one. Please contact administration.'
          : 'You signed in with a temporary password. You must change it to your own permanent password before accessing other pages.'}
      </p>

      {isExpired ? (
        <button
          type="button"
          className="force-pw-side-btn"
          onClick={() => {
            clearAuth();
            navigate('/sign-in', { replace: true });
          }}
        >
          <span>Return to Sign In</span>
        </button>
      ) : (
        <button
          type="button"
          className="force-pw-side-btn"
          onClick={() => navigate('/change-password')}
        >
          <span>Change Password Now</span>
          <ArrowRightIcon size={15} />
        </button>
      )}
    </aside>
  );
}
