import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './style.css';

const statuses = ['Open', 'Under review', 'Assigned', 'Completed', 'Closed'];
const blank = () => ({ title: '', organization: '', domain: '', description: '', skills: '',
  contact_email: '', status: 'Open', team_size: 4, deadline: '' });

function Icon({ name, size = 18 }) {
  const paths = {
    plus: <path d="M12 5v14M5 12h14" />,
    search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m16 16 5 5" /></>,
    edit: <><path d="m4 20 4.5-1 11-11-3.5-3.5-11 11L4 20Z" /><path d="m14.5 6 3.5 3.5" /></>,
    trash: <><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13M10 10v7m4-7v7" /></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4m10-4v4M3 10h18" /></>,
    close: <path d="m6 6 12 12M18 6 6 18" />,
    arrow: <path d="m9 18 6-6-6-6" />,
    folder: <path d="M3 7a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v9H3Z" />,
  };
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>;
}

function Brand() {
  return <div className="brand">
    <div className="mark" aria-hidden="true"><svg viewBox="0 0 40 40" fill="none">
      <path d="M7 15 20 8l13 7-13 7L7 15Z" fill="#baf3d9" />
      <path d="M11 20v7l9 5 9-5v-7l-9 5-9-5Z" fill="#58cfa5" />
      <path d="M33 16v10" stroke="#baf3d9" strokeWidth="2" strokeLinecap="round" />
    </svg></div>
    <div><strong>NEC</strong><span>Placement Cell</span></div>
  </div>;
}

async function api(path, options = {}) {
  const response = await fetch('/api' + path, {
    ...options, headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers }
  });
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(data.error || 'Request failed. Please try again.');
    error.fields = data.fields;
    throw error;
  }
  return data;
}

function Modal({ children, onClose, title }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} onCancel={e => { e.preventDefault(); onClose(); }} className="dialog">
    <div className="dialog-head"><h2>{title}</h2>
      <button className="icon-button" aria-label="Close dialog" onClick={onClose}><Icon name="close" /></button>
    </div>{children}
  </dialog>;
}

function Editor({ item, onClose, onSaved }) {
  const [form, setForm] = useState(() => item ? { ...item, deadline: item.deadline || '' } : blank());
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  function update(key, value) { setForm(f => ({ ...f, [key]: value })); }
  async function submit(e) {
    e.preventDefault();
    setBusy(true); setErrors({}); setMessage('');
    try {
      await api('/opportunities' + (item ? '/' + item.id : ''), {
        method: item ? 'PUT' : 'POST', body: JSON.stringify({ ...form, deadline: form.deadline || null })
      });
      onSaved(item ? 'Opportunity updated.' : 'Opportunity added.');
    } catch (error) {
      setErrors(error.fields || {}); setMessage(error.message);
    } finally { setBusy(false); }
  }
  function field(key, label, props = {}) {
    return <label className={props.wide ? 'wide' : ''}>{label}
      <input value={form[key] ?? ''} onChange={e => update(key, key === 'team_size' ? Number(e.target.value) : e.target.value)}
        type={props.type || 'text'} required={props.required} maxLength={props.max}
        min={props.min} max={props.limit} aria-invalid={!!errors[key]} />
      {errors[key] && <small className="field-error">{errors[key]}</small>}
    </label>;
  }
  return <Modal title={item ? 'Edit opportunity' : 'Add opportunity'} onClose={() => !busy && onClose()}>
    <form onSubmit={submit}>
      <p className="form-intro">Enter the details for a final-year IT capstone opportunity.</p>
      {message && <p className="alert" role="alert">{message}</p>}
      <div className="form-grid">
        {field('title', 'Project title *', { wide: true, required: true, max: 180 })}
        {field('organization', 'Organization *', { required: true, max: 160 })}
        {field('domain', 'Domain *', { required: true, max: 100 })}
        <label className="wide">Description *
          <textarea required maxLength={4000} rows="3" value={form.description}
            onChange={e => update('description', e.target.value)} aria-invalid={!!errors.description} />
          {errors.description && <small className="field-error">{errors.description}</small>}
        </label>
        {field('skills', 'Skills / technologies', { wide: true, max: 1000 })}
        {field('contact_email', 'Contact email', { type: 'email', max: 254 })}
        {field('deadline', 'Application deadline', { type: 'date' })}
        {field('team_size', 'Team size', { type: 'number', required: true, min: 1, limit: 20 })}
        <label>Status<select value={form.status} onChange={e => update('status', e.target.value)}>
          {statuses.map(s => <option key={s}>{s}</option>)}
        </select></label>
      </div>
      <div className="dialog-actions"><button type="button" className="secondary" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="primary" disabled={busy}>{busy ? 'Saving…' : item ? 'Save changes' : 'Add opportunity'}</button></div>
    </form>
  </Modal>;
}

