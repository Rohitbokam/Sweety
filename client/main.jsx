import React, { useEffect, useState, useCallback } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const slots = { fasting: 'Morning (fasting)', breakfast: 'After breakfast', lunch: 'After lunch', dinner: 'After dinner' };
const reports = [['daily', 'Daily'], ['monthToDate', 'Month to date'], ['previousMonth', 'Previous month']];

async function request(path, method = 'GET', body, signal) {
  const response = await fetch('/api' + path, {
    method, signal,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (response.status === 204) return;
  const data = await response.json();
  if (!response.ok) {
    const error = new Error(data.error || 'Request failed.');
    error.status = response.status;
    throw error;
  }
  return data;
}

function SignIn({ onSignIn }) {
  const [signUp, setSignUp] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    const details = Object.fromEntries(new FormData(event.currentTarget));
    setError('');
    setBusy(true);
    try {
      await request(signUp ? '/auth/register' : '/auth/login', 'POST', details);
      onSignIn(await request('/me'));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return <>
    <h2>{signUp ? 'Create an account' : 'Sign in'}</h2>
    <form key={String(signUp)} onSubmit={submit}>
      {signUp && <label>Name<input name="name" autoComplete="name" required /></label>}
      <label>Email<input name="email" type="email" autoComplete="email" required /></label>
      <label>Password<input name="password" type="password" minLength="8"
        autoComplete={signUp ? 'new-password' : 'current-password'} required /></label>
      <button disabled={busy}>{signUp ? 'Create account' : 'Sign in'}</button>
    </form>
    {error && <p role="alert">{error}</p>}
    <p><button disabled={busy} onClick={() => { setSignUp(!signUp); setError(''); }}>
      {signUp ? 'Back to sign in' : 'Create an account'}
    </button></p>
  </>;
}

function Journal({ session, onSignOut }) {
  const { today, user } = session;
  const [date, setDate] = useState(today);
  const [summary, setSummary] = useState(null);
  const [editing, setEditing] = useState(null);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState('');
  const [reportError, setReportError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setSummary(null);
    setReportError('');
    request('/reports?date=' + date, 'GET', undefined, controller.signal).then(setSummary).catch(err => {
      if (err.name === 'AbortError') return;
      if (err.status === 401) onSignOut();
      else setReportError(err.message);
    });
    return () => controller.abort();
  }, [date, refresh, onSignOut]);

  async function change(task) {
    setBusy(true);
    setError('');
    try { await task(); }
    catch (err) {
      if (err.status === 401) onSignOut();
      else setError(err.message);
    } finally { setBusy(false); }
  }

  function resetForm() {
    setEditing(null);
    setRefresh(value => value + 1);
  }

  function save(event) {
    event.preventDefault();
    const reading = Object.fromEntries(new FormData(event.currentTarget));
    change(async () => {
      if (editing) await request('/readings/' + editing.id, 'PUT', reading);
      else await request('/readings', 'POST', reading);
      setDate(reading.date);
      resetForm();
    });
  }

  function remove(reading) {
    if (!window.confirm('Delete this reading?')) return;
    change(async () => { await request('/readings/' + reading.id, 'DELETE'); resetForm(); });
  }

  return <>
    <p>{user.name} <button disabled={busy} onClick={() => change(async () => {
      await request('/auth/logout', 'POST'); onSignOut();
    })}>Sign out</button></p>
    <h2>Add or edit a reading</h2>
    <form key={editing?.id ?? date + '-' + refresh} onSubmit={save}>
      <label>Reading date<input name="date" type="date" defaultValue={editing?.date ?? date} min="1900-01-01" max={today} required /></label>
      <label>Time slot<select name="slot" defaultValue={editing?.slot}>
        {Object.entries(slots).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </select></label>
      <label>Glucose (mg/dL)<input name="value" type="number" min="40" max="600" step="1" defaultValue={editing?.value} required /></label>
      <button disabled={busy}>{editing ? 'Save changes' : 'Add reading'}</button>
      {editing && <button type="button" disabled={busy} onClick={() => setEditing(null)}>Cancel</button>}
    </form>
    {error && <p role="alert">{error}</p>}

    <h2>Reports</h2>
    <label>Report date<input type="date" value={date} min="1900-01-01" max={today} onChange={event => {
      const next = event.target.value;
      if (!next || next > today || next < '1900-01-01') return;
      setDate(next); setEditing(null);
    }} /></label>
    {reportError ? <p role="alert">{reportError} <button onClick={resetForm}>Retry</button></p> :
      !summary ? <p>Loading reports…</p> : <ul>{reports.map(([key, label]) => {
        const report = summary[key];
        const period = report.start === report.end ? report.start : report.start + ' to ' + report.end;
        return <li key={key}><strong>{label}:</strong> {period}<br />{report.count ?
          report.count + (report.count === 1 ? ' reading' : ' readings') + ' · Low ' + report.lowest +
          ' · High ' + report.highest + ' · Average ' + report.average.toFixed(1) + ' mg/dL' : 'No readings.'}</li>;
      })}</ul>}

    <h2>Daily readings</h2>
    {summary && (summary.daily.count ? <ul>{summary.daily.readings.map(reading => (
      <li key={reading.id}>{slots[reading.slot]}: {reading.value} mg/dL{' '}
        <button disabled={busy} aria-label={'Edit ' + slots[reading.slot]} onClick={() => { setEditing(reading); setError(''); }}>Edit</button>
        <button disabled={busy} aria-label={'Delete ' + slots[reading.slot]} onClick={() => remove(reading)}>Delete</button>
      </li>
    ))}</ul> : <p>No readings for this day.</p>)}
  </>;
}

function App() {
  const [session, setSession] = useState(undefined);
  const [error, setError] = useState('');
  const signOut = useCallback(() => setSession(null), []);
  useEffect(() => {
    request('/me').then(setSession).catch(err => {
      if (err.status === 401) setSession(null);
      else setError('Could not reach the server. Check that it is running, then reload.');
    });
  }, []);
  return <main>
    <h1>Sweety</h1>
    <p>Glucose tracker · Demo data only</p>
    {error ? <p role="alert">{error}</p> : session === undefined ? <p>Loading…</p> :
      session ? <Journal session={session} onSignOut={signOut} /> : <SignIn onSignIn={setSession} />}
  </main>;
}

createRoot(document.getElementById('root')).render(<App />);
