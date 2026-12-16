import { useCallback, useEffect, useState } from 'react';
import {
  createBoard,
  getBoardMembers,
  getFriends,
  getUserBoards,
  inviteToBoard,
} from '../api.js';
import { GroupIcon } from './icons.jsx';
import Timeline from './Timeline.jsx';
import { Avatar, DetailHeader, Status, UserLabel } from './ui.jsx';

function CreateBoardForm({ onCreated, onCancel }) {
  const [name, setName] = useState('');
  const [friends, setFriends] = useState([]);
  const [memberIds, setMemberIds] = useState([]);
  const [status, setStatus] = useState(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    getFriends()
      .then(setFriends)
      .catch((err) => setStatus({ ok: false, text: `Amici non caricati: ${err.message}` }));
  }, []);

  function toggleMember(id) {
    setMemberIds((ids) => (ids.includes(id) ? ids.filter((other) => other !== id) : [...ids, id]));
  }

  async function handleSubmit(e) {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName) return;
    setSaving(true);
    setStatus(null);
    try {
      await createBoard(trimmedName, memberIds);
      onCreated(trimmedName);
    } catch (err) {
      setStatus({ ok: false, text: `Bacheca non creata: ${err.message}` });
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="board-form">
      <label className="field">
        Nome della bacheca
        <input
          required
          maxLength={60}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="Es. Viaggi"
        />
      </label>
      <fieldset>
        <legend>Amici da aggiungere</legend>
        {!friends.length && <p className="small">Non hai ancora amici su Sniff.</p>}
        {friends.map((friend) => (
          <label key={friend.id} className="check">
            <input
              type="checkbox"
              checked={memberIds.includes(friend.id)}
              onChange={() => toggleMember(friend.id)}
            />
            <span>
              {friend.name} <span className="small">@{friend.username}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="button-row">
        <button type="submit" className="button" disabled={saving}>
          {saving ? 'Creo…' : 'Crea'}
        </button>
        <button type="button" className="button button-secondary" onClick={onCancel}>
          Annulla
        </button>
      </div>
      <Status status={status} />
    </form>
  );
}

// Scelta di un amico da aggiungere alla bacheca, filtrando per nome utente o nome.
function InviteFriend({ board, members, onInvited, onCancel }) {
  const [friends, setFriends] = useState(null); // null = in caricamento
  const [text, setText] = useState('');
  const [status, setStatus] = useState(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    getFriends()
      .then(setFriends)
      .catch((err) => setStatus({ ok: false, text: `Amici non caricati: ${err.message}` }));
  }, []);

  async function handleInvite(friend) {
    setSending(true);
    setStatus(null);
    try {
      await inviteToBoard(board.id, friend.id);
      await onInvited(friend);
    } catch (err) {
      setStatus({ ok: false, text: `Invito non riuscito: ${err.message}` });
      setSending(false);
    }
  }

  const query = text.trim().toLowerCase().replace(/^@/, '');
  const available = (friends ?? []).filter(({ id }) => !members.some((member) => member.id === id));
  const matches = available.filter(
    ({ name, username }) => username.includes(query) || name.toLowerCase().includes(query)
  );

  return (
    <div className="invite">
      <label className="section-label" htmlFor="invite-search">
        Aggiungi un amico
      </label>
      <div className="inline-form">
        <input
          id="invite-search"
          type="search"
          autoFocus
          autoCapitalize="none"
          autoComplete="off"
          spellCheck={false}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Nome utente"
        />
        <button className="button button-secondary" onClick={onCancel}>
          Chiudi
        </button>
      </div>
      <Status status={status} />
      {friends && !matches.length && (
        <p className="small search-empty">
          {available.length
            ? 'Nessun amico con questo nome utente.'
            : 'Non hai altri amici da aggiungere a questa bacheca.'}
        </p>
      )}
      <ul className="list">
        {matches.map((friend) => (
          <li key={friend.id} className="list-row">
            <Avatar src={friend.avatar_url} />
            <UserLabel user={friend} />
            <button className="button" disabled={sending} onClick={() => handleInvite(friend)}>
              Aggiungi
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function BoardDetail({ board, userId, onBack }) {
  const [members, setMembers] = useState(null); // null = in caricamento
  const [inviting, setInviting] = useState(false);
  const [status, setStatus] = useState(null);

  const loadMembers = useCallback(async () => {
    try {
      setMembers(await getBoardMembers(board.id));
    } catch (err) {
      setStatus({ ok: false, text: `Membri non caricati: ${err.message}` });
    }
  }, [board.id]);

  useEffect(() => {
    loadMembers();
  }, [loadMembers]);

  return (
    <>
      <DetailHeader title={board.name} onBack={onBack} backLabel="Torna alle bacheche" />
      {members && (
        <div className="board-members">
          <p className="small">
            {members
              .map(({ id, name }) => (String(id) === String(userId) ? 'Tu' : name))
              .join(', ')}
          </p>
          {!inviting && (
            <button
              className="button button-secondary"
              onClick={() => {
                setStatus(null);
                setInviting(true);
              }}
            >
              Aggiungi un amico
            </button>
          )}
        </div>
      )}
      {inviting && (
        <InviteFriend
          board={board}
          members={members}
          onCancel={() => setInviting(false)}
          onInvited={async (friend) => {
            await loadMembers();
            setInviting(false);
            setStatus({ ok: true, text: `${friend.name} ora fa parte della bacheca.` });
          }}
        />
      )}
      <Status status={status} />
      <Timeline boardId={board.id} userId={userId}>
        Scrivi un messaggio, oppure tocca "Condividi" su un articolo e scegli questa bacheca.
      </Timeline>
    </>
  );
}

// onFocusChange(true) chiede al Profilo di lasciare tutto lo spazio alla bacheca aperta.
export default function Boards({ userId, onFocusChange }) {
  const [boards, setBoards] = useState(null); // null = in caricamento
  const [selected, setSelected] = useState(null);
  const [creating, setCreating] = useState(false);
  const [status, setStatus] = useState(null);

  const load = useCallback(async () => {
    try {
      setBoards(await getUserBoards());
    } catch (err) {
      setStatus({ ok: false, text: `Bacheche non caricate: ${err.message}` });
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    onFocusChange(Boolean(selected));
    return () => onFocusChange(false);
  }, [selected, onFocusChange]);

  if (selected) {
    return <BoardDetail board={selected} userId={userId} onBack={() => setSelected(null)} />;
  }

  return (
    <>
      {creating ? (
        <CreateBoardForm
          onCancel={() => setCreating(false)}
          onCreated={(name) => {
            setCreating(false);
            setStatus({ ok: true, text: `Bacheca "${name}" creata.` });
            load();
          }}
        />
      ) : (
        <button
          className="button"
          onClick={() => {
            setStatus(null);
            setCreating(true);
          }}
        >
          Crea bacheca
        </button>
      )}
      <Status status={status} />

      <h3 className="section-label">Le tue bacheche</h3>
      {boards?.length === 0 && <p className="small">Non hai ancora bacheche.</p>}
      {boards?.length > 0 && (
        <ul className="list">
          {boards.map((board) => (
            <li key={board.id}>
              <button className="list-row" onClick={() => setSelected(board)}>
                <span className="board-icon">
                  <GroupIcon size={22} />
                </span>
                <span className="list-title">{board.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
