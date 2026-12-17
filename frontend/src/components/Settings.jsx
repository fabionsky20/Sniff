import { useCallback, useEffect, useState } from 'react';
import { getUserSources } from '../api.js';
import AddSource from './AddSource.jsx';
import FollowedSites from './FollowedSites.jsx';
import Interests from './Interests.jsx';
import SuggestedSites from './SuggestedSites.jsx';
import { Status } from './ui.jsx';
import UsernameForm from './UsernameForm.jsx';

export default function Settings({ user, onUserChange, onInterestsChange, onSourceRemoved }) {
  const [usernameStatus, setUsernameStatus] = useState(null);
  const [sources, setSources] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const followedUrls = new Set(sources?.map(({ url }) => url));

  const loadSources = useCallback(async () => {
    try {
      setSources(await getUserSources());
      setLoadError(null);
    } catch (err) {
      setLoadError({ ok: false, text: `Elenco dei siti non aggiornato: ${err.message}` });
    }
  }, []);

  useEffect(() => {
    loadSources();
  }, [loadSources]);

  return (
    <>
      {user && <Interests interests={user.interests} onChange={onInterestsChange} />}
      <AddSource onAdded={loadSources} />
      <Status status={loadError} />
      <FollowedSites
        sources={sources}
        onRemoved={(sourceId) => {
          onSourceRemoved(sourceId);
          return loadSources();
        }}
      />
      <SuggestedSites followedUrls={followedUrls} onAdded={loadSources} />
      {user && (
        <div className="username-setting">
          <UsernameForm
            user={user}
            onSaved={(username) => {
              onUserChange({ ...user, username });
              setUsernameStatus({ ok: true, text: `Ora gli amici ti trovano come @${username}.` });
            }}
          />
          <Status status={usernameStatus} />
        </div>
      )}
      <h3 className="section-label">Preferenze</h3>
      <label className="setting setting-disabled">
        <span>
          Mostra anche consigliati nel feed principale
          <em>Prossimamente</em>
        </span>
        <input type="checkbox" className="switch" disabled />
      </label>
      <label className="setting setting-disabled">
        <span>
          Fonti social (Instagram/TikTok/Facebook)
          <em>Prossimamente</em>
        </span>
        <input type="checkbox" className="switch" disabled />
      </label>
    </>
  );
}
