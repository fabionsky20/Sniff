import { useState } from 'react';
import { BackIcon, CloseIcon, PersonIcon } from './icons.jsx';

// Piccoli elementi condivisi tra le sezioni.

// Messaggio di esito: status = { ok, text } oppure null.
export function Status({ status }) {
  if (!status) return null;
  return (
    <p role="status" className={`status ${status.ok ? 'status-ok' : 'status-error'}`}>
      {status.text}
    </p>
  );
}

// Foto dell'utente, oppure un'icona persona se manca o non si carica.
export function Avatar({ src, size = 40 }) {
  const [failedSrc, setFailedSrc] = useState(null);
  return (
    <span className="avatar" style={{ width: size, height: size }}>
      {src && src !== failedSrc ? (
        <img src={src} alt="" referrerPolicy="no-referrer" onError={() => setFailedSrc(src)} />
      ) : (
        <PersonIcon size={Math.round(size * 0.6)} />
      )}
    </span>
  );
}

// Nome e nome utente di una persona, dentro una riga di elenco.
export function UserLabel({ user }) {
  return (
    <span className="list-text">
      <span className="list-title">{user.name}</span>
      <span className="list-preview">@{user.username}</span>
    </span>
  );
}

// Riga di elenco con una X per toglierla, che chiede conferma nella riga stessa.
// onRemove fa la rimozione e aggiorna l'elenco.
export function RemovableRow({ icon, title, subtitle, onRemove }) {
  const [confirming, setConfirming] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState(null);

  async function handleRemove() {
    setRemoving(true);
    setError(null);
    try {
      await onRemove();
    } catch (err) {
      setError({ ok: false, text: `Non rimosso: ${err.message}` });
    } finally {
      setRemoving(false);
    }
  }

  return (
    <li>
      <div className="list-row list-row-wrap removable-row">
        {icon}
        <span className="list-text">
          <span className="list-title">{confirming ? `Rimuovere ${title}?` : title}</span>
          {subtitle && !confirming && <span className="list-preview">{subtitle}</span>}
        </span>
        {confirming ? (
          <span className="button-row">
            <button
              className="button button-secondary"
              onClick={() => setConfirming(false)}
              disabled={removing}
              autoFocus
            >
              Annulla
            </button>
            <button className="button button-danger" onClick={handleRemove} disabled={removing}>
              {removing ? 'Rimuovo…' : 'Rimuovi'}
            </button>
          </span>
        ) : (
          <button
            className="icon-button"
            onClick={() => setConfirming(true)}
            aria-label={`Rimuovi ${title}`}
          >
            <CloseIcon size={20} />
          </button>
        )}
      </div>
      <Status status={error} />
    </li>
  );
}

export function EmptyState({ title, children }) {
  return (
    <div className="empty">
      <p className="empty-title">{title}</p>
      {children && <p>{children}</p>}
    </div>
  );
}

// Intestazione di una pagina di dettaglio, con il pulsante per tornare indietro.
export function DetailHeader({ title, avatar, onBack, backLabel }) {
  return (
    <div className="detail-header">
      <button className="icon-button" onClick={onBack} aria-label={backLabel}>
        <BackIcon />
      </button>
      {avatar}
      <h2>{title}</h2>
    </div>
  );
}
