CREATE TABLE IF NOT EXISTS sync_tombstones (
  entity_type VARCHAR(64) NOT NULL,
  entity_id UUID NOT NULL,
  deleted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  origin_node node_origin NOT NULL,
  PRIMARY KEY (entity_type, entity_id)
);
