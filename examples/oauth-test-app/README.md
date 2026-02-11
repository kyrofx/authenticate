# OAuth Test App

A standalone test client demonstrating the complete OAuth Authorization Code + PKCE flow against the auth server.

## Prerequisites

- Auth server running at `http://localhost:3000` (via `docker compose up`)
- Node.js 18+

## Setup

```bash
npm install
npm run setup    # Registers OAuth client + API key, writes .env
npm start        # Starts test app at http://localhost:3001
```

The setup script logs into the admin API, creates an OAuth client and API key, and writes credentials to `.env`.

Default admin credentials: `admin@example.com` / `admin123`. Override with `ADMIN_EMAIL` and `ADMIN_PASSWORD` env vars.

## Usage

1. Open http://localhost:3001
2. Click **Login with OAuth** -- redirects to auth server
3. Log in and approve the consent screen
4. Redirected back with tokens -- view decoded JWTs on the Profile page
5. Test **Refresh Token**, **API Verify**, and **Logout** from the nav bar

## Routes

| Route | Description |
|-------|-------------|
| `GET /` | Home -- shows login button or current auth state |
| `GET /login` | Generates PKCE pair + state, redirects to auth server |
| `GET /callback` | Validates state, exchanges code for tokens |
| `GET /profile` | Shows userinfo + decoded access/ID tokens |
| `GET /refresh` | Uses refresh token to get new access token |
| `GET /api-test` | Validates access token via the API key verify endpoint |
| `GET /logout` | Clears session, redirects to auth server logout |

## Configuration

All config lives in `.env` (created by setup):

| Variable | Description |
|----------|-------------|
| `AUTH_SERVER_URL` | Auth server base URL (default: `http://localhost:3000`) |
| `CLIENT_ID` | OAuth client ID |
| `CLIENT_SECRET` | OAuth client secret |
| `API_KEY` | API key with `token:verify` scope |
| `PORT` | Test app port (default: `3001`) |
