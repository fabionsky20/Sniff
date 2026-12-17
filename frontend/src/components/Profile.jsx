import { useEffect, useState } from 'react';
import { getTopics } from '../api.js';
import { categoryColor } from '../format.js';
import Boards from './Boards.jsx';
import Friends from './Friends.jsx';
import SavedArticles from './SavedArticles.jsx';
import Settings from './Settings.jsx';
import { Avatar } from './ui.jsx';

const TABS = [
  { id: 'salvati', label: 'Articoli salvati', Component: SavedArticles },
  { id: 'amici', label: 'Amici', Component: Friends },
  { id: 'bacheche', label: 'Bacheche', Component: Boards },
  { id: 'impostazioni', label: 'Impostazioni', Component: Settings },
];

// Da dove il server ha ricavato gli argomenti.
const TOPIC_SOURCES = {
  saved: 'Dagli articoli che hai salvato',
  followed: 'Dai siti che segui',
};

function Topics() {
  const [topics, setTopics] = useState(null); // null = in caricamento

  useEffect(() => {
    getTopics()
      .then(setTopics)
      .catch(() => setTopics({ categories: [] }));
  }, []);

  return (
    <section className="topics">
      <h3 className="section-label">Gli argomenti che leggi di più</h3>
      {topics?.categories.length === 0 && (
        <p className="small">Aggiungi un sito o salva qualche articolo per vederli qui.</p>
      )}
      {topics?.categories.length > 0 && (
        <>
          <ul className="topic-list">
            {topics.categories.map((tag) => (
              <li key={tag} style={{ '--category': categoryColor(tag) }}>
                {tag}
              </li>
            ))}
          </ul>
          <p className="small">{TOPIC_SOURCES[topics.source]}</p>
        </>
      )}
    </section>
  );
}

// `user` è null finché il profilo non è caricato; onUserChange riceve i dati modificati.
export default function Profile({
  userId,
  user,
  initialTab = TABS[0].id,
  onUserChange,
  onInterestsChange,
  onSourceRemoved,
  onLogout,
}) {
  const [tab, setTab] = useState(initialTab);
  const [focused, setFocused] = useState(false); // una bacheca aperta occupa tutta la pagina
  const { Component } = TABS.find(({ id }) => id === tab);

  return (
    <div className="padded">
      {!focused && (
        <>
          <div className="profile-header">
            <Avatar src={user?.avatar_url} size={72} />
            <div className="profile-name">
              <h2>{user?.name ?? 'Il tuo profilo'}</h2>
              {user?.username && <p className="small">@{user.username}</p>}
            </div>
            <button className="button button-secondary" onClick={onLogout}>
              Esci
            </button>
          </div>
          <Topics />

          <div className="tabs">
            {TABS.map(({ id, label }) => (
              <button key={id} className="tab" onClick={() => setTab(id)} aria-pressed={tab === id}>
                {label}
              </button>
            ))}
          </div>
        </>
      )}
      <div className={focused ? undefined : 'tab-content'}>
        <Component
          userId={userId}
          user={user}
          onUserChange={onUserChange}
          onInterestsChange={onInterestsChange}
          onFocusChange={setFocused}
          onSourceRemoved={onSourceRemoved}
        />
      </div>
    </div>
  );
}
