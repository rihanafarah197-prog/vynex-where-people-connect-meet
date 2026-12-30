import { useCallback, useEffect, useState } from 'react';
import { authApi, meetingApi, workApi } from '../services/api.js';

const who = (a) => `${a?.firstName || ''} ${a?.lastName || ''}`.trim() || a?.email || 'Former member';

export default function Workspace({ view }) {
  const [items, setItems] = useState(null);
  const [me, setMe] = useState({});
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // 1-on-1 vs Group Chat state (scoped within user's organization)
  const [chatMode, setChatMode] = useState('group'); // 'group' | 'direct'
  const [colleagues, setColleagues] = useState([]);
  const [selectedPeerId, setSelectedPeerId] = useState('');

  const load = useCallback(() => {
    const params =
      view === 'messages'
        ? chatMode === 'direct' && selectedPeerId
          ? { conversationType: 'direct', peerId: selectedPeerId }
          : { conversationType: 'group' }
        : {};
    return workApi
      .list(view, params)
      .then((d) => setItems(d.items))
      .catch((e) => setError(e.message));
  }, [view, chatMode, selectedPeerId]);

  useEffect(() => {
    setItems(null);
    setText('');
    setError('');
    load();
    authApi.me().then((d) => setMe(d.user)).catch(() => {});
    if (view === 'messages') {
      meetingApi
        .directory('')
        .then((d) => {
          const others = (d.members || []).filter((m) => !m.isSelf);
          setColleagues(others);
          setSelectedPeerId((prev) => prev || others[0]?.id || '');
        })
        .catch(() => {});
    }
    const timer = setInterval(() => {
      if (!document.hidden) load();
    }, 5000);
    return () => clearInterval(timer);
  }, [view, load]);

  async function run(action) {
    setBusy(true);
    setError('');
    try {
      await action();
      await load();
      return true;
    } catch (e) {
      setError(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function add(e) {
    e.preventDefault();
    if (!text.trim()) return;
    if (view === 'messages' && chatMode === 'direct' && !selectedPeerId) {
      return setError('Select a colleague for your 1-on-1 chat.');
    }
    const payload =
      view === 'tasks'
        ? { title: text }
        : chatMode === 'direct'
        ? { text, conversationType: 'direct', recipientId: selectedPeerId }
        : { text, conversationType: 'group' };
    if (await run(() => workApi.add(view, payload))) setText('');
  }

  function upload(e) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) return setError('Files can be up to 5 MB.');
    run(() => workApi.upload(file));
  }

  const list = view === 'messages' ? [...(items || [])].reverse() : items || [];

  return (
    <section className="panel work-panel" key={view}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ margin: 0 }}>
            {{ messages: chatMode === 'direct' ? '1-on-1 Chat' : 'Group Chat', tasks: 'Team tasks', files: 'Shared files' }[view]}
          </h2>
          <p style={{ margin: '4px 0 0', color: 'var(--text-muted)', fontSize: 13 }}>
            {view === 'messages'
              ? chatMode === 'direct'
                ? 'Private 1-on-1 messages with a colleague in your organization.'
                : 'Shared group messages visible only within your organization.'
              : 'Scoped to employees within your organization.'}
          </p>
        </div>

        {view === 'messages' && (
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              style={{
                background: chatMode === 'group' ? '#2553ec' : '#eef1f7',
                color: chatMode === 'group' ? '#fff' : '#334155'
              }}
              onClick={() => setChatMode('group')}
            >
              Group chat
            </button>
            <button
              type="button"
              style={{
                background: chatMode === 'direct' ? '#2553ec' : '#eef1f7',
                color: chatMode === 'direct' ? '#fff' : '#334155'
              }}
              onClick={() => setChatMode('direct')}
            >
              1-on-1 chat
            </button>
            {chatMode === 'direct' && (
              <select
                value={selectedPeerId}
                onChange={(e) => setSelectedPeerId(e.target.value)}
                aria-label="Select colleague"
                style={{ padding: '9px 12px', borderRadius: 10, border: '1px solid var(--border-strong)' }}
              >
                {colleagues.length === 0 ? (
                  <option value="">No colleagues yet</option>
                ) : (
                  colleagues.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} ({c.email})
                    </option>
                  ))
                )}
              </select>
            )}
          </div>
        )}
      </div>

      {error && <p className="message error">{error}</p>}

      {view === 'files' ? (
        <label className="work-upload">
          {busy ? 'Working…' : 'Upload a file (up to 5 MB)'}
          <input type="file" onChange={upload} disabled={busy} />
        </label>
      ) : (
        <form className="work-form" onSubmit={add}>
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={view === 'tasks' ? 200 : 2000}
            placeholder={
              view === 'tasks'
                ? 'New task'
                : chatMode === 'direct'
                ? 'Write a private 1-on-1 message…'
                : 'Write a group message…'
            }
          />
          <button disabled={busy || !text.trim() || (view === 'messages' && chatMode === 'direct' && !selectedPeerId)}>
            {view === 'tasks' ? 'Add task' : 'Send'}
          </button>
        </form>
      )}

      {!items ? (
        <p>Loading…</p>
      ) : !list.length ? (
        <p>Nothing here yet. Start the conversation above.</p>
      ) : (
        <ul className="work-list">
          {list.map((i) => (
            <li key={i._id}>
              {view === 'tasks' && (
                <input
                  type="checkbox"
                  checked={i.done}
                  aria-label={`Done: ${i.title}`}
                  onChange={() => run(() => workApi.toggle(i._id, !i.done))}
                />
              )}
              <div className={i.done ? 'done' : ''}>
                <b>{view === 'messages' ? who(i.author) : i.title || i.name}</b>
                {view === 'messages' && <span>{i.text}</span>}
                <small>
                  {view !== 'messages' && `${who(i.author)}, `}
                  {new Date(i.createdAt).toLocaleString()}
                </small>
              </div>
              {view === 'files' && (
                <button onClick={() => run(() => workApi.download(i))}>Download</button>
              )}
              {(i.author?._id === me.id || i.author?._id === me._id || me.role === 'admin') && (
                <button
                  className="danger"
                  onClick={() => window.confirm('Delete this?') && run(() => workApi.remove(view, i._id))}
                >
                  Delete
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
