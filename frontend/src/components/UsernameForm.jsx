import { useState } from 'react';
import { setUsername } from '../api.js';
import { Status } from './ui.jsx';

// Campo per confermare o cambiare il nome utente, usato al primo accesso e nelle impostazioni.
// onSaved riceve il nome salvato.
export default function UsernameForm({ user, submitLabel = 'Salva', onSaved }) {
  const [value, setValue] = useState(user.username ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const { username } = await setUsername(value);
      setValue(username);
      onSaved(username);
    } catch (err) {
      setError({ ok: false, text: err.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <label className="section-label" htmlFor="username">
        Il tuo nome utente
      </label>
      <div className="inline-form">
        <input
          id="username"
          required
          maxLength={21}
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <button type="submit" className="button" disabled={saving}>
          {submitLabel}
        </button>
      </div>
      <Status status={error} />
    </form>
  );
}
