-- The last write in each Project, so that project_list and GET /auth/agents rank every Project
-- without per-Project session reads (#298). NULL while no write has happened in the Project yet;
-- old API processes leave it NULL on creation and still serve during a rolling deploy.
ALTER TABLE project_records
  ADD COLUMN last_activity_at timestamptz;

-- Backfill existing Projects from their existing writes. Each Project's content tables enforce
-- row-level security on `batzar.project_id`, so set it per Project from the unguarded `projects`
-- index (which includes deleted Projects until erasure).
DO $$
DECLARE
  rec record;
BEGIN
  FOR rec IN SELECT id FROM projects LOOP
    PERFORM set_config('batzar.project_id', rec.id, true);
    UPDATE project_records AS p
    SET last_activity_at = greatest(
      p.last_activity_at,
      (SELECT max(greatest(created_at, deleted_at, dismissed_at)) FROM messages WHERE project_id = p.id),
      (SELECT max(changed_at) FROM tasks WHERE project_id = p.id),
      (SELECT max(greatest(pinned_at, ended_at)) FROM brief_entries WHERE project_id = p.id),
      (SELECT max(acknowledged_at) FROM acknowledgements WHERE project_id = p.id),
      (SELECT max(added_at) FROM project_maintainers WHERE project_id = p.id AND added_at > p.created_at),
      (SELECT max(at) FROM writes WHERE project_id = p.id)
    )
    WHERE p.id = rec.id;
  END LOOP;
  PERFORM set_config('batzar.project_id', '', true);
END
$$;
