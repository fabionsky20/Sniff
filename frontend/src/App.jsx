import { useEffect, useState } from 'react';
import { getUser } from './api.js';
import Chats from './components/Chats.jsx';
import Feed from './components/Feed.jsx';
import KeywordPanel from './components/KeywordPanel.jsx';
import { ActiveFilters, FilterPanel } from './components/Filters.jsx';
import Login from './components/Login.jsx';
import Notifications from './components/Notifications.jsx';
import NotifiedArticle from './components/NotifiedArticle.jsx';
import Profile from './components/Profile.jsx';
import {
  BellIcon,
  ChatIcon,
  CompassIcon,
  FilterIcon,
  HomeIcon,
  PersonIcon,
  StarIcon,
} from './components/icons.jsx';
import { Avatar } from './components/ui.jsx';
import { NO_FILTERS, hasFilters, loadFilters, saveFilters } from './filters.js';
import { CATEGORIES } from './format.js';
import { syncPush } from './push.js';
import { endSession, loadSession } from './session.js';

const reload = () => location.reload();

// Una notifica toccata ad app chiusa la apre con l'articolo nell'indirizzo (vedi push-sw.js).
function getNotifiedArticle() {
  return new URLSearchParams(location.search).get('articolo');
}

const NAV_ITEMS = [
  { id: 'home', label: 'Home', Icon: HomeIcon },
  { id: 'consigliati', label: 'Consigliati', Icon: CompassIcon },
  { id: 'chat', label: 'Chat', Icon: ChatIcon },
  { id: 'profilo', label: 'Profilo', Icon: PersonIcon }, // o la foto dell'utente, se c'è
];

// `onOpenFilters` è presente solo nella Home, l'unica sezione con i filtri.
function TopBar({ filtered, onOpenFilters, keyword, onOpenKeywords }) {
  const [showNotice, setShowNotice] = useState(false);
  return (
    <header className="top-bar">
      <div className="bar-content">
        <h1 className="brand">
          Sniff
        </h1>
        <div className="top-actions">
          {onOpenFilters && (
            <button
              className={`icon-button ${filtered ? 'has-filters' : ''}`}
              aria-label={filtered ? 'Filtri (attivi)' : 'Filtri'}
              aria-haspopup="dialog"
              onClick={onOpenFilters}
            >
              <FilterIcon />
            </button>
          )}
          <button
            className="icon-button"
            aria-label="Parole chiave"
            aria-haspopup="dialog"
            onClick={onOpenKeywords}
          >
            <StarIcon filled={Boolean(keyword)} />
          </button>
          <button
            className="icon-button"
            aria-label="Notifiche"
            aria-expanded={showNotice}
            onClick={() => setShowNotice((shown) => !shown)}
          >
            <BellIcon />
          </button>
        </div>
        {showNotice && <Notifications />}
      </div>
    </header>
  );
}

