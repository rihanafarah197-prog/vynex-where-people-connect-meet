import { useCallback, useEffect, useState } from 'react';
import AdminLayout from '../../components/AdminLayout.jsx';
import { adminCenterApi } from '../../services/api.js';

export default function AdminApprovals() {
  const [data, setData] = useState(null);
  const [tab, setTab] = useState('open');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await adminCenterApi.approvals();
      setData(res);
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleNudge(id) {
    setBusyId(id);
    setError('');
    try {
      const res = await adminCenterApi.nudgeApproval(id);
      setNotice(res.message);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId('');
    }
  }

  async function handleDecide(id, status) {
    setBusyId(id);
    setError('');
    try {
      const res = await adminCenterApi.decideApproval(id, { status });
      setNotice(res.message);
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId('');
    }
  }

  const stats = data?.stats || {};
  const rules = data?.routingRules || [];
  const workflowApprovals = (data?.workflowApprovals || []).filter((r) => {
    if (tab === 'all') return true;
    return r.status === tab;
  });

  return (
    <AdminLayout>
      <header className="ac-page-head">
        <div>
          <div className="ac-breadcrumb">Admin Center / Approvals</div>
          <h1>Approval Workflows</h1>
          <p>Internal workflow approvals and SLA routing rules. Account onboarding uses self-service temporary passwords.</p>
        </div>
        <div className="ac-tabs">
          {['open', 'approved', 'rejected', 'all'].map((t) => (
            <button key={t} type="button" className={tab === t ? 'active' : ''} onClick={() => setTab(t)}>
              {t[0].toUpperCase() + t.slice(1)}
            </button>
          ))}
        </div>
      </header>

      {notice && <div className="ac-banner success"><span>{notice}</span></div>}
      {error && <div className="ac-banner error"><span>{error}</span></div>}

      <section className="ac-kpi-grid">
        <article className="ac-kpi"><span>Open workflows</span><strong>{stats.open ?? 0}</strong><small className="muted">In queue</small></article>
        <article className="ac-kpi"><span>Over SLA</span><strong>{stats.overSla ?? 0}</strong><small className={stats.overSla > 0 ? 'warn' : 'muted'}>Needs nudge</small></article>
        <article className="ac-kpi"><span>Approved (30 days)</span><strong>{stats.approved30d ?? 0}</strong><small>Completed</small></article>
        <article className="ac-kpi"><span>Rejected (30 days)</span><strong>{stats.rejected30d ?? 0}</strong><small className="muted">With audit trail</small></article>
      </section>

      <section className="ac-grid-2">
        <article className="ac-panel">
          <div className="ac-panel-head">
            <div>
              <h2>Workflow queue</h2>
              <p>Private channel access, role elevations, remote exceptions, and equipment.</p>
            </div>
          </div>

          {workflowApprovals.length === 0 ? (
            <div className="ac-banner">
              <span>No workflow approvals in this tab.</span>
            </div>
          ) : (
            <div className="ac-kv-list">
              {workflowApprovals.map((a) => (
                <div className="ac-attention-row" key={a._id}>
                  <div>
                    <strong>{a.title} ({a.code})</strong>
                    <p>Approver: {a.approverName} · Requested by {a.requesterName} · Status: {a.status}</p>
                  </div>
                  {a.status === 'open' && (
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button type="button" className="ac-btn sm primary" disabled={busyId === a._id} onClick={() => handleDecide(a._id, 'approved')}>
                        Approve
                      </button>
                      <button type="button" className="ac-btn sm danger" disabled={busyId === a._id} onClick={() => handleDecide(a._id, 'rejected')}>
                        Reject
                      </button>
                      <button type="button" className="ac-btn sm" disabled={busyId === a._id} onClick={() => handleNudge(a._id)}>
                        Nudge
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </article>

        <article className="ac-panel">
          <div className="ac-panel-head">
            <div>
              <h2>Routing rules</h2>
              <p>Who approves what across VYNEX</p>
            </div>
          </div>
          <div className="ac-kv-list">
            {rules.map((r) => (
              <div className="ac-kv-row" key={r.id}>
                <div>
                  <strong style={{ display: 'block', textAlign: 'left' }}>{r.label}</strong>
                  <span>→ {r.target}</span>
                </div>
                <span className="ac-chip blue">{r.sla}</span>
              </div>
            ))}
          </div>
        </article>
      </section>
    </AdminLayout>
  );
}
