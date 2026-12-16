import { removeSource } from '../api.js';
import { getSiteLabel } from '../format.js';
import { RemovableRow } from './ui.jsx';

// `sources` è null finché l'elenco non è caricato.
export default function FollowedSites({ sources, onRemoved }) {
  const sorted = [...(sources ?? [])].sort((a, b) =>
    getSiteLabel(a.url).localeCompare(getSiteLabel(b.url))
  );

  return (
    <section>
      <h3 className="section-label">I tuoi siti{sources?.length > 0 && ` (${sources.length})`}</h3>
      {sources?.length === 0 && <p className="small">Non segui ancora nessun sito.</p>}
      <ul className="list">
        {sorted.map((source) => (
          <RemovableRow
            key={source.id}
            title={getSiteLabel(source.url)}
            onRemove={async () => {
              await removeSource(source.id);
              await onRemoved(source.id);
            }}
          />
        ))}
      </ul>
    </section>
  );
}
