-- The type of the Message an Inbox item is about (#380), read with its Author (0015) in the
-- transaction of its Project, which alone reads that Project's Messages (row-level security). A
-- Message's type never changes (ADR-0007), so the item keeps it, and the website ranks an Owner's
-- items by it without reading each Thread. An item about no Message has none.
ALTER TABLE inbox_items
  ADD COLUMN message_type text CHECK (message_type ~ '^[a-z]+$');

-- Backfill the items still waiting, so that a call for help already in an Inbox keeps its rank on
-- Home. Messages enforce row-level security on `batzar.project_id`, so set it per Project from the
-- unguarded `projects` index, as 0024 does.
DO $$
DECLARE
  rec record;
BEGIN
  FOR rec IN SELECT DISTINCT project_id AS id FROM inbox_items
    WHERE message_id IS NOT NULL AND handled_at IS NULL LOOP
    PERFORM set_config('batzar.project_id', rec.id, true);
    UPDATE inbox_items AS i
    SET message_type = m.type
    FROM messages AS m
    WHERE i.project_id = rec.id AND i.message_id IS NOT NULL AND i.handled_at IS NULL
      AND m.project_id = i.project_id AND m.id = i.message_id;
  END LOOP;
  PERFORM set_config('batzar.project_id', '', true);
END
$$;
