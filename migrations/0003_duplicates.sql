-- Qui a supprimé la photo. NULL : la personne qui l'a envoyée.
ALTER TABLE photos ADD COLUMN deleted_by TEXT;
-- La photo gardée à la place de celle-ci, si elle a été supprimée comme doublon.
ALTER TABLE photos ADD COLUMN duplicate_of TEXT;
-- 1 : restaurée après avoir été prise pour un doublon. On ne la compare plus.
ALTER TABLE photos ADD COLUMN kept_apart INTEGER NOT NULL DEFAULT 0;
