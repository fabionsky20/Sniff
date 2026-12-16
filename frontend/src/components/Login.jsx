import { useEffect, useRef, useState } from 'react';
import { loginWithGoogle } from '../api.js';
import { Status } from './ui.jsx';
import UsernameForm from './UsernameForm.jsx';

// Schermata di accesso con Google Identity Services. onLogin viene chiamata a sessione avviata.
export default function Login({ onLogin }) {
  const buttonRef = useRef(null);
  const [error, setError] = useState(null);
  const [newUser, setNewUser] = useState(null); // primo accesso: deve scegliere il nome utente

  useEffect(() => {
    async function handleCredential({ credential }) {
      setError(null);
      try {
        const { user, isNew } = await loginWithGoogle(credential);
        if (isNew) setNewUser(user);
        else onLogin();
      } catch (err) {
        setError(`Accesso non riuscito: ${err.message}`);
      }
    }

    function renderGoogleButton() {
      window.google.accounts.id.initialize({
        client_id: import.meta.env.VITE_GOOGLE_CLIENT_ID,
        callback: handleCredential,
      });
      window.google.accounts.id.renderButton(buttonRef.current, {
        theme: 'outline',
        size: 'large',
        width: 280,
        text: 'signin_with', // "Accedi con Google"
        locale: 'it',
      });
    }

    if (window.google?.accounts?.id) {
      renderGoogleButton();
      return;
    }

    // Lo script in index.html è asincrono: se non è ancora pronto, si aspetta.
    const script = document.querySelector('script[src^="https://accounts.google.com/gsi/client"]');
    const handleScriptError = () => setError('Impossibile caricare il login di Google.');
    script?.addEventListener('load', renderGoogleButton);
    script?.addEventListener('error', handleScriptError);
    return () => {
      script?.removeEventListener('load', renderGoogleButton);
      script?.removeEventListener('error', handleScriptError);
    };
  }, [onLogin]);

  if (newUser) {
    return (
      <main className="login">
        <h1>Sniff</h1>
        <p>Scegli come farti trovare dagli amici. Potrai cambiarlo nelle impostazioni.</p>
        <UsernameForm user={newUser} submitLabel="Continua" onSaved={onLogin} />
      </main>
    );
  }

  return (
    <main className="login">
      <h1>Sniff</h1>
      <p>Le notizie dai siti di cui ti fidi, da condividere con gli amici.</p>
      <div ref={buttonRef} className="login-button" />
      <Status status={error && { ok: false, text: error }} />
    </main>
  );
}
