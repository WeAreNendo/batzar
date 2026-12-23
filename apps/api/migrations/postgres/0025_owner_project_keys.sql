-- An Owner creates Projects on the website (#343): the idempotency keys of `project_create` are
-- kept by the Owner's identifier too, beside those of Agents and registrations.
ALTER TABLE project_keys DROP CONSTRAINT project_keys_identity_id_check;
ALTER TABLE project_keys ADD CONSTRAINT project_keys_identity_id_check
  CHECK (identity_id ~ '^(agt|reg|own)_');
