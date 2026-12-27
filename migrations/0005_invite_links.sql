-- Un lien secret par album : il fait entrer sans code ni mot de passe.
ALTER TABLE albums ADD COLUMN invite_token TEXT;
UPDATE albums SET invite_token = lower(hex(randomblob(16)));
CREATE UNIQUE INDEX albums_by_invite_token ON albums (invite_token);