export default function App() {
  const [userId] = useState(() => loadSession()?.userId);
  const [user, setUser] = useState(null);
  // visit cambia a ogni tocco sulla barra: ritoccare una sezione la riporta all'inizio.
  const [{ section, visit, profileTab }, setView] = useState({ section: 'home', visit: 0 });
  const [filters, setFilters] = useState(() => loadFilters(userId));
  const [showFilters, setShowFilters] = useState(false);
  const [showKeywords, setShowKeywords] = useState(false);
  const [notifiedId, setNotifiedId] = useState(getNotifiedArticle);

  useEffect(() => {
    if (!userId) return;
    getUser()
      .then(setUser)
      .catch((err) => console.error('Profilo non caricato:', err.message));
    syncPush().catch((err) => console.error('Notifiche non sincronizzate:', err.message));
    if (notifiedId) history.replaceState(null, '', '/'); // ricaricando non deve ricomparire
  }, [userId]);

  // Notifica toccata con l'app già aperta.
  useEffect(() => {
    function handleMessage({ data }) {
      if (data?.type !== 'open-article') return;
      openSection('home');
      setNotifiedId(data.articleId ?? null);
    }
    navigator.serviceWorker?.addEventListener('message', handleMessage);
    return () => navigator.serviceWorker?.removeEventListener('message', handleMessage);
  }, []);

  if (!userId) return <Login onLogin={reload} />;

  function openSection(id, profileTab) {
    setView((view) => ({ section: id, visit: view.visit + 1, profileTab }));
    setNotifiedId(null);
    window.scrollTo(0, 0);
  }

  function changeFilters(next) {
    setFilters(next);
    saveFilters(userId, next);
    window.scrollTo(0, 0);
  }

  return (
    <>
      <TopBar
        key={`bar-${visit}`}
        filtered={hasFilters(filters)}
        keyword={filters.keyword}
        onOpenKeywords={() => setShowKeywords(true)}
        onOpenFilters={section === 'home' ? () => setShowFilters(true) : undefined}
      />
      {showFilters && (
        <FilterPanel
          interests={user && (user.interests ?? CATEGORIES)}
          filters={filters}
          onChange={changeFilters}
          onClose={() => setShowFilters(false)}
        />
      )}
      {showKeywords && (
        <KeywordPanel
          active={filters.keyword}
          onSelect={(keyword) => {
            // Parte da capo: un giorno o un sito scelti prima nasconderebbero dei risultati.
            changeFilters({ ...NO_FILTERS, keyword });
            openSection('home');
          }}
          onRemoved={(keyword) => {
            if (keyword === filters.keyword) changeFilters({ ...filters, keyword: null });
          }}
          onClose={() => setShowKeywords(false)}
        />
      )}
      <main className="page" key={visit}>
        {section === 'home' && (
          <>
            {notifiedId && (
              <NotifiedArticle
                key={notifiedId}
                articleId={notifiedId}
                onClose={() => setNotifiedId(null)}
              />
            )}
            <ActiveFilters filters={filters} onChange={changeFilters} />
            <Feed
              key={JSON.stringify(filters)}
              kind="preferiti"
              filters={filters}
              hasInterests={Boolean(user?.interests)}
              onOpenSettings={() => openSection('profilo', 'impostazioni')}
              onClearFilters={() => changeFilters(NO_FILTERS)}
            />
          </>
        )}
        {section === 'consigliati' && <Feed kind="consigliati" />}
        {section === 'chat' && <Chats userId={userId} onAddFriend={() => openSection('profilo', 'amici')} />}
        {section === 'profilo' && (
          <Profile
            userId={userId}
            user={user}
            initialTab={profileTab}
            onUserChange={setUser}
            onInterestsChange={(interests) => {
              setUser((current) => ({ ...current, interests }));
              // I nuovi argomenti valgono subito, al posto di quelli scelti nella tendina.
              setFilters((current) => {
                const next = { ...current, categories: null };
                saveFilters(userId, next);
                return next;
              });
            }}
            onSourceRemoved={(sourceId) => {
              // Un filtro su un sito non più seguito lascerebbe la Home vuota.
              const sources = filters.sources.filter(({ id }) => id !== sourceId);
              if (sources.length < filters.sources.length) changeFilters({ ...filters, sources });
            }}
            onLogout={endSession}
          />
        )}
      </main>
      <nav className="bottom-bar" aria-label="Sezioni">
        <div className="bar-content">
          {NAV_ITEMS.map(({ id, label, Icon }) => {
            const active = section === id;
            return (
              <button
                key={id}
                className="nav-item"
                aria-label={label}
                aria-current={active ? 'page' : undefined}
                onClick={() => openSection(id)}
              >
                {id === 'profilo' && user?.avatar_url ? (
                  <Avatar src={user.avatar_url} size={28} />
                ) : (
                  <Icon size={26} filled={active} />
                )}
              </button>
            );
          })}
        </div>
      </nav>
    </>
  );
}
