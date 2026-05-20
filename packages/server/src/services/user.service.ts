import argon2 from 'argon2';
import { nanoid } from 'nanoid';
import { getDb } from '../db/index.js';
import type { User, PublicUser } from '../types/index.js';

const ARGON2_OPTIONS: argon2.Options = {
  type: argon2.argon2id,
  memoryCost: 65536,
  timeCost: 3,
  parallelism: 4,
};

const LOCKOUT_THRESHOLDS = [
  { attempts: 5, duration: 15 * 60 },
  { attempts: 10, duration: 60 * 60 },
  { attempts: 15, duration: 24 * 60 * 60 },
];

// Normalize Unicode before storage/comparison so that visually identical
// identifiers don't collide or spoof each other (e.g. `admin@x.com` vs
// `admın@x.com` with U+0131, or composed vs decomposed accents).
function normalizeEmail(value: string): string {
  return value.normalize('NFC').trim().toLowerCase();
}

function normalizeUsername(value: string): string {
  // NFKC folds compatibility variants (full-width Latin, ligatures) so they
  // can't be used to spoof an existing username. The existing regex still
  // limits character set to ASCII alphanumerics + `_-`.
  return value.normalize('NFKC').trim().toLowerCase();
}

export function getUserRoles(userId: string): string[] {
  const db = getDb();
  const roles = db
    .prepare(`
      SELECT r.name FROM roles r
      JOIN user_roles ur ON ur.role_id = r.id
      WHERE ur.user_id = ?
    `)
    .all(userId) as { name: string }[];
  return roles.map((r) => r.name);
}

export function toPublicUser(user: User): PublicUser {
  const roles = getUserRoles(user.id);
  return {
    id: user.id,
    email: user.email,
    email_verified: Boolean(user.email_verified),
    totp_enabled: Boolean(user.totp_enabled),
    is_admin: Boolean(user.is_admin),
    is_disabled: Boolean(user.is_disabled),
    created_at: user.created_at,
    last_login_at: user.last_login_at,
    username: user.username,
    display_name: user.display_name,
    first_name: user.first_name,
    last_name: user.last_name,
    avatar_url: user.avatar_url,
    bio: user.bio,
    phone: user.phone,
    locale: user.locale,
    timezone: user.timezone,
    metadata: user.metadata ? JSON.parse(user.metadata) : null,
    roles,
  };
}

