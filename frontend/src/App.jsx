import { useEffect, useState } from 'react';
import { getUser } from './api.js';
import Chats from './components/Chats.jsx';
import Feed from './components/Feed.jsx';
import { ActiveFilters, FilterPanel } from './components/Filters.jsx';
import Login from './components/Login.jsx';
import Profile from './components/Profile.jsx';
import {
  BellIcon,
  ChatIcon,
  CompassIcon,
  FilterIcon,
  HomeIcon,
  PersonIcon,
} from './components/icons.jsx';
import { Avatar } from './components/ui.jsx';
import { NO_FILTERS, hasFilters, loadFilters, saveFilters } from './filters.js';
import { CATEGORIES } from './format.js';
import { endSession, loadSession } from './session.js';

const reload = () => location.reload();

const NAV_ITEMS = [
  { id: 'home', label: 'Home', Icon: HomeIcon },
  { id: 'consigliati', label: 'Consigliati', Icon: CompassIcon },
  { id: 'chat', label: 'Chat', Icon: ChatIcon },
  { id: 'profilo', label: 'Profilo', Icon: PersonIcon }, // o la foto dell'utente, se c'è
];

// `onOpenFilters` è presente solo nella Home, l'unica sezione con i filtri.
function TopBar({ filtered, onOpenFilters }) {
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
            aria-label="Notifiche"
            aria-expanded={showNotice}
            onClick={() => setShowNotice((shown) => !shown)}
          >
            <BellIcon />
          </button>
        </div>
        {showNotice && (
          <p className="notice" role="status">
            Le notifiche arriveranno presto.
          </p>
        )}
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

  useEffect(() => {
    if (!userId) return;
    getUser()
      .then(setUser)
      .catch((err) => console.error('Profilo non caricato:', err.message));
  }, [userId]);

  if (!userId) return <Login onLogin={reload} />;

  function openSection(id, profileTab) {
    setView((view) => ({ section: id, visit: view.visit + 1, profileTab }));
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
      <main className="page" key={visit}>
        {section === 'home' && (
          <>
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
