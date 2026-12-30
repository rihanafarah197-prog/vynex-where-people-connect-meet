import { Link } from 'react-router-dom';
import { ArrowLeftIcon, ShieldCheckIcon } from '../components/Icons.jsx';
import '../privacy.css';

const SECTIONS = [
  { id: 'overview', label: 'Overview & Scope' },
  { id: 'data-collected', label: 'Information We Collect' },
  { id: 'auth-security', label: 'Onboarding & Passwords' },
  { id: 'meetings-media', label: 'Meetings, Camera & Recording' },
  { id: 'multi-org', label: 'Organization Isolation' },
  { id: 'storage-cookies', label: 'Storage & Notifications' },
  { id: 'audit-admin', label: 'Admin Access & Audit Logs' },
  { id: 'retention-rights', label: 'Retention & Your Rights' },
  { id: 'contact', label: 'Contact' }
];

export default function PrivacyPolicy() {
  return (
    <div className="privacy-page">
      <header className="privacy-topbar">
        <div className="privacy-topbar-inner">
          <Link className="privacy-brand" to="/sign-in">
            <span className="privacy-brand-logo">
              <img src="/assets/vynex-icon.png" alt="VYNEX" />
            </span>
            <span>
              <strong>VYNEX</strong>
              <small>Where work connects</small>
            </span>
          </Link>

          <Link className="privacy-back-btn" to="/sign-in">
            <ArrowLeftIcon size={15} />
            <span>Back to Sign In</span>
          </Link>
        </div>
      </header>

      <section className="privacy-hero">
        <div className="privacy-hero-inner">
          <span className="privacy-badge">
            <ShieldCheckIcon size={14} />
            <span>Internal Collaboration Privacy Notice</span>
          </span>
          <h1>Privacy Policy</h1>
          <p>
            This policy explains how VYNEX collects, uses, stores, and protects information for
            employees using internal 1-on-1 meetings, group meetings, chat, file sharing, and
            administrative tools across approved organizations.
          </p>
          <div className="privacy-updated">Last updated: 30 December 2026</div>
        </div>
      </section>

      <main className="privacy-layout">
        <aside className="privacy-toc" aria-label="Privacy policy sections">
          <strong>On this page</strong>
          <nav>
            {SECTIONS.map((s) => (
              <a key={s.id} href={`#${s.id}`}>
                {s.label}
              </a>
            ))}
          </nav>
        </aside>

        <div className="privacy-content">
          <section className="privacy-section" id="overview">
            <h2>
              <span className="privacy-num">1</span>
              Overview &amp; Scope
            </h2>
            <p>
              VYNEX is an internal enterprise collaboration platform restricted to employees whose
              email addresses belong to approved organization domains (up to five registered
              organizations). There is no public self-registration for external accounts.
            </p>
            <p>
              This policy applies to the VYNEX web application, backend APIs, email delivery
              notifications, and administrative console operated for your organization.
            </p>
          </section>

          <section className="privacy-section" id="data-collected">
            <h2>
              <span className="privacy-num">2</span>
              Information We Collect
            </h2>
            <ul>
              <li>
                <strong>Account &amp; Directory Information:</strong> First name, last name,
                organization email address, organization domain, role (member or admin), optional
                employee ID, department, job title, location, and account active/deactivated status.
              </li>
              <li>
                <strong>Collaboration Content:</strong> 1-on-1 direct messages, group/channel
                messages, tasks, meeting notes, meeting chat, meeting titles, schedules, invitations,
                raised-hand status, and shared file uploads (up to 5 MB per file in the current
                deployment).
              </li>
              <li>
                <strong>Meeting Participation Metadata:</strong> Join/leave status, waiting lobby
                approval decisions, microphone/camera/screen-share toggle states, and host
                assignments.
              </li>
              <li>
                <strong>Technical &amp; Security Logs:</strong> Request correlation IDs, source IP
                addresses (for rate limiting and audit trails), login timestamps, and administrative
                action records.
              </li>
            </ul>
          </section>

          <section className="privacy-section" id="auth-security">
            <h2>
              <span className="privacy-num">3</span>
              Onboarding &amp; Temporary Passwords
            </h2>
            <ul>
              <li>
                <strong>Hashed Passwords Only:</strong> Permanent and temporary passwords are stored
                exclusively as <code>bcrypt</code> hashes in MongoDB. Plaintext passwords are never
                stored or written to application logs.
              </li>
              <li>
                <strong>24-Hour Temporary Passwords:</strong> First-time users from approved domains
                receive a 12-character temporary password via email (Resend HTTPS API) valid for
                24 hours. Signing in with it triggers a mandatory permanent password update before
                any workspace content or API can be accessed.
              </li>
              <li>
                <strong>Expired Temporary Passwords:</strong> If a temporary password is not replaced
                within 24 hours, self-service login and regeneration are locked until an
                administrator unlocks and re-issues access.
              </li>
            </ul>
          </section>

          <section className="privacy-section" id="meetings-media">
            <h2>
              <span className="privacy-num">4</span>
              Meetings, Camera, Microphone &amp; Recording
            </h2>
            <ul>
              <li>
                <strong>Device Permissions:</strong> Camera, microphone, and screen sharing require
                explicit browser permission (<code>getUserMedia</code> / <code>getDisplayMedia</code>)
                every time you join a meeting via the pre-join permission lobby. Hardware tracks are
                stopped immediately when you leave or end a meeting.
              </li>
              <li>
                <strong>Recording Is Disabled by Default:</strong> New meetings never start
                recording automatically. Only the meeting host or an authorized administrator can
                manually start or stop recording.
              </li>
              <li>
                <strong>Recording Notice &amp; Metadata:</strong> Before recording begins, the host
                must confirm the prompt. All active participants receive a notification and see a
                persistent recording banner. Recording metadata (who started/stopped, timestamps, and
                duration) is stored only when recording is explicitly activated.
              </li>
            </ul>
            <div className="privacy-callout">
              Rejoining a meeting after leaving always routes you back through the pre-join device
              permission lobby (and host waiting room if enabled for that meeting).
            </div>
          </section>

          <section className="privacy-section" id="multi-org">
            <h2>
              <span className="privacy-num">5</span>
              Multi-Organization Isolation
            </h2>
            <p>
              When multiple approved organizations share the same VYNEX deployment, employee
              directories, 1-on-1 chats, group messages, tasks, shared files, and meetings are
              scoped to each employee’s verified organization domain. Administrators can manage
              approved domains and disable access for any organization at any time.
            </p>
          </section>

          <section className="privacy-section" id="storage-cookies">
            <h2>
              <span className="privacy-num">6</span>
              Browser Storage &amp; Notifications
            </h2>
            <ul>
              <li>
                <strong>Authentication Tokens:</strong> VYNEX stores your signed JSON Web Token
                (JWT) in <code>localStorage</code> (when &ldquo;Keep me signed in&rdquo; is
                checked) or <code>sessionStorage</code> (for the current browser session only). It
                is cleared when you sign out.
              </li>
              <li>
                <strong>In-App Notifications:</strong> Meeting invitations, updates, cancellations,
                endings, and recording notices are stored persistently in MongoDB so you can review
                them when you return online.
              </li>
              <li>
                <strong>Third-Party Infrastructure:</strong> Depending on deployment configuration,
                VYNEX uses Vercel (frontend hosting), Render (backend API hosting), MongoDB Atlas
                (database storage), and Resend (transactional email delivery).
              </li>
            </ul>
          </section>

          <section className="privacy-section" id="audit-admin">
            <h2>
              <span className="privacy-num">7</span>
              Administrative Access &amp; Audit Logs
            </h2>
            <p>
              Organization administrators can manage employee accounts, roles, teams/channels,
              approved domains, platform settings, meeting policies, and account deactivation
              (including removing a deactivated user from live meetings and reassigning ownership).
            </p>
            <p>
              Administrative actions are recorded in a tamper-evident SHA-256 hash-chained audit
              log including actor, action type, target, timestamp, result, source IP, and changed
              fields (excluding plaintext secrets or passwords).
            </p>
          </section>

          <section className="privacy-section" id="retention-rights">
            <h2>
              <span className="privacy-num">8</span>
              Data Retention &amp; Employee Rights
            </h2>
            <p>
              Your organization’s retention policy governs how long messages, tasks, shared files,
              meeting records, and audit logs are kept. When an employee is deactivated, sign-in is
              blocked immediately and active meeting sessions are removed while historical workspace
              records remain preserved for organizational continuity.
            </p>
            <p>
              To request profile updates, data export, correction, deletion, or account
              reactivation, contact your organization’s VYNEX administrator.
            </p>
          </section>

          <section className="privacy-section" id="contact">
            <h2>
              <span className="privacy-num">9</span>
              Contact
            </h2>
            <p>
              If you have questions about this Privacy Policy or how your organization handles data
              in VYNEX, please reach out to your workspace administrator or update this contact
              address before publishing:
            </p>
            <div className="privacy-callout">
              <strong>Privacy Contact:</strong>{' '}
              <code>privacy@your-organization.com</code>
            </div>
          </section>
        </div>
      </main>

      <footer className="privacy-footer">
        VYNEX &mdash; Internal Enterprise Collaboration &nbsp;&middot;&nbsp;{' '}
        <Link to="/sign-in">Sign in</Link>
      </footer>
    </div>
  );
}