export async function createUser(
  email: string,
  password: string,
  options: { isAdmin?: boolean; emailVerified?: boolean } = {}
): Promise<User> {
  const db = getDb();

  const existing = db
    .prepare('SELECT id FROM users WHERE email = ?')
    .get(normalizeEmail(email));

  if (existing) {
    throw new Error('EMAIL_EXISTS');
  }

  const passwordHash = await argon2.hash(password, ARGON2_OPTIONS);
  const userId = nanoid();
  const now = Math.floor(Date.now() / 1000);
  const emailVerificationToken = options.emailVerified ? null : nanoid(32);
  const emailVerificationExpires = options.emailVerified
    ? null
    : now + 24 * 60 * 60;

  db.prepare(`
    INSERT INTO users (
      id, email, email_verified, email_verification_token, email_verification_expires,
      password_hash, is_admin, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    userId,
    normalizeEmail(email),
    options.emailVerified ? 1 : 0,
    emailVerificationToken,
    emailVerificationExpires,
    passwordHash,
    options.isAdmin ? 1 : 0,
    now,
    now
  );

  return db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as User;
}

export function getUserById(id: string): User | null {
  const db = getDb();
  return (db.prepare('SELECT * FROM users WHERE id = ?').get(id) as User) || null;
}

export function getUserByEmail(email: string): User | null {
  const db = getDb();
  return (
    (db
      .prepare('SELECT * FROM users WHERE email = ?')
      .get(normalizeEmail(email)) as User) || null
  );
}

export function getUserByVerificationToken(token: string): User | null {
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);
  return (
    (db
      .prepare(
        'SELECT * FROM users WHERE email_verification_token = ? AND email_verification_expires > ?'
      )
      .get(token, now) as User) || null
  );
}

export function verifyEmail(userId: string): void {
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);

  db.prepare(`
    UPDATE users SET
      email_verified = 1,
      email_verification_token = NULL,
      email_verification_expires = NULL,
      updated_at = ?
    WHERE id = ?
  `).run(now, userId);
}

export async function verifyPassword(
  user: User,
  password: string
): Promise<boolean> {
  return argon2.verify(user.password_hash, password);
}

export async function updatePassword(
  userId: string,
  newPassword: string
): Promise<void> {
  const db = getDb();
  const passwordHash = await argon2.hash(newPassword, ARGON2_OPTIONS);
  const now = Math.floor(Date.now() / 1000);

  db.prepare(`
    UPDATE users SET
      password_hash = ?,
      password_changed_at = ?,
      updated_at = ?
    WHERE id = ?
  `).run(passwordHash, now, now, userId);
}

export function recordFailedLogin(user: User): {
  isLocked: boolean;
  lockoutDuration: number | null;
} {
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);
  const attempts = user.failed_login_attempts + 1;

  let lockoutDuration: number | null = null;
  let lockoutUntil: number | null = null;

  for (const threshold of LOCKOUT_THRESHOLDS) {
    if (attempts >= threshold.attempts) {
      lockoutDuration = threshold.duration;
      lockoutUntil = now + threshold.duration;
    }
  }

  db.prepare(`
    UPDATE users SET
      failed_login_attempts = ?,
      lockout_until = ?,
      updated_at = ?
    WHERE id = ?
  `).run(attempts, lockoutUntil, now, user.id);

  return {
    isLocked: lockoutUntil !== null,
    lockoutDuration,
  };
}

export function recordSuccessfulLogin(
  userId: string,
  ipAddress: string | null
): void {
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);

  db.prepare(`
    UPDATE users SET
      failed_login_attempts = 0,
      lockout_until = NULL,
      last_login_at = ?,
      last_login_ip = ?,
      updated_at = ?
    WHERE id = ?
  `).run(now, ipAddress, now, userId);
}

export function isUserLocked(user: User): boolean {
  if (!user.lockout_until) return false;
  const now = Math.floor(Date.now() / 1000);
  return user.lockout_until > now;
}

export function getLockoutRemaining(user: User): number {
  if (!user.lockout_until) return 0;
  const now = Math.floor(Date.now() / 1000);
  return Math.max(0, user.lockout_until - now);
}

export function disableUser(userId: string): void {
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);

  db.prepare('UPDATE users SET is_disabled = 1, updated_at = ? WHERE id = ?').run(
    now,
    userId
  );
}

export function enableUser(userId: string): void {
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);

  db.prepare('UPDATE users SET is_disabled = 0, updated_at = ? WHERE id = ?').run(
    now,
    userId
  );
}

export function deleteUser(userId: string): void {
  const db = getDb();
  db.prepare('DELETE FROM users WHERE id = ?').run(userId);
}

export function listUsers(options: {
  limit?: number;
  offset?: number;
  search?: string;
  sortBy?: string;
  sortOrder?: 'asc' | 'desc';
}): { users: User[]; total: number } {
  const db = getDb();
  const {
    limit = 20,
    offset = 0,
    search,
    sortBy = 'created_at',
    sortOrder = 'desc',
  } = options;

  const allowedSortFields = [
    'created_at',
    'email',
    'last_login_at',
    'is_admin',
    'is_disabled',
  ];
  const sortField = allowedSortFields.includes(sortBy) ? sortBy : 'created_at';
  const order = sortOrder === 'asc' ? 'ASC' : 'DESC';

  let whereClause = '';
  const params: (string | number)[] = [];

  if (search) {
    whereClause = 'WHERE email LIKE ?';
    params.push(`%${search}%`);
  }

  const countQuery = `SELECT COUNT(*) as total FROM users ${whereClause}`;
  const { total } = db.prepare(countQuery).get(...params) as { total: number };

  const query = `
    SELECT * FROM users ${whereClause}
    ORDER BY ${sortField} ${order}
    LIMIT ? OFFSET ?
  `;
  params.push(limit, offset);

  const users = db.prepare(query).all(...params) as User[];

  return { users, total };
}

export function updateUserAdmin(userId: string, isAdmin: boolean): void {
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);

  db.prepare('UPDATE users SET is_admin = ?, updated_at = ? WHERE id = ?').run(
    isAdmin ? 1 : 0,
    now,
    userId
  );
}

export function regenerateEmailVerification(userId: string): string {
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);
  const token = nanoid(32);
  const expires = now + 24 * 60 * 60;

  db.prepare(`
    UPDATE users SET
      email_verification_token = ?,
      email_verification_expires = ?,
      updated_at = ?
    WHERE id = ?
  `).run(token, expires, now, userId);

  return token;
}

export interface UpdateProfileInput {
  username?: string;
  display_name?: string;
  first_name?: string;
  last_name?: string;
  avatar_url?: string;
  bio?: string;
  phone?: string;
  locale?: string;
  timezone?: string;
  metadata?: Record<string, unknown>;
}

export function updateUserProfile(userId: string, input: UpdateProfileInput): User | null {
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);

  const updates: string[] = ['updated_at = ?'];
  const params: (string | number | null)[] = [now];

  if (input.username !== undefined) {
    if (input.username) {
      const existing = db
        .prepare('SELECT id FROM users WHERE username = ? AND id != ?')
        .get(normalizeUsername(input.username), userId);
      if (existing) {
        throw new Error('USERNAME_EXISTS');
      }
    }
    updates.push('username = ?');
    params.push(input.username ? normalizeUsername(input.username) : null);
  }

  if (input.display_name !== undefined) {
    updates.push('display_name = ?');
    params.push(input.display_name || null);
  }

  if (input.first_name !== undefined) {
    updates.push('first_name = ?');
    params.push(input.first_name || null);
  }

  if (input.last_name !== undefined) {
    updates.push('last_name = ?');
    params.push(input.last_name || null);
  }

  if (input.avatar_url !== undefined) {
    updates.push('avatar_url = ?');
    params.push(input.avatar_url || null);
  }

  if (input.bio !== undefined) {
    updates.push('bio = ?');
    params.push(input.bio || null);
  }

  if (input.phone !== undefined) {
    updates.push('phone = ?');
    params.push(input.phone || null);
  }

  if (input.locale !== undefined) {
    updates.push('locale = ?');
    params.push(input.locale || 'en');
  }

  if (input.timezone !== undefined) {
    updates.push('timezone = ?');
    params.push(input.timezone || 'UTC');
  }

  if (input.metadata !== undefined) {
    updates.push('metadata = ?');
    params.push(input.metadata ? JSON.stringify(input.metadata) : null);
  }

  params.push(userId);

  db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...params);

  return getUserById(userId);
}

export function getUserByUsername(username: string): User | null {
  const db = getDb();
  return (
    (db
      .prepare('SELECT * FROM users WHERE username = ?')
      .get(normalizeUsername(username)) as User) || null
  );
}

export function assignRoleToUser(userId: string, roleId: string, grantedBy?: string): void {
  const db = getDb();
  const now = Math.floor(Date.now() / 1000);

  db.prepare(`
    INSERT OR IGNORE INTO user_roles (user_id, role_id, granted_at, granted_by)
    VALUES (?, ?, ?, ?)
  `).run(userId, roleId, now, grantedBy || null);
}

export function removeRoleFromUser(userId: string, roleId: string): void {
  const db = getDb();
  db.prepare('DELETE FROM user_roles WHERE user_id = ? AND role_id = ?').run(userId, roleId);
}

export function getRoleByName(name: string): { id: string; name: string; permissions: string[] } | null {
  const db = getDb();
  const role = db
    .prepare('SELECT * FROM roles WHERE name = ?')
    .get(name) as { id: string; name: string; permissions: string } | undefined;

  if (!role) return null;

  return {
    id: role.id,
    name: role.name,
    permissions: JSON.parse(role.permissions),
  };
}

export function getAllRoles(): { id: string; name: string; description: string | null; permissions: string[] }[] {
  const db = getDb();
  const roles = db.prepare('SELECT * FROM roles ORDER BY name').all() as {
    id: string;
    name: string;
    description: string | null;
    permissions: string;
  }[];

  return roles.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    permissions: JSON.parse(r.permissions),
  }));
}
