import type Database from 'better-sqlite3';

export const migrations = [
  {
    version: 1,
    name: 'initial_schema',
    up: (db: Database.Database) => {
      db.exec(`
        -- Users table
        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          email TEXT UNIQUE NOT NULL,
          email_verified INTEGER DEFAULT 0,
          email_verification_token TEXT,
          email_verification_expires INTEGER,
          password_hash TEXT NOT NULL,
          totp_secret TEXT,
          totp_enabled INTEGER DEFAULT 0,
          recovery_codes TEXT,
          failed_login_attempts INTEGER DEFAULT 0,
          lockout_until INTEGER,
          last_login_at INTEGER,
          last_login_ip TEXT,
          password_changed_at INTEGER,
          is_admin INTEGER DEFAULT 0,
          is_disabled INTEGER DEFAULT 0,
          created_at INTEGER NOT NULL DEFAULT (unixepoch()),
          updated_at INTEGER NOT NULL DEFAULT (unixepoch())
        );

        CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
        CREATE INDEX IF NOT EXISTS idx_users_email_verification_token ON users(email_verification_token);

        -- OAuth Clients table
        CREATE TABLE IF NOT EXISTS oauth_clients (
          id TEXT PRIMARY KEY,
          client_id TEXT UNIQUE NOT NULL,
          client_secret TEXT,
          name TEXT NOT NULL,
          description TEXT,
          logo_uri TEXT,
          redirect_uris TEXT NOT NULL,
          post_logout_redirect_uris TEXT,
          grant_types TEXT NOT NULL DEFAULT '["authorization_code","refresh_token"]',
          response_types TEXT NOT NULL DEFAULT '["code"]',
          scope TEXT NOT NULL DEFAULT 'openid profile email offline_access',
          token_endpoint_auth_method TEXT NOT NULL DEFAULT 'client_secret_basic',
          id_token_signed_response_alg TEXT DEFAULT 'RS256',
          require_pkce INTEGER DEFAULT 1,
          is_first_party INTEGER DEFAULT 0,
          is_disabled INTEGER DEFAULT 0,
          created_at INTEGER NOT NULL DEFAULT (unixepoch()),
          updated_at INTEGER NOT NULL DEFAULT (unixepoch()),
          created_by TEXT REFERENCES users(id)
        );

        CREATE INDEX IF NOT EXISTS idx_oauth_clients_client_id ON oauth_clients(client_id);

        -- OIDC Payloads table (for node-oidc-provider adapter)
        CREATE TABLE IF NOT EXISTS oidc_payloads (
          id TEXT PRIMARY KEY,
          type TEXT NOT NULL,
          payload TEXT NOT NULL,
          grant_id TEXT,
          user_code TEXT,
          uid TEXT,
          expires_at INTEGER,
          consumed_at INTEGER,
          created_at INTEGER NOT NULL DEFAULT (unixepoch())
        );

        CREATE INDEX IF NOT EXISTS idx_oidc_payloads_type ON oidc_payloads(type);
        CREATE INDEX IF NOT EXISTS idx_oidc_payloads_grant_id ON oidc_payloads(grant_id);
        CREATE INDEX IF NOT EXISTS idx_oidc_payloads_user_code ON oidc_payloads(user_code);
        CREATE INDEX IF NOT EXISTS idx_oidc_payloads_uid ON oidc_payloads(uid);
        CREATE INDEX IF NOT EXISTS idx_oidc_payloads_expires_at ON oidc_payloads(expires_at);

        -- Sessions table (admin sessions)
        CREATE TABLE IF NOT EXISTS sessions (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          token_hash TEXT UNIQUE NOT NULL,
          ip_address TEXT,
          user_agent TEXT,
          expires_at INTEGER NOT NULL,
          created_at INTEGER NOT NULL DEFAULT (unixepoch()),
          last_used_at INTEGER NOT NULL DEFAULT (unixepoch())
        );

        CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
        CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash);
        CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);

        -- Password Reset Tokens
        CREATE TABLE IF NOT EXISTS password_reset_tokens (
          id TEXT PRIMARY KEY,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          token_hash TEXT UNIQUE NOT NULL,
          expires_at INTEGER NOT NULL,
          used_at INTEGER,
          created_at INTEGER NOT NULL DEFAULT (unixepoch())
        );

        CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_token_hash ON password_reset_tokens(token_hash);
        CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user_id ON password_reset_tokens(user_id);

        -- Audit Logs table
        CREATE TABLE IF NOT EXISTS audit_logs (
          id TEXT PRIMARY KEY,
          user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
          action TEXT NOT NULL,
          resource_type TEXT,
          resource_id TEXT,
          details TEXT,
          ip_address TEXT,
          user_agent TEXT,
          created_at INTEGER NOT NULL DEFAULT (unixepoch())
        );

        CREATE INDEX IF NOT EXISTS idx_audit_logs_user_id ON audit_logs(user_id);
        CREATE INDEX IF NOT EXISTS idx_audit_logs_action ON audit_logs(action);
        CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at);

        -- Login Events table (for analytics)
        CREATE TABLE IF NOT EXISTS login_events (
          id TEXT PRIMARY KEY,
          user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
          client_id TEXT,
          success INTEGER NOT NULL,
          failure_reason TEXT,
          ip_address TEXT,
          user_agent TEXT,
          device_type TEXT,
          browser TEXT,
          os TEXT,
          country TEXT,
          city TEXT,
          latitude REAL,
          longitude REAL,
          created_at INTEGER NOT NULL DEFAULT (unixepoch())
        );

        CREATE INDEX IF NOT EXISTS idx_login_events_user_id ON login_events(user_id);
        CREATE INDEX IF NOT EXISTS idx_login_events_client_id ON login_events(client_id);
        CREATE INDEX IF NOT EXISTS idx_login_events_created_at ON login_events(created_at);
        CREATE INDEX IF NOT EXISTS idx_login_events_success ON login_events(success);

        -- Analytics Aggregates (hourly)
        CREATE TABLE IF NOT EXISTS analytics_hourly (
          id TEXT PRIMARY KEY,
          hour INTEGER NOT NULL,
          metric TEXT NOT NULL,
          dimension TEXT,
          dimension_value TEXT,
          value INTEGER NOT NULL DEFAULT 0,
          UNIQUE(hour, metric, dimension, dimension_value)
        );

        CREATE INDEX IF NOT EXISTS idx_analytics_hourly_hour ON analytics_hourly(hour);
        CREATE INDEX IF NOT EXISTS idx_analytics_hourly_metric ON analytics_hourly(metric);

        -- Analytics Aggregates (daily)
        CREATE TABLE IF NOT EXISTS analytics_daily (
          id TEXT PRIMARY KEY,
          date INTEGER NOT NULL,
          metric TEXT NOT NULL,
          dimension TEXT,
          dimension_value TEXT,
          value INTEGER NOT NULL DEFAULT 0,
          UNIQUE(date, metric, dimension, dimension_value)
        );

        CREATE INDEX IF NOT EXISTS idx_analytics_daily_date ON analytics_daily(date);
        CREATE INDEX IF NOT EXISTS idx_analytics_daily_metric ON analytics_daily(metric);

        -- Migrations tracking
        CREATE TABLE IF NOT EXISTS migrations (
          version INTEGER PRIMARY KEY,
          name TEXT NOT NULL,
          applied_at INTEGER NOT NULL DEFAULT (unixepoch())
        );
      `);
    },
  },
  {
    version: 2,
    name: 'user_profiles_invites_permissions',
    up: (db: Database.Database) => {
      db.exec(`
        -- Add extended profile fields to users
        ALTER TABLE users ADD COLUMN username TEXT;
        ALTER TABLE users ADD COLUMN display_name TEXT;
        ALTER TABLE users ADD COLUMN first_name TEXT;
        ALTER TABLE users ADD COLUMN last_name TEXT;
        ALTER TABLE users ADD COLUMN avatar_url TEXT;
        ALTER TABLE users ADD COLUMN bio TEXT;
        ALTER TABLE users ADD COLUMN phone TEXT;
        ALTER TABLE users ADD COLUMN locale TEXT DEFAULT 'en';
        ALTER TABLE users ADD COLUMN timezone TEXT DEFAULT 'UTC';
        ALTER TABLE users ADD COLUMN metadata TEXT;
        ALTER TABLE users ADD COLUMN invited_by TEXT;

        CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username ON users(username) WHERE username IS NOT NULL;

        -- Roles table
        CREATE TABLE IF NOT EXISTS roles (
          id TEXT PRIMARY KEY,
          name TEXT UNIQUE NOT NULL,
          description TEXT,
          permissions TEXT NOT NULL DEFAULT '[]',
          is_system INTEGER DEFAULT 0,
          created_at INTEGER NOT NULL DEFAULT (unixepoch()),
          updated_at INTEGER NOT NULL DEFAULT (unixepoch())
        );

        -- User roles junction table
        CREATE TABLE IF NOT EXISTS user_roles (
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
          granted_at INTEGER NOT NULL DEFAULT (unixepoch()),
          granted_by TEXT REFERENCES users(id),
          PRIMARY KEY (user_id, role_id)
        );

        CREATE INDEX IF NOT EXISTS idx_user_roles_user_id ON user_roles(user_id);
        CREATE INDEX IF NOT EXISTS idx_user_roles_role_id ON user_roles(role_id);

        -- Invites table
        CREATE TABLE IF NOT EXISTS invites (
          id TEXT PRIMARY KEY,
          code TEXT UNIQUE NOT NULL,
          email TEXT,
          role_ids TEXT DEFAULT '[]',
          max_uses INTEGER DEFAULT 1,
          uses INTEGER DEFAULT 0,
          expires_at INTEGER,
          created_by TEXT NOT NULL REFERENCES users(id),
          created_at INTEGER NOT NULL DEFAULT (unixepoch()),
          is_disabled INTEGER DEFAULT 0
        );

        CREATE INDEX IF NOT EXISTS idx_invites_code ON invites(code);
        CREATE INDEX IF NOT EXISTS idx_invites_email ON invites(email);
        CREATE INDEX IF NOT EXISTS idx_invites_created_by ON invites(created_by);

        -- Invite usage tracking
        CREATE TABLE IF NOT EXISTS invite_uses (
          id TEXT PRIMARY KEY,
          invite_id TEXT NOT NULL REFERENCES invites(id) ON DELETE CASCADE,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          used_at INTEGER NOT NULL DEFAULT (unixepoch())
        );

        CREATE INDEX IF NOT EXISTS idx_invite_uses_invite_id ON invite_uses(invite_id);

        -- API Keys for client applications
        CREATE TABLE IF NOT EXISTS api_keys (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          key_hash TEXT UNIQUE NOT NULL,
          key_prefix TEXT NOT NULL,
          client_id TEXT REFERENCES oauth_clients(id) ON DELETE CASCADE,
          scopes TEXT NOT NULL DEFAULT '["user:read"]',
          last_used_at INTEGER,
          expires_at INTEGER,
          is_disabled INTEGER DEFAULT 0,
          created_by TEXT NOT NULL REFERENCES users(id),
          created_at INTEGER NOT NULL DEFAULT (unixepoch())
        );

        CREATE INDEX IF NOT EXISTS idx_api_keys_key_hash ON api_keys(key_hash);
        CREATE INDEX IF NOT EXISTS idx_api_keys_client_id ON api_keys(client_id);

        -- Insert default roles
        INSERT INTO roles (id, name, description, permissions, is_system) VALUES
          ('role_admin', 'admin', 'Full system administrator', '["*"]', 1),
          ('role_user', 'user', 'Standard user', '["profile:read","profile:write"]', 1),
          ('role_moderator', 'moderator', 'Content moderator', '["users:read","users:moderate"]', 1);
      `);
    },
  },
  {
    version: 3,
    name: 'client_user_authorizations',
    up: (db: Database.Database) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS client_user_authorizations (
          client_id TEXT NOT NULL REFERENCES oauth_clients(id) ON DELETE CASCADE,
          user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
          authorized_by TEXT REFERENCES users(id) ON DELETE SET NULL,
          created_at INTEGER NOT NULL DEFAULT (unixepoch()),
          PRIMARY KEY (client_id, user_id)
        );

        CREATE INDEX IF NOT EXISTS idx_client_user_authorizations_client_id
          ON client_user_authorizations(client_id);
        CREATE INDEX IF NOT EXISTS idx_client_user_authorizations_user_id
          ON client_user_authorizations(user_id);
      `);
    },
  },
  {
    version: 4,
    name: 'app_settings',
    up: (db: Database.Database) => {
      db.exec(`
        CREATE TABLE IF NOT EXISTS app_settings (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL,
          updated_at INTEGER NOT NULL DEFAULT (unixepoch())
        );
      `);
    },
  },
  {
    version: 5,
    name: 'client_login_background',
    up: (db: Database.Database) => {
      db.exec(`
        ALTER TABLE oauth_clients ADD COLUMN login_background_uri TEXT;
      `);
    },
  },
  {
    version: 6,
    name: 'client_application_type',
    up: (db: Database.Database) => {
      db.exec(`
        ALTER TABLE oauth_clients ADD COLUMN application_type TEXT NOT NULL DEFAULT 'web';
      `);
    },
  },
  {
    version: 7,
    name: 'add_offline_access_scope',
    up: (db: Database.Database) => {
      db.exec(`
        UPDATE oauth_clients
        SET scope = scope || ' offline_access'
        WHERE scope NOT LIKE '%offline_access%';
      `);
    },
  },
  {
    version: 8,
    name: 'expand_oauth_features',
    up: (db: Database.Database) => {
      db.exec(`
        -- Add JWKS URI and JWKS for private_key_jwt auth
        ALTER TABLE oauth_clients ADD COLUMN jwks_uri TEXT;
        ALTER TABLE oauth_clients ADD COLUMN jwks TEXT;

        -- Add access/refresh token TTL overrides per client
        ALTER TABLE oauth_clients ADD COLUMN access_token_ttl INTEGER;
        ALTER TABLE oauth_clients ADD COLUMN refresh_token_ttl INTEGER;

        -- Add backchannel logout support
        ALTER TABLE oauth_clients ADD COLUMN backchannel_logout_uri TEXT;
        ALTER TABLE oauth_clients ADD COLUMN backchannel_logout_session_required INTEGER DEFAULT 0;
      `);
    },
  },
  {
    version: 9,
    name: 'invite_landing_pages',
    up: (db: Database.Database) => {
      db.exec(`
        ALTER TABLE invites ADD COLUMN title TEXT;
        ALTER TABLE invites ADD COLUMN description TEXT;
        ALTER TABLE invites ADD COLUMN client_ids TEXT DEFAULT '[]';
      `);
    },
  },
  {
    version: 10,
    name: 'session_client_fingerprint',
    up: (db: Database.Database) => {
      db.exec(`
        ALTER TABLE sessions ADD COLUMN client_fingerprint TEXT;
      `);
    },
  },
  {
    version: 11,
    name: 'security_hardening_columns',
    up: (db: Database.Database) => {
      db.exec(`
        -- Accounts created via an email-locked invite cannot sign in (and do
        -- not receive the invite's roles/client access) until verified.
        ALTER TABLE users ADD COLUMN email_verification_required INTEGER NOT NULL DEFAULT 0;
        -- Cut-off for stateless JWT access tokens after credential recovery
        -- or "sign out everywhere".
        ALTER TABLE users ADD COLUMN tokens_revoked_at INTEGER;
        -- 1 while the invite's roles/client authorizations are still waiting
        -- on email verification.
        ALTER TABLE invite_uses ADD COLUMN grants_pending INTEGER NOT NULL DEFAULT 0;
      `);
    },
  },
  {
    version: 12,
    name: 'post_quantum_account_flag',
    up: (db: Database.Database) => {
      db.exec(`
        -- When the account's credentials were last set under the
        -- post-quantum rollout. NULL for accounts that existed before it:
        -- their password (and any tokens) date from the RSA-only period and
        -- the owner is asked to change the password. Set at registration
        -- for new accounts and on the next password change or reset for
        -- existing ones.
        ALTER TABLE users ADD COLUMN pq_secured_at INTEGER;
      `);
    },
  },
];

export function runMigrations(db: Database.Database): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at INTEGER NOT NULL DEFAULT (unixepoch())
    );
  `);

  const applied = db
    .prepare('SELECT version FROM migrations ORDER BY version')
    .all() as { version: number }[];
  const appliedVersions = new Set(applied.map((m) => m.version));

  for (const migration of migrations) {
    if (!appliedVersions.has(migration.version)) {
      console.log(`Running migration ${migration.version}: ${migration.name}`);
      db.transaction(() => {
        migration.up(db);
        db.prepare('INSERT INTO migrations (version, name) VALUES (?, ?)').run(
          migration.version,
          migration.name
        );
      })();
      console.log(`Migration ${migration.version} complete`);
    }
  }
}
