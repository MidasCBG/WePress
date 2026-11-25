-- WePress D1 relational core, schema v1. School/class access scopes required.
PRAGMA foreign_keys=ON;

CREATE TABLE IF NOT EXISTS teachers (
  google_sub TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  display_name TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS newspapers (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL,
  teacher_sub TEXT NOT NULL REFERENCES teachers(google_sub),
  title TEXT NOT NULL,
  code TEXT NOT NULL,
  target_scope TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'WRITING'
    CHECK(status IN ('WRITING','EDITING','REVIEW','REVISION','PUBLISHED')),
  version INTEGER NOT NULL DEFAULT 1,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  published_at TEXT,
  UNIQUE(school_id,code)
);

CREATE INDEX IF NOT EXISTS idx_newspapers_owner ON newspapers(teacher_sub,school_id);
CREATE INDEX IF NOT EXISTS idx_newspapers_school ON newspapers(school_id);

CREATE TABLE IF NOT EXISTS students (
  id TEXT PRIMARY KEY,
  school_id TEXT NOT NULL,
  name TEXT NOT NULL,
  grade INTEGER NOT NULL CHECK(grade BETWEEN 1 AND 6),
  class_num INTEGER NOT NULL CHECK(class_num BETWEEN 1 AND 30),
  token_hash TEXT NOT NULL UNIQUE,
  newspaper_id TEXT REFERENCES newspapers(id),
  assigned_newspaper_id TEXT REFERENCES newspapers(id),
  last_seen TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_students_class ON students(school_id,grade,class_num);

-- Long-lived student resume code. A code hash is stored, never its plaintext.
CREATE TABLE IF NOT EXISTS student_recovery (
  student_id TEXT PRIMARY KEY REFERENCES students(id),
  recovery_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS newspaper_members (
  newspaper_id TEXT NOT NULL REFERENCES newspapers(id),
  student_id TEXT NOT NULL REFERENCES students(id),
  confirmed_version INTEGER NOT NULL DEFAULT 0,
  is_editor INTEGER NOT NULL DEFAULT 0,
  joined_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY(newspaper_id,student_id)
);

CREATE TABLE IF NOT EXISTS newspaper_articles (
  id TEXT PRIMARY KEY,
  newspaper_id TEXT NOT NULL REFERENCES newspapers(id),
  author_student_id TEXT REFERENCES students(id),
  payload_json TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS publication_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  newspaper_id TEXT NOT NULL REFERENCES newspapers(id),
  school_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_events_school ON publication_events(school_id,id);

CREATE TABLE IF NOT EXISTS project_versions (
  id TEXT PRIMARY KEY,
  newspaper_id TEXT NOT NULL REFERENCES newspapers(id),
  teacher_sub TEXT NOT NULL REFERENCES teachers(google_sub),
  snapshot_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- Teacher-scoped expulsion. Never delete article drafts when an account is expelled.
CREATE TABLE IF NOT EXISTS expelled_students (
  student_id TEXT PRIMARY KEY REFERENCES students(id),
  teacher_sub TEXT NOT NULL,
  school_id TEXT NOT NULL,
  expelled_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
