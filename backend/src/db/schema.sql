-- Schema iniziale Scout

CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY,
  google_id TEXT UNIQUE NOT NULL,
  email TEXT UNIQUE NOT NULL,
  name TEXT,
  avatar_url TEXT,
  push_subscription JSONB, -- credenziali Web Push del dispositivo
  settings JSONB DEFAULT '{}'::jsonb, -- es. { "onlyPreferredSources": true, "socialEnabled": false }
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS sources (
  id SERIAL PRIMARY KEY,
  url TEXT UNIQUE NOT NULL,
  name TEXT,
  type TEXT NOT NULL DEFAULT 'rss', -- 'rss' | 'scrape'
  rss_feed_url TEXT, -- se trovato un feed ufficiale
  last_checked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Siti preferiti per utente (relazione molti-a-molti)
CREATE TABLE IF NOT EXISTS user_sources (
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  source_id INTEGER REFERENCES sources(id) ON DELETE CASCADE,
  notify_social BOOLEAN DEFAULT false, -- avvisami anche sui social di questa fonte (fase 2)
  PRIMARY KEY (user_id, source_id)
);

CREATE TABLE IF NOT EXISTS articles (
  id SERIAL PRIMARY KEY,
  source_id INTEGER REFERENCES sources(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  summary TEXT,
  url TEXT UNIQUE NOT NULL,
  published_at TIMESTAMPTZ,
  tags TEXT[] DEFAULT '{}', -- es. ['scienza', 'astronomia']
  political_lean TEXT, -- es. 'centro-sinistra' (solo per articoli di politica, stima approssimativa)
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS saved_articles (
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  article_id INTEGER REFERENCES articles(id) ON DELETE CASCADE,
  saved_at TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY (user_id, article_id)
);

CREATE TABLE IF NOT EXISTS friendships (
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  friend_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'pending', -- 'pending' | 'accepted'
  created_at TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY (user_id, friend_id)
);

CREATE TABLE IF NOT EXISTS boards (
  id SERIAL PRIMARY KEY,
  owner_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS board_members (
  board_id INTEGER REFERENCES boards(id) ON DELETE CASCADE,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (board_id, user_id)
);

CREATE TABLE IF NOT EXISTS board_articles (
  board_id INTEGER REFERENCES boards(id) ON DELETE CASCADE,
  article_id INTEGER REFERENCES articles(id) ON DELETE CASCADE,
  shared_by INTEGER REFERENCES users(id),
  shared_at TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY (board_id, article_id)
);

-- Notifiche già inviate, per non duplicarle tra gli utenti che seguono la stessa fonte
CREATE TABLE IF NOT EXISTS sent_notifications (
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  article_id INTEGER REFERENCES articles(id) ON DELETE CASCADE,
  sent_at TIMESTAMPTZ DEFAULT now(),
  PRIMARY KEY (user_id, article_id)
);

-- Messaggi di testo in una bacheca o in una chat, anche in risposta a un articolo o a un messaggio
CREATE TABLE IF NOT EXISTS messages (
  id SERIAL PRIMARY KEY,
  board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  sender_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  text TEXT NOT NULL,
  reply_to_article_id INTEGER REFERENCES articles(id) ON DELETE SET NULL,
  reply_to_message_id INTEGER REFERENCES messages(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (reply_to_article_id IS NULL OR reply_to_message_id IS NULL)
);

CREATE INDEX IF NOT EXISTS messages_board_idx ON messages (board_id, created_at);
CREATE INDEX IF NOT EXISTS messages_reply_article_idx ON messages (reply_to_article_id);
CREATE INDEX IF NOT EXISTS articles_source_idx ON articles (source_id, published_at);
CREATE INDEX IF NOT EXISTS saved_articles_article_idx ON saved_articles (article_id);
CREATE INDEX IF NOT EXISTS board_articles_article_idx ON board_articles (article_id);

-- Colonne aggiunte dopo la prima versione (lo script si può rilanciare senza problemi)
ALTER TABLE users ADD COLUMN IF NOT EXISTS username TEXT UNIQUE; -- minuscolo, senza "@"
ALTER TABLE users ADD COLUMN IF NOT EXISTS interests TEXT[]; -- argomenti della Home, null = tutti
ALTER TABLE articles ADD COLUMN IF NOT EXISTS image_url TEXT; -- immagine presa dal feed RSS, se c'è
ALTER TABLE boards ADD COLUMN IF NOT EXISTS is_direct BOOLEAN NOT NULL DEFAULT false; -- true = chat a due
