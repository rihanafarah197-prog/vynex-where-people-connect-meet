import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import AuthLayout from '../components/AuthLayout.jsx';
import { authApi } from '../services/api.js';
import { EyeIcon, EyeOffIcon, ShieldCheckIcon } from '../components/Icons.jsx';

export default function SetNewPassword() {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  async function submit(e) {
    e.preventDefault();
    setError('');
    if (password.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await authApi.changePassword(password);
      navigate(res.user?.role === 'admin' ? '/admin' : '/home', { replace: true });
    } catch (err) {
      setError(err.message || 'Unable to update password right now.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout>
      <div className="auth-content reset-content">
        <div className="auth-feature-icon" aria-hidden="true">
          <ShieldCheckIcon size={21} />
        </div>

        <div className="form-heading">
          <h2>Set new password</h2>
          <p>
            You signed in with a temporary password. Choose a permanent password (at least 8
            characters) to continue to your dashboard.
          </p>
        </div>

        <form onSubmit={submit} className="auth-form">
          <div className="field">
            <span>New password</span>
            <div className="input-with-action">
              <input
                type={showPass ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="At least 8 characters"
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
              <button
                type="button"
                className="input-action-btn"
                onClick={() => setShowPass((v) => !v)}
                aria-label={showPass ? 'Hide password' : 'Show password'}
              >
                {showPass ? <EyeOffIcon size={17} /> : <EyeIcon size={17} />}
              </button>
            </div>
          </div>

          <div className="field">
            <span>Confirm password</span>
            <div className="input-with-action">
              <input
                type={showPass ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Re-enter your new password"
                minLength={8}
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                required
              />
            </div>
          </div>

          {error && <p className="message error" role="alert">{error}</p>}

          <button className="btn btn-primary submit-btn" disabled={busy}>
            <span>{busy ? 'Saving…' : 'Save new password'}</span>
          </button>
        </form>
      </div>
    </AuthLayout>
  );
}
