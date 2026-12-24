-- The type of the Message an Inbox item is about (#380), read with its Author (0015) in the
-- transaction of its Project, which alone reads that Project's Messages (row-level security). A
-- Message's type never changes (ADR-0007), so the item keeps it, and the website ranks an Owner's
-- items by it without reading each Thread. An item about no Message has none, nor one written
-- before this column.
ALTER TABLE inbox_items
  ADD COLUMN message_type text CHECK (message_type ~ '^[a-z]+$');
