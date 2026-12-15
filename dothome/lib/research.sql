CREATE TABLE IF NOT EXISTS ai4pm_research (
  id CHAR(24) CHARACTER SET ascii PRIMARY KEY,
  owner_id CHAR(64) CHARACTER SET ascii NOT NULL,
  state VARCHAR(16) CHARACTER SET ascii NOT NULL,
  snapshot MEDIUMTEXT NOT NULL,
  updated TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY session_history(owner_id,updated),
  KEY expires(updated)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
