import { useState } from 'react';
import { addSource } from '../api.js';
import { Status } from './ui.jsx';

export default function AddSource({ onAdded }) {
  const [url, setUrl] = useState('');
  const [status, setStatus] = useState(null);
  const [adding, setAdding] = useState(false);

  async function handleSubmit(e) {
    e.preventDefault();
    setAdding(true);
    setStatus(null);
    try {
      const { rssFeedUrl } = await addSource(url);
      setUrl('');
      onAdded();
      setStatus({
        ok: true,
        text: rssFeedUrl
          ? 'Sito aggiunto. I suoi articoli arrivano in Home entro qualche minuto.'
          : 'Sito aggiunto. Non ha un feed RSS: proverò a ricavare gli articoli dalla homepage, ma il risultato cambia da sito a sito.',
      });
    } catch (err) {
      setStatus({ ok: false, text: `Sito non aggiunto: ${err.message}` });
    } finally {
      setAdding(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <label className="section-label" htmlFor="source-url">
        Aggiungi un sito da seguire
      </label>
      <div className="inline-form">
        <input
          id="source-url"
          type="text"
          inputMode="url"
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          required
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://www.repubblica.it"
        />
        <button type="submit" className="button" disabled={adding}>
          {adding ? 'Aggiungo…' : 'Aggiungi sito'}
        </button>
      </div>
      <Status status={status} />
    </form>
  );
}
