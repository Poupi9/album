-- Empreinte de la scène, calculée une seule fois par l'IA (shared/arrange.ts).
CREATE TABLE photo_vectors (
  photo_id TEXT PRIMARY KEY,
  vector TEXT NOT NULL
);

-- 1 : sort_at a été choisi par l'IA. taken_at permet de revenir en arrière.
ALTER TABLE photos ADD COLUMN ai_placed INTEGER NOT NULL DEFAULT 0;
