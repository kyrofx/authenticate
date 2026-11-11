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
  - `TRUST_PROXY=1` (Railway's edge proxy; use `2` if Cloudflare or another proxy is also in front)

## 4. Configure public domain
- Attach custom domain: `auth.kyro.dog`.
- Ensure DNS points to Railway.

## 5. First deploy behavior
- On first start, seed creates:
  - Admin user (`ADMIN_EMAIL` / `ADMIN_PASSWORD`)
  - Demo OAuth client
- On later restarts, seed skips if an admin already exists.

## 6. Production safety checks
- The initial admin is only created when `ADMIN_PASSWORD` is set and passes the password policy. Defaults and placeholders (`admin123`, `replace-with-strong-password`, ...) are rejected and the seed is skipped.
- `X-Forwarded-*` headers are honoured only for the hops declared in `TRUST_PROXY`. On Railway it defaults to one hop when unset.
- Cookies are secure when `NODE_ENV=production` and `INSECURE_COOKIES=false`.

## 7. Verify after deploy
- `GET https://auth.kyro.dog/health` should return status JSON.
- OIDC discovery:
  - `https://auth.kyro.dog/.well-known/openid-configuration`
- Login to dashboard:
  - `https://auth.kyro.dog/dashboard`
