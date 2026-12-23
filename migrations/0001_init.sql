CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_by_user ON sessions (user_id);

-- Échecs de connexion ou d'invitation, pour freiner les essais en série.
CREATE TABLE login_attempts (
  key TEXT NOT NULL,
  at INTEGER NOT NULL
);
CREATE INDEX login_attempts_by_key ON login_attempts (key, at);

CREATE TABLE albums (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  start_date TEXT,
  end_date TEXT,
  theme TEXT NOT NULL,
  invite_code TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  creator_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  deleted_at INTEGER
);

CREATE TABLE memberships (
  album_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('creator', 'member')),
  joined_at INTEGER NOT NULL,
  PRIMARY KEY (album_id, user_id)
);
CREATE INDEX memberships_by_user ON memberships (user_id);

-- taken_at et sort_at : heure locale de la prise de vue, écrite comme si elle
-- était en UTC, en millisecondes. taken_at ne change jamais ; sort_at porte
-- l'ordre corrigé par le groupe.
CREATE TABLE photos (
  id TEXT PRIMARY KEY,
  album_id TEXT NOT NULL,
  uploader_id TEXT NOT NULL,
  file_name TEXT NOT NULL,
  content_hash TEXT NOT NULL,
  phash TEXT NOT NULL,
  taken_at INTEGER NOT NULL,
  taken_at_source TEXT NOT NULL CHECK (taken_at_source IN ('exif', 'filename', 'file', 'manual')),
  sort_at INTEGER NOT NULL,
  lat REAL,
  lng REAL,
  width INTEGER NOT NULL,
  height INTEGER NOT NULL,
  album_key TEXT NOT NULL,
  thumb_key TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  deleted_at INTEGER,
  UNIQUE (album_id, uploader_id, content_hash)
);
CREATE INDEX photos_in_order ON photos (album_id, sort_at, id);

CREATE TABLE votes (
  photo_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  value INTEGER NOT NULL CHECK (value IN (-1, 0, 1)),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (photo_id, user_id)
);

-- Un commentaire porte soit sur une photo, soit sur une journée.
CREATE TABLE comments (
  id TEXT PRIMARY KEY,
  album_id TEXT NOT NULL,
  photo_id TEXT,
  day TEXT,
  user_id TEXT NOT NULL,
  text TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  CHECK ((photo_id IS NULL) <> (day IS NULL))
);
CREATE INDEX comments_by_photo ON comments (photo_id);
CREATE INDEX comments_by_day ON comments (album_id, day);
