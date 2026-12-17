import { useRef, useState } from 'react';
import { setInterests } from '../api.js';
import { toggle } from '../filters.js';
import { CATEGORIES, capitalize, categoryColor } from '../format.js';
import { Status } from './ui.jsx';

// Gli argomenti che compaiono nella Home, una casella per categoria. `interests` è null finché
// l'utente non li sceglie: valgono tutti. onChange riceve il nuovo valore appena è salvato.
export default function Interests({ interests, onChange }) {
  const [selected, setSelected] = useState(interests ?? CATEGORIES);
  const [status, setStatus] = useState(null);
  const saved = useRef(selected);
  const lastSave = useRef(Promise.resolve());
  const saveCount = useRef(0);

  function handleToggle(category) {
    const next = toggle(selected, category);
    if (!next.length) {
      setStatus({ ok: false, text: 'Lascia almeno un argomento, altrimenti la Home resta vuota.' });
      return;
    }
    setSelected(next);
    setStatus(null);
    // Un salvataggio alla volta: con più tocchi ravvicinati deve restare l'ultimo.
    const count = ++saveCount.current;
    lastSave.current = lastSave.current.then(async () => {
      try {
        const result = await setInterests(next);
        saved.current = next;
        onChange(result.interests);
        setStatus({ ok: true, text: 'Salvato.' });
      } catch (err) {
        if (count !== saveCount.current) return; // ne segue un altro, con le scelte più recenti
        setSelected(saved.current);
        setStatus({ ok: false, text: `Argomenti non salvati: ${err.message}` });
      }
    });
  }

  return (
    <fieldset className="interests">
      <legend className="section-label">I tuoi argomenti</legend>
      <p className="small">Nella Home trovi solo questi, da tutti i siti che segui.</p>
      <div className="interest-list">
        {CATEGORIES.map((category) => (
          <label key={category} className="check" style={{ '--category': categoryColor(category) }}>
            <input
              type="checkbox"
              checked={selected.includes(category)}
              onChange={() => handleToggle(category)}
            />
            <span className="interest-name">{capitalize(category)}</span>
          </label>
        ))}
      </div>
      <Status status={status} />
    </fieldset>
  );
}
