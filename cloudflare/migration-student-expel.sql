-- Apply to existing Cloudflare D1 database before deploying revised Worker.
CREATE TABLE IF NOT EXISTS expelled_students (
  student_id TEXT PRIMARY KEY REFERENCES students(id),
  teacher_sub TEXT NOT NULL,
  school_id TEXT NOT NULL,
  expelled_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