function App() {
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('');
  const [revision, setRevision] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [editor, setEditor] = useState(null);
  const [viewing, setViewing] = useState(null);
  const [deleting, setDeleting] = useState(null);
  const [busy, setBusy] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  useEffect(() => {
    const timer = setTimeout(() => { setQuery(search); setPage(1); }, 300);
    return () => clearTimeout(timer);
  }, [search]);
  useEffect(() => {
    let active = true;
    setLoading(true); setError('');
    const params = new URLSearchParams({ q: query, status, page: String(page) });
    api('/opportunities?' + params).then(data => {
      if (!active) return;
      if (page > Math.max(1, Math.ceil(data.total / 20))) {
        setPage(Math.max(1, Math.ceil(data.total / 20))); return;
      }
      setItems(data.items); setTotal(data.total);
    }).catch(e => { if (active) setError(e.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [query, status, page, revision]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(''), 4000);
    return () => clearTimeout(timer);
  }, [notice]);
  function saved(message) {
    setEditor(null); setNotice(message); setPage(1); setRevision(r => r + 1);
  }
  async function remove() {
    setBusy(true); setDeleteError('');
    try {
      await api('/opportunities/' + deleting.id + '?version=' + deleting.version, { method: 'DELETE' });
      setDeleting(null); setNotice('Opportunity deleted.'); setRevision(r => r + 1);
    } catch (e) { setDeleteError(e.message); }
    finally { setBusy(false); }
  }
  return <>
    <header className="topbar"><div className="shell nav"><Brand />
      <div className="campus">Kovilpatti campus <span> / </span> Information Technology</div>
    </div></header>
    <main className="shell">
      <section className="hero">
        <div><div className="eyebrow"><span className="dot" /> FINAL YEAR · INFORMATION TECHNOLOGY</div>
          <h1>Capstone opportunities</h1>
          <p>Manage project opportunities for NEC students in one place.</p>
        </div>
        <button className="primary add" onClick={() => setEditor({})}><Icon name="plus" /> Add opportunity</button>
      </section>
      <section className="register">
        <div className="register-head"><div><h2>Opportunity register</h2>
          <p>{loading ? 'Loading opportunities…' : `${total} matching ${total === 1 ? 'opportunity' : 'opportunities'}`}</p></div>
          <div className="filters">
            <div className="search"><Icon name="search" /><input aria-label="Search opportunities"
              placeholder="Search projects, domains…" value={search} onChange={e => setSearch(e.target.value)} /></div>
            <select aria-label="Filter by status" value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}>
              <option value="">All statuses</option>{statuses.map(s => <option key={s}>{s}</option>)}
            </select>
          </div>
        </div>
        {notice && <div className="notice" role="status">{notice}</div>}
        {error ? <div className="empty" role="alert"><p>{error}</p>
          <button className="secondary" onClick={() => setRevision(r => r + 1)}>Retry</button></div>
        : loading ? <div className="empty">Loading…</div>
        : !items.length ? <div className="empty"><Icon name="folder" size={28} /><p>No matching opportunities.</p>
          <button className="secondary" onClick={() => { setSearch(''); setQuery(''); setStatus(''); setPage(1); }}>Clear filters</button></div>
        : <div className="table-wrap"><table><thead><tr>
          <th>Project / organization</th><th>Domain</th><th>Status</th><th>Deadline</th><th>Actions</th>
        </tr></thead><tbody>{items.map(item => <tr key={item.id}>
          <td><button className="project-link" onClick={() => setViewing(item)}>{item.title}</button>
            <div className="sub">{item.organization}{item.is_sample && <span className="sample">Sample</span>}</div></td>
          <td>{item.domain}</td><td><span className={'status s-' + item.status.toLowerCase().replaceAll(' ', '-')}>{item.status}</span></td>
          <td><span className="date"><Icon name="calendar" size={15} />{item.deadline || '—'}</span></td>
          <td><div className="actions">
            <button className="icon-button" aria-label={'Edit ' + item.title} onClick={() => setEditor(item)}><Icon name="edit" /></button>
            <button className="icon-button danger" aria-label={'Delete ' + item.title} onClick={() => { setDeleting(item); setDeleteError(''); }}><Icon name="trash" /></button>
          </div></td>
        </tr>)}</tbody></table></div>}
        {!loading && !error && total > 0 && <div className="pagination">
          <span>Page {page} of {Math.max(1, Math.ceil(total / 20))}</span>
          <div><button className="secondary" disabled={page === 1} onClick={() => setPage(p => p - 1)}>Previous</button>
            <button className="secondary" disabled={page * 20 >= total} onClick={() => setPage(p => p + 1)}>Next</button></div>
        </div>}
      </section>
      <footer>National Engineering College, Kovilpatti <span>·</span> Information Technology</footer>
    </main>
    {editor && <Editor item={editor.id ? editor : null} onClose={() => setEditor(null)} onSaved={saved} />}
    {viewing && <Modal title="Opportunity details" onClose={() => setViewing(null)}>
      <h3 className="detail-title">{viewing.title}</h3>
      <p className="detail-description">{viewing.description}</p>
      <dl className="details">
        {Object.entries({ Organization: viewing.organization, Domain: viewing.domain,
          Skills: viewing.skills, Contact: viewing.contact_email, Status: viewing.status,
          'Team size': viewing.team_size, Deadline: viewing.deadline }).map(([label, value]) =>
          <React.Fragment key={label}><dt>{label}</dt><dd>{value || '—'}</dd></React.Fragment>)}
      </dl>
      <div className="dialog-actions"><button className="secondary" onClick={() => setViewing(null)}>Close</button>
        <button className="primary" onClick={() => { setEditor(viewing); setViewing(null); }}>Edit opportunity</button></div>
    </Modal>}
    {deleting && <Modal title="Delete opportunity?" onClose={() => !busy && setDeleting(null)}>
      <p>Delete <strong>{deleting.title}</strong>? This cannot be undone.</p>
      {deleteError && <p className="alert" role="alert">{deleteError}</p>}
      <div className="dialog-actions"><button className="secondary" disabled={busy} onClick={() => setDeleting(null)}>Cancel</button>
        <button className="delete" disabled={busy} onClick={remove}>{busy ? 'Deleting…' : 'Delete'}</button></div>
    </Modal>}
  </>;
}

createRoot(document.getElementById('root')).render(<App />);
