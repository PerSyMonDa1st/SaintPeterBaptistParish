CREATE EXTENSION IF NOT EXISTS btree_gist;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'node_origin') THEN
    CREATE TYPE node_origin AS ENUM ('local', 'cloud');
  END IF;
END$$;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'staff_role') THEN
    CREATE TYPE staff_role AS ENUM (
      'SUPER_ADMIN',
      'PARISH_PRIEST',
      'SECRETARY_STAFF',
      'TREASURER_FINANCE',
      'MINISTRY_LEAD'
    );
  END IF;
END$$;

CREATE OR REPLACE FUNCTION prevent_delete()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'DELETE is forbidden on append-only table %', TG_TABLE_NAME
    USING ERRCODE = '42501';
END;
$$ LANGUAGE plpgsql;
