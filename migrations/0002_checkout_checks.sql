CREATE TABLE IF NOT EXISTS checkout_checks (
  ticket TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  expires INTEGER NOT NULL,
  session TEXT UNIQUE,
  completed INTEGER
);
