/**
 * Email sender supporting:
 * 1. Gmail API over HTTPS using OAuth2 (works on Render free plan where SMTP ports are blocked)
 *    Env vars: CLIENT_ID, CLIENT_SECRET, REFRESH_TOKEN (optional MAIL_FROM)
 * 2. Resend HTTPS API fallback (if Gmail OAuth env vars are not set)
 *    Env vars: RESEND_API_KEY, MAIL_FROM
 *
 * Uses zero external packages (native fetch). Never logs secrets, tokens, or passwords.
 */

let cachedAccessToken = null;
let cachedTokenExpiry = 0;

function toBase64Url(str) {
  return Buffer.from(str, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function encodeMimeHeader(value = '') {
  return /[^\x20-\x7E]/.test(value)
    ? `=?UTF-8?B?${Buffer.from(value, 'utf8').toString('base64')}?=`
    : value;
}

function buildRawMimeMessage({ from, to, subject, text, html }) {
  const recipients = Array.isArray(to) ? to.join(', ') : String(to);
  const boundary = `vynex_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;

  const headers = [
    ...(from ? [`From: ${from}`] : []),
    `To: ${recipients}`,
    `Subject: ${encodeMimeHeader(subject)}`,
    'MIME-Version: 1.0'
  ];

  if (html && text) {
    headers.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);
    const body = [
      `--${boundary}`,
      'Content-Type: text/plain; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from(text, 'utf8').toString('base64'),
      `--${boundary}`,
      'Content-Type: text/html; charset="UTF-8"',
      'Content-Transfer-Encoding: base64',
      '',
      Buffer.from(html, 'utf8').toString('base64'),
      `--${boundary}--`
    ].join('\r\n');
    return toBase64Url(`${headers.join('\r\n')}\r\n\r\n${body}`);
  }

  headers.push(`Content-Type: ${html ? 'text/html' : 'text/plain'}; charset="UTF-8"`);
  headers.push('Content-Transfer-Encoding: base64');
  const content = Buffer.from(html || text || '', 'utf8').toString('base64');
  return toBase64Url(`${headers.join('\r\n')}\r\n\r\n${content}`);
}

async function getGmailAccessToken() {
  if (cachedAccessToken && Date.now() < cachedTokenExpiry) {
    return cachedAccessToken;
  }

  const clientId = process.env.CLIENT_ID || process.env.GMAIL_CLIENT_ID;
  const clientSecret = process.env.CLIENT_SECRET || process.env.GMAIL_CLIENT_SECRET;
  const refreshToken = process.env.REFRESH_TOKEN || process.env.GMAIL_REFRESH_TOKEN;

  const params = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    refresh_token: refreshToken,
    grant_type: 'refresh_token'
  });

  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: params.toString()
  });

  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(`Gmail OAuth token error (${res.status}): ${errData.error_description || errData.error || 'failed to refresh token'}`);
  }

  const data = await res.json();
  cachedAccessToken = data.access_token;
  const expiresInSec = Number(data.expires_in) || 3500;
  cachedTokenExpiry = Date.now() + Math.max(60, expiresInSec - 60) * 1000;
  return cachedAccessToken;
}

async function sendViaGmailApi({ to, subject, text, html }) {
  const accessToken = await getGmailAccessToken();
  const from = process.env.MAIL_FROM || undefined;
  const raw = buildRawMimeMessage({ from, to, subject, text, html });

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ raw })
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    // Invalidate cached token on 401 so the next call refreshes cleanly
    if (res.status === 401) {
      cachedAccessToken = null;
      cachedTokenExpiry = 0;
    }
    throw new Error(`Gmail API send failed (${res.status})${errText ? ': ' + errText.slice(0, 140) : ''}`);
  }

  return { sent: true, provider: 'gmail' };
}

async function sendViaResend({ to, subject, text, html }) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.MAIL_FROM;

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      from,
      to: Array.isArray(to) ? to : [to],
      subject,
      text,
      html
    })
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`Resend API error (${response.status})${errText ? ': ' + errText.slice(0, 120) : ''}`);
  }

  return { sent: true, provider: 'resend' };
}

export async function sendEmail({ to, subject, text, html }) {
  const hasGmailOAuth = Boolean(
    (process.env.CLIENT_ID || process.env.GMAIL_CLIENT_ID) &&
    (process.env.CLIENT_SECRET || process.env.GMAIL_CLIENT_SECRET) &&
    (process.env.REFRESH_TOKEN || process.env.GMAIL_REFRESH_TOKEN)
  );

  if (hasGmailOAuth) {
    return sendViaGmailApi({ to, subject, text, html });
  }

  if (process.env.RESEND_API_KEY && process.env.MAIL_FROM) {
    return sendViaResend({ to, subject, text, html });
  }

  if (process.env.NODE_ENV !== 'production') {
    console.log(`[VYNEX email skipped - no Gmail OAuth or Resend env vars set] To: ${to} | Subject: ${subject}`);
  }
  return { sent: false, skipped: true };
}

function escapeHtml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export async function sendTemporaryPasswordEmail(to, tempPassword) {
  const frontendUrl = (process.env.FRONTEND_URL || process.env.CLIENT_URL || 'http://localhost:5173')
    .split(',')[0]
    .trim();
  const signInUrl = `${frontendUrl}/sign-in`;

  return sendEmail({
    to,
    subject: 'Your VYNEX temporary password (valid for 24 hours)',
    text:
      `Welcome to VYNEX. Use this temporary password to sign in with your organization email.\n\n` +
      `Temporary password: ${tempPassword}\n\n` +
      `Important:\n` +
      `- This temporary password is valid for 24 hours only.\n` +
      `- Upon entering the home page, you must set your own permanent password.\n` +
      `- If you do not change it within 24 hours, it expires and you must contact administration.\n\n` +
      `Sign in at: ${signInUrl}`,
    html: `<div style="font-family:Inter,Arial,sans-serif;max-width:480px;margin:auto;color:#0b122c;padding:24px;border:1px solid #e6ebf4;border-radius:12px">
      <h2 style="margin:0 0 10px;color:#2553ec">VYNEX</h2>
      <p style="font-size:14px;line-height:1.55;margin:0 0 14px">Use this temporary password to sign in with your organization email. It is valid for <strong>24 hours only</strong>.</p>
      <div style="background:#f3f5fa;border:1px solid #d8e0ee;border-radius:10px;padding:14px;text-align:center;font-family:ui-monospace,Menlo,monospace;font-size:20px;font-weight:700;letter-spacing:0.12em;margin:0 0 16px">${escapeHtml(tempPassword)}</div>
      <p style="font-size:13px;line-height:1.5;color:#4e5d7c;margin:0 0 16px">Immediately upon entering the home page, you will be prompted to set your own permanent password. If it expires after 24 hours without being changed, you cannot generate another one and must contact administration.</p>
      <p style="margin:0"><a href="${escapeHtml(signInUrl)}" style="display:inline-block;background:#2553ec;color:#ffffff;padding:11px 20px;border-radius:9px;text-decoration:none;font-weight:600;font-size:14px">Sign in to VYNEX</a></p>
    </div>`
  });
}

export async function sendMeetingInviteEmail({ to, meetingTitle, hostName, scheduledText, joinUrl, heading = 'You are invited to a VYNEX meeting' }) {
  return sendEmail({
    to,
    subject: `${meetingTitle} — VYNEX meeting`,
    text: `${heading}\n\nMeeting: ${meetingTitle}\nHost: ${hostName}\nWhen: ${scheduledText}\nJoin: ${joinUrl}`,
    html: `<div style="font-family:Inter,Arial,sans-serif;max-width:480px;margin:auto;color:#0b122c;padding:24px;border:1px solid #e6ebf4;border-radius:12px">
      <h2 style="margin:0 0 8px;color:#2553ec">VYNEX</h2>
      <p style="font-size:15px;font-weight:700;margin:0 0 12px">${escapeHtml(heading)}</p>
      <p style="font-size:14px;line-height:1.6;margin:0 0 18px">
        <strong>Meeting:</strong> ${escapeHtml(meetingTitle)}<br/>
        <strong>Host:</strong> ${escapeHtml(hostName)}<br/>
        <strong>When:</strong> ${escapeHtml(scheduledText)}
      </p>
      <p style="margin:0"><a href="${escapeHtml(joinUrl)}" style="display:inline-block;background:#2553ec;color:#ffffff;padding:11px 20px;border-radius:9px;text-decoration:none;font-weight:600;font-size:14px">Join Meeting</a></p>
    </div>`
  });
}
