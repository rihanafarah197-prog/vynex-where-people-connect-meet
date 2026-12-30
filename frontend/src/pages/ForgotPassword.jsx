import { useState } from 'react';
import { Link } from 'react-router-dom';
import AuthLayout from '../components/AuthLayout.jsx';
import FormField from '../components/FormField.jsx';
import { authApi } from '../services/api.js';
import { ArrowLeftIcon, CheckIcon, LockIcon } from '../components/Icons.jsx';

export default function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const [serverMessage, setServerMessage] = useState('');
  const [orgName, setOrgName] = useState('');

  async function submit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const data = await authApi.generateTempPassword(email.trim());
      setServerMessage(
        data.message ||
          `A temporary password has been sent to ${email.trim()}. It is valid for 24 hours.`
      );
      setOrgName(data.organization || '');
      setSent(true);
    } catch (err) {
      setError(err.message || 'Unable to reach the server. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthLayout>
      <div className="auth-content reset-content">
        <Link className="back-link" to="/sign-in">
          <ArrowLeftIcon size={15} />
          <span>Back to sign in</span>
        </Link>

        {sent ? (
          <>
            <div
              className="auth-feature-icon"
              aria-hidden="true"
              style={{ background: '#e8faf2', color: '#059669' }}
            >
              <CheckIcon size={22} />
            </div>

            <div className="form-heading">
              <h2>Check your email</h2>
              <p>{serverMessage}</p>
            </div>

            <div className="message" role="status">
              <strong>{orgName ? `Organization: ${orgName}` : 'Temporary password sent'}</strong>
              <br />
              Sign in with your temporary password within <strong>24 hours</strong>. You will be
              prompted immediately on the home page to set your permanent password. If it expires
              after 24 hours, you cannot generate another one and must contact administration.
            </div>

            <Link
              className="btn btn-primary submit-btn"
              to="/sign-in"
              style={{ textDecoration: 'none' }}
            >
              <span>Return to sign in</span>
            </Link>
          </>
        ) : (
          <>
            <div className="auth-feature-icon" aria-hidden="true">
              <LockIcon size={21} />
            </div>

            <div className="form-heading">
              <h2>Generate temporary password</h2>
              <p>
                Enter your email address (e.g. <code>name@gmail.com</code>). We’ll email you a
                12-character temporary password valid for 24 hours.
              </p>
            </div>

            <form onSubmit={submit} className="auth-form">
              <FormField
                label="Email address"
                type="email"
                autoComplete="email"
                placeholder="name@gmail.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />

              {error && (
                <p className="message error" role="alert">
                  {error}
                </p>
              )}

              <button className="btn btn-primary submit-btn" disabled={busy}>
                <span>{busy ? 'Verifying & sending…' : 'Generate temporary password'}</span>
              </button>
            </form>

            <p className="sso-hint">
              Already expired after 24 hours? Self-service regeneration is disabled — please contact
              your organization administrator.
            </p>
          </>
        )}
      </div>
    </AuthLayout>
  );
}
