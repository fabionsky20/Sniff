import { useEffect, useRef, useState } from 'react';
import { addKeyword, getKeywords, removeKeyword } from '../api.js';
import { CloseIcon, StarIcon } from './icons.jsx';
import { Status } from './ui.jsx';

// Parole chiave preferite: si aggiungono, si tolgono e, toccandone una, si filtra la Home.
// `active` è quella che la sta filtrando, o null. onRemoved riceve la parola tolta.
export default function KeywordPanel({ active, onSelect, onRemoved, onClose }) {
  const dialogRef = useRef(null);
  const [keywords, setKeywords] = useState(null); // null = in caricamento
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState(null);

  useEffect(() => {
    if (!dialogRef.current.open) dialogRef.current.showModal();
  }, []);

  useEffect(() => {
    getKeywords()
      .then(setKeywords)
      .catch((err) => setStatus({ ok: false, text: `Parole chiave non caricate: ${err.message}` }));
  }, []);

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    setStatus(null);
    try {
      const added = await addKeyword(text);
      setKeywords((list) => [added, ...(list ?? []).filter(({ id }) => id !== added.id)]);
      setText('');
    } catch (err) {
      setStatus({ ok: false, text: `Parola chiave non aggiunta: ${err.message}` });
    } finally {
      setSaving(false);
    }
  }

  async function handleRemove({ id, keyword }) {
    setStatus(null);
    try {
      await removeKeyword(id);
      setKeywords((list) => list.filter((other) => other.id !== id));
      onRemoved(keyword);
    } catch (err) {
      setStatus({ ok: false, text: `Parola chiave non tolta: ${err.message}` });
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="filter-panel"
      aria-labelledby="keyword-title"
      onClose={onClose}
      onClick={(e) => e.target === dialogRef.current && dialogRef.current.close()}
    >
      <div className="filter-content">
        <div className="sheet-header">
          <h2 id="keyword-title">Parole chiave</h2>
          <button className="icon-button" onClick={() => dialogRef.current.close()} aria-label="Chiudi">
            <CloseIcon />
          </button>
        </div>
        <p className="small">
          Persone, luoghi o casi che vuoi seguire. Toccane una per vedere in Home solo i suoi articoli.
          Con la campanella puoi ricevere una notifica quando ne escono di nuovi.
        </p>
        <form onSubmit={handleSubmit}>
          <label className="section-label" htmlFor="keyword">
            Nuova parola chiave
          </label>
          <div className="inline-form">
            <input
              id="keyword"
              required
              minLength={2}
              maxLength={60}
              autoComplete="off"
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Es. Garlasco"
            />
            <button type="submit" className="button" disabled={saving}>
              Aggiungi
            </button>
          </div>
        </form>
        <Status status={status} />

        <h3 className="section-label">Le tue parole chiave</h3>
        {!keywords && !status && <p className="small">Carico le parole chiave…</p>}
        {keywords?.length === 0 && <p className="small">Non ne hai ancora salvata nessuna.</p>}
        <ul className="list">
          {keywords?.map((item) => (
            <li key={item.id} className="keyword-row">
              <button
                className="list-row"
                aria-pressed={item.keyword === active}
                onClick={() => {
                  onSelect(item.keyword);
                  dialogRef.current.close();
                }}
              >
                <StarIcon size={20} filled={item.keyword === active} />
                <span className="list-title">{item.keyword}</span>
              </button>
              <button
                className="icon-button"
                onClick={() => handleRemove(item)}
                aria-label={`Togli ${item.keyword}`}
              >
                <CloseIcon size={20} />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </dialog>
  );
}
