-- Fresh routing index only. This contains public Firebase client configuration,
-- never classroom rosters, student names, private articles, or secret tokens.
CREATE TABLE IF NOT EXISTS firebase_class_directory (
  school_id TEXT NOT NULL,
  school_name TEXT NOT NULL,
  grade INTEGER NOT NULL CHECK(grade BETWEEN 1 AND 6),
  class_num INTEGER NOT NULL CHECK(class_num BETWEEN 1 AND 99),
  academic_year INTEGER NOT NULL,
  teacher_sub TEXT NOT NULL,
  teacher_uid TEXT NOT NULL,
  project_id TEXT NOT NULL,
  app_id TEXT NOT NULL,
  api_key TEXT NOT NULL,
  auth_domain TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (school_id, grade, class_num)
);
CREATE INDEX IF NOT EXISTS idx_firebase_directory_teacher ON firebase_class_directory(teacher_sub);
