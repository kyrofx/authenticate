# Railway Deploy Guide (`auth.kyro.dog`)

## 1. Create Railway service
- Create a new Railway project from this repo.
- Railway will use `Dockerfile` (configured in `railway.toml`).

## 2. Add a persistent volume
- Mount a volume to `/app/data`.
- This preserves:
  - SQLite database: `/app/data/auth.db`
  - JWT keys: `/app/data/keys/*.pem`

## 3. Set environment variables
- In Railway service variables, copy from `railway.env.example`.
- Required production values:
  - `BASE_URL=https://auth.kyro.dog`
  - `OIDC_ISSUER=https://auth.kyro.dog`
  - `CORS_ORIGINS=...` (include all allowed frontend origins)
  - `OIDC_COOKIE_KEYS` (two long random secrets)
  - `ADMIN_SESSION_SECRET` (long random secret)
  - `ADMIN_EMAIL`, `ADMIN_PASSWORD` (strong password)
  - `INSECURE_COOKIES=false`

## 4. Configure public domain
- Attach custom domain: `auth.kyro.dog`.
- Ensure DNS points to Railway.

## 5. First deploy behavior
- On first start, seed creates:
  - Admin user (`ADMIN_EMAIL` / `ADMIN_PASSWORD`)
  - Demo OAuth client
- On later restarts, seed skips if an admin already exists.

## 6. Production safety checks
- App now refuses to boot in production if `ADMIN_PASSWORD` is missing or default (`admin123`).
- Cookies are secure when `NODE_ENV=production` and `INSECURE_COOKIES=false`.

## 7. Verify after deploy
- `GET https://auth.kyro.dog/health` should return status JSON.
- OIDC discovery:
  - `https://auth.kyro.dog/.well-known/openid-configuration`
- Login to dashboard:
  - `https://auth.kyro.dog/dashboard`
