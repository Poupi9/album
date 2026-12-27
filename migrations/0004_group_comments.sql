-- Un même souvenir écrit pour plusieurs photos : une ligne par photo, avec le
-- même group_id. NULL : le souvenir ne porte que sur une photo ou une journée.
ALTER TABLE comments ADD COLUMN group_id TEXT;
CREATE INDEX comments_by_group ON comments (group_id);
