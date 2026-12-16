import { useEffect, useRef, useState } from 'react';
import { getFriends, getUserBoards, shareArticleToBoard, shareArticleWithFriend } from '../api.js';
import { CloseIcon, GroupIcon } from './icons.jsx';
import { Avatar, EmptyState, Status } from './ui.jsx';

// Pannello per condividere un articolo con un amico (chat a due) o in una bacheca di gruppo.
export default function ShareSheet({ article, onClose, onShared }) {
  const dialogRef = useRef(null);
  const [targets, setTargets] = useState(null); // null = in caricamento
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState(null);

  useEffect(() => {
    if (!dialogRef.current.open) dialogRef.current.showModal();
  }, []);

  useEffect(() => {
    Promise.all([getFriends(), getUserBoards()])
      .then(([friends, boards]) => setTargets({ friends, boards }))
      .catch((err) => setStatus({ ok: false, text: `Elenco non caricato: ${err.message}` }));
  }, []);

  async function share(send, message) {
    setSending(true);
    setStatus(null);
    try {
      await send();
      onShared(message);
    } catch (err) {
      setStatus({ ok: false, text: `Articolo non condiviso: ${err.message}` });
      setSending(false);
    }
  }

  const isEmpty = targets && !targets.friends.length && !targets.boards.length;

  return (
    <dialog
      ref={dialogRef}
      className="sheet"
      aria-labelledby="share-title"
      onClose={onClose}
      onClick={(e) => e.target === dialogRef.current && dialogRef.current.close()}
    >
      <div className="sheet-content">
        <div className="sheet-header">
          <h2 id="share-title">Condividi con</h2>
          <button className="icon-button" onClick={() => dialogRef.current.close()} aria-label="Chiudi">
            <CloseIcon />
          </button>
        </div>
        <p className="sheet-article">{article.title}</p>
        <Status status={status} />
        {!targets && !status && <p className="small">Carico amici e bacheche…</p>}
        {isEmpty && (
          <EmptyState title="Nessuno con cui condividere">
            Aggiungi un amico o crea una bacheca dal tuo profilo.
          </EmptyState>
        )}

        {targets?.friends.length > 0 && (
          <>
            <h3 className="section-label">Amici</h3>
            <ul className="list">
              {targets.friends.map((friend) => (
                <li key={friend.id}>
                  <button
                    className="list-row"
                    disabled={sending}
                    onClick={() =>
                      share(
                        () => shareArticleWithFriend(friend.id, article.id),
                        `Inviato a ${friend.name}`
                      )
                    }
                  >
                    <Avatar src={friend.avatar_url} />
                    <span className="list-title">{friend.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}

        {targets?.boards.length > 0 && (
          <>
            <h3 className="section-label">Bacheche</h3>
            <ul className="list">
              {targets.boards.map((board) => (
                <li key={board.id}>
                  <button
                    className="list-row"
                    disabled={sending}
                    onClick={() =>
                      share(
                        () => shareArticleToBoard(board.id, article.id),
                        `Condiviso in ${board.name}`
                      )
                    }
                  >
                    <span className="board-icon">
                      <GroupIcon size={22} />
                    </span>
                    <span className="list-title">{board.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </dialog>
  );
}
