import { useEffect, useState } from 'react';
import { getChats, openChat } from '../api.js';
import { timeAgo } from '../format.js';
import Timeline from './Timeline.jsx';
import { Avatar, DetailHeader, EmptyState, Status } from './ui.jsx';

function ChatDetail({ chat, userId, onBack }) {
  return (
    <div className="padded">
      <DetailHeader
        title={chat.friend_name}
        avatar={<Avatar src={chat.friend_avatar_url} size={36} />}
        onBack={onBack}
        backLabel="Torna alle chat"
      />
      <Timeline
        boardId={chat.board_id}
        createBoard={() => openChat(chat.friend_id)}
        userId={userId}
        canWrite={chat.is_friend}
      >
        {chat.is_friend
          ? `Scrivi un messaggio, oppure tocca "Condividi" su un articolo e scegli ${chat.friend_name}.`
          : 'Non siete più amici.'}
      </Timeline>
      {!chat.is_friend && (
        <p className="small">Non siete più amici: puoi rileggere la chat, ma non scrivere.</p>
      )}
    </div>
  );
}

// Una chat è una bacheca a due, una per ogni amico. Il server la crea al primo invio,
// ma l'amico compare nell'elenco già da prima.
export default function Chats({ userId, onAddFriend }) {
  const [chats, setChats] = useState(null); // null = in caricamento
  const [selected, setSelected] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (selected) return; // al ritorno dal dettaglio l'elenco si aggiorna
    getChats()
      .then(setChats)
      .catch((err) => setError({ ok: false, text: `Chat non caricate: ${err.message}` }));
  }, [selected]);

  if (selected) {
    return <ChatDetail chat={selected} userId={userId} onBack={() => setSelected(null)} />;
  }

  return (
    <div className="padded">
      <h2 className="page-title">Chat</h2>
      <Status status={error} />
      {!chats && !error && <p className="small">Carico le chat…</p>}
      {chats?.length === 0 && (
        <EmptyState title="Ancora nessuna chat">
          Qui parli con un amico degli articoli che vi mandate. Per iniziare, aggiungi un amico.
          <button className="button" onClick={onAddFriend}>
            Aggiungi un amico
          </button>
        </EmptyState>
      )}
      {chats?.length > 0 && (
        <ul className="list">
          {chats.map((chat) => (
            <li key={chat.friend_id}>
              <button className="list-row" onClick={() => setSelected(chat)}>
                <Avatar src={chat.friend_avatar_url} size={48} />
                <span className="list-text">
                  <span className="list-title">{chat.friend_name}</span>
                  <span className="list-preview">
                    {chat.last_text
                      ? `${String(chat.last_user_id) === String(userId) ? 'Tu: ' : ''}${chat.last_text}`
                      : 'Scrivi il primo messaggio'}
                  </span>
                </span>
                <span className="list-time">{timeAgo(chat.last_at)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
