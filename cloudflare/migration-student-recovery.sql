-- Run once in existing wepress-db -> Console -> Execute.
-- Existing student records will not acquire a recovery code retroactively.
CREATE TABLE IF NOT EXISTS student_recovery (
  student_id TEXT PRIMARY KEY REFERENCES students(id),
  recovery_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
