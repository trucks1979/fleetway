CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  company TEXT NOT NULL DEFAULT '',
  role TEXT NOT NULL DEFAULT 'member' CHECK(role IN('member','auditor','admin')),
  pw_hash TEXT, pw_salt TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL, last_login INTEGER
);
CREATE TABLE IF NOT EXISTS sessions(
  token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL, created_at INTEGER NOT NULL, ip TEXT
);
CREATE INDEX IF NOT EXISTS sess_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS invites(
  token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires INTEGER NOT NULL, kind TEXT NOT NULL DEFAULT 'invite'
);
CREATE TABLE IF NOT EXISTS login_attempts(
  id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL, ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS la_key ON login_attempts(key, ts);
CREATE TABLE IF NOT EXISTS assessments(
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  level TEXT NOT NULL DEFAULT 'fleetpride', details TEXT NOT NULL DEFAULT '{}',
  answers TEXT NOT NULL DEFAULT '{}', status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN('draft','submitted','audited')),
  submitted_at INTEGER, audited_at INTEGER, updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS reviews(
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, clause TEXT NOT NULL,
  rating TEXT CHECK(rating IN('c','o','m','x')), comment TEXT NOT NULL DEFAULT '',
  reviewer TEXT, ts INTEGER NOT NULL, PRIMARY KEY(user_id, clause)
);
CREATE TABLE IF NOT EXISTS files(
  id TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  clause TEXT NOT NULL, name TEXT NOT NULL, type TEXT, size INTEGER NOT NULL, ts INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS files_user ON files(user_id);
CREATE TABLE IF NOT EXISTS audit_log(
  id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, actor TEXT, action TEXT NOT NULL,
  target TEXT, detail TEXT, ip TEXT
);
CREATE INDEX IF NOT EXISTS log_ts ON audit_log(ts);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT NOT NULL);
INSERT OR IGNORE INTO settings(key,value) VALUES('assessment_open','0');
