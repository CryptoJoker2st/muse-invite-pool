-- Muse 邀请码共享池 · D1 建表（在 Cloudflare 控制台 D1 的 Console 里整段粘贴执行）
CREATE TABLE IF NOT EXISTS codes (
  code TEXT PRIMARY KEY,
  claims INTEGER NOT NULL DEFAULT 0,
  successes INTEGER NOT NULL DEFAULT 0,
  invalids INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_claimed_at TEXT
);

CREATE TABLE IF NOT EXISTS claims (
  token_hash TEXT PRIMARY KEY,
  code TEXT NOT NULL REFERENCES codes(code),
  feedback TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS rate_limits (
  key TEXT PRIMARY KEY,
  count INTEGER NOT NULL DEFAULT 0,
  day TEXT NOT NULL
);

-- 一次性数据订正的已执行标记（代码也会自动建这张表）
CREATE TABLE IF NOT EXISTS claim_corrections (
  id TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL DEFAULT (datetime('now'))
);
