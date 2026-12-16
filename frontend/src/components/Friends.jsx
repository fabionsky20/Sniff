import { useCallback, useEffect, useState } from 'react';
import {
  acceptFriendRequest,
  getFriends,
  getPendingFriends,
  removeFriendship,
  searchUsers,
  sendFriendRequest,
} from '../api.js';
import { Avatar, RemovableRow, Status, UserLabel } from './ui.jsx';

const RELATION_LABELS = {
  friend: 'Già amici',
  sent: 'Richiesta inviata',
  received: 'Richiesta ricevuta',
};

function FriendSearch({ onRequested }) {
  const [text, setText] = useState('');
  const [results, setResults] = useState(null); // null = nessuna ricerca fatta
  const [status, setStatus] = useState(null);

  async function handleSearch(e) {
    e.preventDefault();
    setStatus(null);
    try {
      setResults(await searchUsers(text));
    } catch (err) {
      setStatus({ ok: false, text: `Ricerca non riuscita: ${err.message}` });
    }
  }

  async function handleRequest(person) {
    setStatus(null);
    try {
      await sendFriendRequest(person.id);
      setStatus({ ok: true, text: `Richiesta inviata a ${person.name}.` });
      setResults(await searchUsers(text));
    } catch (err) {
      setStatus({ ok: false, text: `Richiesta non inviata: ${err.message}` });
      onRequested(); // forse nel frattempo è arrivata una richiesta da quella persona
    }
  }

  return (
    <>
      <form onSubmit={handleSearch}>
        <label className="section-label" htmlFor="friend-search">
          Cerca un amico
        </label>
        <div className="inline-form">
          <input
            id="friend-search"
            type="search"
            required
            minLength={2}
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setResults(null);
            }}
            placeholder="Nome utente o email"
          />
          <button type="submit" className="button">
            Cerca
          </button>
        </div>
      </form>
      <Status status={status} />
      {results?.length === 0 && (
        <p className="small search-empty">
          Nessun utente trovato. Scrivi l'inizio del nome utente o l'email completa.
        </p>
      )}
      {results?.length > 0 && (
        <ul className="list">
          {results.map((person) => (
            <li key={person.id} className="list-row">
              <Avatar src={person.avatar_url} />
              <UserLabel user={person} />
              {person.relation ? (
                <span className="small row-state">{RELATION_LABELS[person.relation]}</span>
              ) : (
                <button className="button" onClick={() => handleRequest(person)}>
                  Aggiungi
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

export default function Friends() {
  const [pending, setPending] = useState([]);
  const [friends, setFriends] = useState([]);
  const [status, setStatus] = useState(null);

  const load = useCallback(async () => {
    try {
      const [pendingList, friendList] = await Promise.all([
        getPendingFriends(),
        getFriends(),
      ]);
      setPending(pendingList);
      setFriends(friendList);
    } catch (err) {
      setStatus({ ok: false, text: `Amici non caricati: ${err.message}` });
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function answer(send, message) {
    setStatus(null);
    try {
      await send();
      setStatus({ ok: true, text: message });
      await load();
    } catch (err) {
      setStatus({ ok: false, text: `Operazione non riuscita: ${err.message}` });
    }
  }

  return (
    <>
      <FriendSearch onRequested={load} />
      <Status status={status} />

      {pending.length > 0 && (
        <>
          <h3 className="section-label">Richieste in arrivo</h3>
          <ul className="list">
            {pending.map((person) => (
              <li key={person.id} className="list-row list-row-wrap">
                <Avatar src={person.avatar_url} />
                <UserLabel user={person} />
                <span className="button-row">
                  <button
                    className="button button-secondary"
                    onClick={() =>
                      answer(() => removeFriendship(person.id), 'Richiesta rifiutata.')
                    }
                  >
                    Rifiuta
                  </button>
                  <button
                    className="button"
                    onClick={() =>
                      answer(
                        () => acceptFriendRequest(person.id),
                        `Ora tu e ${person.name} siete amici.`
                      )
                    }
                  >
                    Accetta
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </>
      )}

      <h3 className="section-label">I tuoi amici</h3>
      {!friends.length && (
        <p className="small">Non hai ancora amici su Sniff. Puoi aggiungere chi ha già fatto l'accesso.</p>
      )}
      {friends.length > 0 && (
        <ul className="list">
          {friends.map((friend) => (
            <RemovableRow
              key={friend.id}
              icon={<Avatar src={friend.avatar_url} />}
              title={friend.name}
              subtitle={`@${friend.username}`}
              onRemove={async () => {
                await removeFriendship(friend.id);
                await load();
              }}
            />
          ))}
        </ul>
      )}
    </>
  );
}
