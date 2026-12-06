# Integration Guide

This guide covers how to integrate your application with Aegis as an OAuth 2.0 / OpenID Connect identity provider.

---

## Table of Contents

- [Overview](#overview)
- [Prerequisites](#prerequisites)
- [Register Your Application](#register-your-application)
- [Authentication Flow (Authorization Code + PKCE)](#authentication-flow-authorization-code--pkce)
  - [1. Redirect to Login](#1-redirect-to-login)
  - [2. Handle the Callback](#2-handle-the-callback)
  - [3. Get User Info](#3-get-user-info)
  - [4. Refresh Tokens](#4-refresh-tokens)
  - [5. Logout](#5-logout)
- [OIDC Discovery](#oidc-discovery)
- [Token Reference](#token-reference)
- [Server-Side API (API Keys)](#server-side-api-api-keys)
  - [Verify a Token](#verify-a-token)
  - [Look Up a User](#look-up-a-user)
  - [Get User Roles](#get-user-roles)
  - [Batch User Lookup](#batch-user-lookup)
  - [Check User Existence](#check-user-existence)
- [Account API (User Access Tokens)](#account-api-user-access-tokens)
- [Avatars and Media](#avatars-and-media)
  - [Avatar Endpoint](#avatar-endpoint)
  - [Direct File URLs](#direct-file-urls)
  - [Using Avatars in Your App](#using-avatars-in-your-app)
- [Framework Examples](#framework-examples)
  - [Next.js (App Router)](#nextjs-app-router)
  - [Express / Node.js](#express--nodejs)
  - [Python (Flask)](#python-flask)
  - [Go](#go)
  - [Generic SPA (JavaScript)](#generic-spa-javascript)
- [Using an OIDC Client Library](#using-an-oidc-client-library)
- [Scopes and Claims](#scopes-and-claims)
- [Error Handling](#error-handling)
- [Security Checklist](#security-checklist)

---

## Overview

Aegis is a standards-compliant OpenID Connect (OIDC) provider. Any application that supports OAuth 2.0 Authorization Code flow with PKCE can integrate with it. This includes web apps, mobile apps, CLIs, and backend services.

**Key details:**

| Item | Value |
|------|-------|
| Protocol | OAuth 2.0 + OpenID Connect 1.0 |
| Required flow | Authorization Code with PKCE (S256) |
| Token format | JWT (RS256; ML-DSA-65 optional, see [Post-quantum signatures](#post-quantum-signatures)) |
| Discovery URL | `{ISSUER}/.well-known/openid-configuration` |
| Default scopes | `openid profile email` |

---

## Prerequisites

- Aegis server running and accessible (e.g. `https://auth.example.com`)
- Admin access to register a client application
- An API key (optional, for server-side token verification and user lookups)

---

## Register Your Application

Before integrating, create an OAuth client in the Aegis admin dashboard:

1. Log into the admin dashboard
2. Navigate to **Clients** and click **Create Client**
3. Fill in the required fields:

| Field | Example | Notes |
|-------|---------|-------|
| Name | `My App` | Display name shown on consent screen |
| Redirect URIs | `https://myapp.com/callback` | Where users return after login. Add one per environment (dev, staging, prod). |
| Post-Logout Redirect URIs | `https://myapp.com` | Where users go after logout (optional) |
| Grant Types | `authorization_code`, `refresh_token` | Keep defaults |
| Scope | `openid profile email` | Keep defaults |

4. Save and copy the **Client ID** and **Client Secret**

> **Important:** Keep the client secret safe. Never expose it in frontend code. If your app is a public client (SPA, mobile), you still use PKCE but should not embed a client secret in the bundle.

---

## Authentication Flow (Authorization Code + PKCE)

### 1. Redirect to Login

Generate a PKCE code verifier/challenge pair and redirect the user to the authorization endpoint.

```
GET {ISSUER}/auth?
  response_type=code
  &client_id={CLIENT_ID}
  &redirect_uri={REDIRECT_URI}
  &scope=openid profile email
  &state={RANDOM_STATE}
  &code_challenge={CODE_CHALLENGE}
  &code_challenge_method=S256
```

**PKCE generation (pseudocode):**

```
code_verifier  = random_bytes(32) → base64url encode
code_challenge = sha256(code_verifier) → base64url encode
```

Store `code_verifier` and `state` in the user's session (server-side) or session storage (SPA). These are needed when handling the callback.

### 2. Handle the Callback

After the user logs in and consents, they're redirected back to your `redirect_uri` with:

```
GET {REDIRECT_URI}?code={AUTH_CODE}&state={STATE}
```

**Validate** that `state` matches what you stored, then exchange the code for tokens:

```
POST {ISSUER}/token
Content-Type: application/x-www-form-urlencoded
Authorization: Basic base64({CLIENT_ID}:{CLIENT_SECRET})

grant_type=authorization_code
&code={AUTH_CODE}
&redirect_uri={REDIRECT_URI}
&code_verifier={CODE_VERIFIER}
```

**Response:**

```json
{
  "access_token": "eyJhbG...",
  "id_token": "eyJhbG...",
  "refresh_token": "abc123...",
  "token_type": "Bearer",
  "expires_in": 3600,
  "scope": "openid profile email"
}
```

### 3. Get User Info

Use the access token to fetch the authenticated user's profile:

```
GET {ISSUER}/userinfo
Authorization: Bearer {ACCESS_TOKEN}
```

**Response:**

```json
{
  "sub": "user-uuid",
  "email": "user@example.com",
  "email_verified": true,
  "name": "Jane Doe",
  "preferred_username": "janedoe",
  "given_name": "Jane",
  "family_name": "Doe",
  "picture": "https://auth.example.com/uploads/avatars/abc.jpg"
}
```

### 4. Refresh Tokens

Access tokens expire after 1 hour. Use the refresh token to get a new one without requiring the user to log in again:

```
POST {ISSUER}/token
Content-Type: application/x-www-form-urlencoded
Authorization: Basic base64({CLIENT_ID}:{CLIENT_SECRET})

grant_type=refresh_token
&refresh_token={REFRESH_TOKEN}
```

Refresh tokens are valid for 14 days.

### 5. Logout

To log the user out and end their session on Aegis:

```
GET {ISSUER}/session/end?
  id_token_hint={ID_TOKEN}
  &post_logout_redirect_uri={POST_LOGOUT_URI}
```

The user will be shown a confirmation page, then redirected to your `post_logout_redirect_uri` (must be registered on the client).

---

## OIDC Discovery

Aegis publishes its configuration at the standard discovery endpoint:

```
GET {ISSUER}/.well-known/openid-configuration
```

This returns all endpoints, supported scopes, signing algorithms, and other metadata. Most OIDC client libraries can auto-configure themselves from this URL.

---

## Token Reference

| Token | Format | Lifetime | Usage |
|-------|--------|----------|-------|
| Access Token | JWT (RS256) | 1 hour | API authorization, userinfo requests |
| ID Token | JWT (RS256) | 1 hour | User identity claims for your app |
| Refresh Token | Opaque | 14 days | Get new access tokens silently |
| Authorization Code | Opaque | 60 seconds | One-time use, exchanged for tokens |

### Post-quantum signatures

Aegis publishes a second signing key in its JWKS: ML-DSA-65 (FIPS 204), as a JWK with `kty: "AKP"`. RS256 remains the default, so nothing changes for existing clients. A JWKS consumer that does not know the `AKP` key type should skip that entry; select keys by `kid` and `alg`, not by position.

- **ID tokens.** An administrator can switch a client with `PATCH /api/admin/clients/{id}` and `{"idTokenSignedResponseAlg": "ML-DSA-65"}`. Do this only when the client's JWT library verifies ML-DSA (for example `jose` 6.1 or later on Node.js 24.7 or later).
- **Access tokens.** `OIDC_ACCESS_TOKEN_SIGNING_ALG=ML-DSA-65` signs every JWT access token with the ML-DSA key. The account API and `/api/v1/verify-token` accept both algorithms; any other API that verifies these tokens itself must support ML-DSA first.

ML-DSA needs Node.js 24.7 or later on the server. On an older runtime the key is not created and only RS256 is offered.

Access and ID tokens can be verified locally using the public key from the JWKS endpoint:

```
GET {ISSUER}/jwks
```

---

## Server-Side API (API Keys)

For backend-to-backend communication, Aegis provides an API authenticated with API keys. Create an API key in the admin dashboard under **API Keys**.

All API requests use Bearer token authentication:

```
Authorization: Bearer {API_KEY}
```

### Verify a Token

Validate an access token server-side and get the user's identity.

```
POST {ISSUER}/api/v1/verify-token
Authorization: Bearer {API_KEY}
Content-Type: application/json

{ "token": "{ACCESS_TOKEN}" }
```

**Response (valid):**

```json
{
  "active": true,
  "sub": "user-uuid",
  "email": "user@example.com",
  "email_verified": true,
  "exp": 1700000000,
  "iat": 1699996400,
  "iss": "https://auth.example.com",
  "aud": "https://auth.example.com"
}
```

**Response (invalid/expired):**

```json
{ "active": false }
```

**Required scope:** `token:verify`

### Look Up a User

Fetch a user by ID, email, or username.

```
GET {ISSUER}/api/v1/users/{identifier}
Authorization: Bearer {API_KEY}
```

Where `{identifier}` can be a user ID, email address, or username.

**Required scope:** `user:read`

### Get User Roles

```
GET {ISSUER}/api/v1/users/{id}/roles
Authorization: Bearer {API_KEY}
```

**Response:**

```json
{ "roles": ["user", "admin"] }
```

**Required scope:** `user:read`

### Batch User Lookup

Fetch up to 100 users by ID in a single request.

```
POST {ISSUER}/api/v1/users/batch
Authorization: Bearer {API_KEY}
Content-Type: application/json

{ "ids": ["uuid-1", "uuid-2", "uuid-3"] }
```

**Required scope:** `user:read`

### Check User Existence

```
GET {ISSUER}/api/v1/users/{id}/exists
Authorization: Bearer {API_KEY}
```

**Response:**

```json
{ "exists": true }
```

**Required scope:** `user:read`

---

## Account API (User Access Tokens)

Lets an application read and edit the signed-in user's own Aegis profile (name, username, bio, avatar) with the user's access token. Aegis is the source of truth for these fields.

| Method | Path | Required scope |
|--------|------|----------------|
| `GET` | `/api/account/profile` | `profile` |
| `PATCH` | `/api/account/profile` | `profile:write` |
| `POST` | `/api/account/avatar` | `profile:write` |
| `DELETE` | `/api/account/avatar` | `profile:write` |

**Token requirements.** `Authorization: Bearer {ACCESS_TOKEN}` with a JWT access token (`typ: at+jwt`, RS256) issued by Aegis for the resource `{ISSUER}` (its `aud` must be the issuer). Tokens for other resources, ID tokens, client-credentials tokens and DPoP-bound tokens are refused. The user must still exist, be enabled and not locked, still be authorized for the client, and still hold a grant for it. Requests carry no cookies and get no CORS headers; the API is meant for native and server-side clients.

**Getting a token for this API.** Include `resource={ISSUER}` at `/authorize` and send `resource={ISSUER}` at the token endpoint (code exchange or refresh). The client's registered `scope` must include `profile:write` to request it. Each access token has exactly one audience; to also call another API, list both resources at `/authorize` and pick one per token request. With the `openid` scope, a token request without `resource` returns an opaque UserInfo token that this API does not accept.

**Response** (all four endpoints):

```json
{
  "id": "V1StGXR8_Z5jdHi6B-myT",
  "email": "user@example.com",
  "emailVerified": true,
  "username": "ada",
  "displayName": "Ada",
  "firstName": "Ada",
  "lastName": "Lovelace",
  "bio": "Hi",
  "avatarUrl": "https://auth.example.com/uploads/avatars/V1StGXR8_Z5jdHi6B-myT-abc123def456.jpg",
  "updatedAt": "2026-12-04T12:00:00.000Z"
}
```

`email` and `emailVerified` are only present when the token also carries the `email` scope. `avatarUrl` is an absolute URL or `null`. `updatedAt` is the account's last-modified time, which also changes on sign-in.

**PATCH /api/account/profile** takes a JSON object with any subset of `username`, `displayName`, `firstName`, `lastName`, `bio`. `null` clears a field; unknown keys are rejected. Limits: `username` 3-32 characters of `A-Z a-z 0-9 _ -` (stored lower-case), `displayName` 100, `firstName` and `lastName` 50, `bio` 500.

**POST /api/account/avatar** takes `multipart/form-data` with one file in the field `file`, at most 2 MB. The file type is detected from its contents (JPEG, PNG, GIF or WebP); the declared Content-Type and filename are ignored. The previous avatar file is deleted. **DELETE /api/account/avatar** removes it.

**Errors:**

| Status | Body | Notes |
|--------|------|-------|
| `400` | `{ "error": "Invalid input", "details": [...] }` | Validation, malformed JSON, missing or non-image file, file too large |
| `401` | `{ "error": "invalid_token" }` | `WWW-Authenticate: Bearer error="invalid_token"` (just `Bearer` when no token was sent) |
| `403` | `{ "error": "insufficient_scope", "scope": "profile:write" }` | `WWW-Authenticate: Bearer error="insufficient_scope", scope="profile:write"` |
| `409` | `{ "error": "Username already taken" }` | |
| `429` | `{ "error": "Too many requests. Try again later." }` | Per IP, `RATE_LIMIT_MAX_REQUESTS` per `RATE_LIMIT_WINDOW_MS` |

JWT access tokens are not stored by Aegis and cannot be revoked individually; they last `access_token_ttl` (1 hour unless set on the client). This API rejects them early once the user has no grant left for the client, the user's tokens were revoked (password change, sign out everywhere), or the user or client is disabled.

---

## Avatars and Media

Aegis serves uploaded media (avatars, client backgrounds) publicly with full cross-origin support. External applications can reference these files directly without any authentication.

### Avatar Endpoint

The simplest way to display a user's avatar is the public redirect endpoint:

```
GET {ISSUER}/avatar/{identifier}
```

Where `{identifier}` can be a **user ID**, **email**, or **username**. This returns a `302` redirect to the actual avatar file. No authentication required.

**Example:**

```
GET https://auth.example.com/avatar/janedoe      -> 302 -> /uploads/avatars/abc-1700000000.jpg
GET https://auth.example.com/avatar/user-uuid     -> 302 -> /uploads/avatars/abc-1700000000.jpg
GET https://auth.example.com/avatar/jane@test.com -> 302 -> /uploads/avatars/abc-1700000000.jpg
```

If the user doesn't exist or has no avatar set, returns `404`:

```json
{ "error": "Avatar not found" }
```

This endpoint is stable -- the URL stays the same even when the user uploads a new avatar, so you can use it directly in `<img>` tags:

```html
<img src="https://auth.example.com/avatar/janedoe" alt="Jane's avatar" />
```

### Direct File URLs

If you already have the avatar path from the API (e.g. from the userinfo endpoint or a user lookup), you can use it directly:

```
GET {ISSUER}{avatar_url}
```

For example, if the API returns `avatar_url: "/uploads/avatars/abc-1700000000.jpg"`, the full URL is:

```
https://auth.example.com/uploads/avatars/abc-1700000000.jpg
```

All files under `/uploads/` are served with:
- `Access-Control-Allow-Origin: *` (usable from any domain via `fetch`, `<img>`, etc.)
- `Cache-Control: public, max-age=3600, immutable` (cached for 1 hour)
- No authentication required

### Using Avatars in Your App

**HTML (simplest):**

```html
<!-- Stable URL by username — always resolves to current avatar -->
<img src="https://auth.example.com/avatar/janedoe" alt="Avatar" width="48" height="48" />
```

**React / Next.js:**

```tsx
function UserAvatar({ username }: { username: string }) {
  const AUTH_SERVER = process.env.NEXT_PUBLIC_AUTH_SERVER_URL;
  return (
    <img
      src={`${AUTH_SERVER}/avatar/${username}`}
      alt={`${username}'s avatar`}
      width={48}
      height={48}
      onError={(e) => {
        // Fallback if no avatar set
        (e.target as HTMLImageElement).src = "/default-avatar.png";
      }}
    />
  );
}
```

**Fetching via JavaScript (e.g. for canvas, blob processing):**

```js
// Works cross-origin thanks to CORS headers
const res = await fetch(`https://auth.example.com/avatar/janedoe`);
if (res.ok) {
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  document.getElementById("avatar").src = url;
}
```

**Using the avatar URL from the OIDC userinfo/ID token:**

The `picture` claim in the userinfo response and ID token is an absolute URL. Use it as is:

```js
const userinfo = await getUserInfo(accessToken);
const avatarUrl = userinfo.picture || "/default-avatar.png";
```

---

## Framework Examples

Replace `AUTH_SERVER` with your Aegis URL (e.g. `https://auth.example.com`).

### Next.js (App Router)

```ts
// lib/auth.ts
import crypto from "crypto";

const AUTH_SERVER = process.env.AUTH_SERVER_URL!;
const CLIENT_ID = process.env.CLIENT_ID!;
const CLIENT_SECRET = process.env.CLIENT_SECRET!;
const REDIRECT_URI = process.env.REDIRECT_URI!; // e.g. http://localhost:3000/api/auth/callback

export function generatePKCE() {
  const verifier = crypto.randomBytes(32).toString("base64url");
  const challenge = crypto
    .createHash("sha256")
    .update(verifier)
    .digest("base64url");
  return { verifier, challenge };
}

export function getAuthorizationUrl(state: string, codeChallenge: string) {
  const params = new URLSearchParams({
    response_type: "code",
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    scope: "openid profile email",
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
  });
  return `${AUTH_SERVER}/auth?${params}`;
}

export async function exchangeCode(code: string, codeVerifier: string) {
  const res = await fetch(`${AUTH_SERVER}/token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Authorization: `Basic ${Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString("base64")}`,
    },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: REDIRECT_URI,
      code_verifier: codeVerifier,
    }),
  });
  return res.json();
}

export async function getUserInfo(accessToken: string) {
  const res = await fetch(`${AUTH_SERVER}/userinfo`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  return res.json();
}
```

```ts
// app/api/auth/login/route.ts
import { NextResponse } from "next/server";
import { generatePKCE, getAuthorizationUrl } from "@/lib/auth";
import crypto from "crypto";
import { cookies } from "next/headers";

export async function GET() {
  const { verifier, challenge } = generatePKCE();
  const state = crypto.randomBytes(16).toString("hex");

  const cookieStore = await cookies();
  cookieStore.set("pkce_verifier", verifier, { httpOnly: true, maxAge: 600 });
  cookieStore.set("oauth_state", state, { httpOnly: true, maxAge: 600 });

  return NextResponse.redirect(getAuthorizationUrl(state, challenge));
}
```

```ts
// app/api/auth/callback/route.ts
import { NextRequest, NextResponse } from "next/server";
import { exchangeCode, getUserInfo } from "@/lib/auth";
import { cookies } from "next/headers";

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code")!;
  const state = req.nextUrl.searchParams.get("state")!;

  const cookieStore = await cookies();
  const savedState = cookieStore.get("oauth_state")?.value;
  const verifier = cookieStore.get("pkce_verifier")?.value;

  if (state !== savedState) {
    return NextResponse.json({ error: "State mismatch" }, { status: 400 });
  }

  const tokens = await exchangeCode(code, verifier!);
  const user = await getUserInfo(tokens.access_token);

  // Store tokens in session/cookie/database as needed
  // Then redirect to your app
  const response = NextResponse.redirect(new URL("/", req.url));
  response.cookies.set("access_token", tokens.access_token, {
    httpOnly: true,
    maxAge: 3600,
  });
  return response;
}
```

### Express / Node.js

See the full working example in [`examples/oauth-test-app/`](../examples/oauth-test-app/) for a complete Express integration.

Key excerpt:

```ts
import crypto from "crypto";

// Generate PKCE pair
const codeVerifier = crypto.randomBytes(32).toString("base64url");
const codeChallenge = crypto
  .createHash("sha256")
  .update(codeVerifier)
  .digest("base64url");

// Redirect user to login
const params = new URLSearchParams({
  response_type: "code",
  client_id: CLIENT_ID,
  redirect_uri: REDIRECT_URI,
  scope: "openid profile email",
  state: crypto.randomBytes(16).toString("hex"),
  code_challenge: codeChallenge,
  code_challenge_method: "S256",
});
res.redirect(`${AUTH_SERVER}/auth?${params}`);
```

### Python (Flask)

```python
import os, hashlib, base64, secrets, requests
from flask import Flask, redirect, request, session, url_for

app = Flask(__name__)
app.secret_key = os.urandom(32)

AUTH_SERVER = os.environ["AUTH_SERVER_URL"]  # e.g. https://auth.example.com
CLIENT_ID = os.environ["CLIENT_ID"]
CLIENT_SECRET = os.environ["CLIENT_SECRET"]
REDIRECT_URI = os.environ["REDIRECT_URI"]  # e.g. http://localhost:5000/callback


def generate_pkce():
    verifier = base64.urlsafe_b64encode(secrets.token_bytes(32)).rstrip(b"=").decode()
    challenge = (
        base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest())
        .rstrip(b"=")
        .decode()
    )
    return verifier, challenge


@app.route("/login")
def login():
    verifier, challenge = generate_pkce()
    state = secrets.token_hex(16)
    session["pkce_verifier"] = verifier
    session["oauth_state"] = state

    params = {
        "response_type": "code",
        "client_id": CLIENT_ID,
        "redirect_uri": REDIRECT_URI,
        "scope": "openid profile email",
        "state": state,
        "code_challenge": challenge,
        "code_challenge_method": "S256",
    }
    return redirect(f"{AUTH_SERVER}/auth?{'&'.join(f'{k}={v}' for k, v in params.items())}")


@app.route("/callback")
def callback():
    if request.args.get("state") != session.pop("oauth_state", None):
        return "State mismatch", 400

    token_res = requests.post(
        f"{AUTH_SERVER}/token",
        data={
            "grant_type": "authorization_code",
            "code": request.args["code"],
            "redirect_uri": REDIRECT_URI,
            "code_verifier": session.pop("pkce_verifier"),
        },
        auth=(CLIENT_ID, CLIENT_SECRET),
    )
    tokens = token_res.json()
    session["access_token"] = tokens["access_token"]

    userinfo = requests.get(
        f"{AUTH_SERVER}/userinfo",
        headers={"Authorization": f"Bearer {tokens['access_token']}"},
    ).json()

    return f"Hello, {userinfo.get('name', userinfo['sub'])}!"
```

### Go

```go
package main

import (
	"context"
	"fmt"
	"net/http"
	"os"

	"github.com/coreos/go-oidc/v3/oidc"
	"golang.org/x/oauth2"
)

func main() {
	ctx := context.Background()
	issuer := os.Getenv("AUTH_SERVER_URL") // e.g. https://auth.example.com

	provider, err := oidc.NewProvider(ctx, issuer)
	if err != nil {
		panic(err)
	}

	config := &oauth2.Config{
		ClientID:     os.Getenv("CLIENT_ID"),
		ClientSecret: os.Getenv("CLIENT_SECRET"),
		RedirectURL:  os.Getenv("REDIRECT_URI"),
		Endpoint:     provider.Endpoint(),
		Scopes:       []string{oidc.ScopeOpenID, "profile", "email"},
	}

	verifier := provider.Verifier(&oidc.Config{ClientID: config.ClientID})

	http.HandleFunc("/login", func(w http.ResponseWriter, r *http.Request) {
		// Note: use oauth2.S256ChallengeOption for PKCE
		state := "random-state" // generate a real random state
		http.Redirect(w, r, config.AuthCodeURL(state, oauth2.S256ChallengeOption(oauth2.GenerateVerifier())), http.StatusFound)
	})

	http.HandleFunc("/callback", func(w http.ResponseWriter, r *http.Request) {
		code := r.URL.Query().Get("code")
		token, err := config.Exchange(ctx, code) // pass PKCE verifier option here
		if err != nil {
			http.Error(w, err.Error(), 500)
			return
		}

		rawIDToken, ok := token.Extra("id_token").(string)
		if !ok {
			http.Error(w, "missing id_token", 500)
			return
		}

		idToken, err := verifier.Verify(ctx, rawIDToken)
		if err != nil {
			http.Error(w, err.Error(), 500)
			return
		}

		var claims struct {
			Email string `json:"email"`
			Name  string `json:"name"`
		}
		idToken.Claims(&claims)

		fmt.Fprintf(w, "Hello, %s (%s)!", claims.Name, claims.Email)
	})

	http.ListenAndServe(":8080", nil)
}
```

### Generic SPA (JavaScript)

For single-page apps, use PKCE without a client secret. Register your client as a public client.

```js
// auth.js
const AUTH_SERVER = "https://auth.example.com";
const CLIENT_ID = "your-client-id";
const REDIRECT_URI = "http://localhost:5173/callback";

async function generatePKCE() {
  const array = new Uint8Array(32);
  crypto.getRandomValues(array);
  const verifier = btoa(String.fromCharCode(...array))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

  const hash = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(verifier),
  );
  const challenge = btoa(String.fromCharCode(...new Uint8Array(hash)))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

  return { verifier, challenge };
}

async function login() {
  const { verifier, challenge } = await generatePKCE();
  const state = crypto.randomUUID();

  sessionStorage.setItem("pkce_verifier", verifier);
  sessionStorage.setItem("oauth_state", state);

  const params = new URLSearchParams({
    response_type: "code",
    client_id: CLIENT_ID,
    redirect_uri: REDIRECT_URI,
    scope: "openid profile email",
    state,
    code_challenge: challenge,
    code_challenge_method: "S256",
  });

  window.location.href = `${AUTH_SERVER}/auth?${params}`;
}

async function handleCallback() {
  const params = new URLSearchParams(window.location.search);
  const code = params.get("code");
  const state = params.get("state");

  if (state !== sessionStorage.getItem("oauth_state")) {
    throw new Error("State mismatch");
  }

  const res = await fetch(`${AUTH_SERVER}/token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: REDIRECT_URI,
      client_id: CLIENT_ID,
      code_verifier: sessionStorage.getItem("pkce_verifier"),
    }),
  });

  const tokens = await res.json();
  sessionStorage.removeItem("pkce_verifier");
  sessionStorage.removeItem("oauth_state");

  return tokens;
}
```

---

## Using an OIDC Client Library

Instead of implementing the flow manually, you can use any standards-compliant OIDC client library and point it at the discovery URL.

**Popular libraries:**

| Language | Library | Auto-discovery |
|----------|---------|---------------|
| Node.js | `openid-client` | Yes |
| Python | `Authlib` | Yes |
| Go | `go-oidc` | Yes |
| .NET | `Microsoft.AspNetCore.Authentication.OpenIdConnect` | Yes |
| Java | Spring Security OAuth2 | Yes |
| JavaScript (SPA) | `oidc-client-ts` | Yes |
| PHP | `jumbojett/openid-connect-php` | Yes |

Example with `openid-client` (Node.js):

```ts
import { Issuer } from "openid-client";

const issuer = await Issuer.discover("https://auth.example.com");
const client = new issuer.Client({
  client_id: "your-client-id",
  client_secret: "your-client-secret",
  redirect_uris: ["http://localhost:3000/callback"],
  response_types: ["code"],
  token_endpoint_auth_method: "client_secret_basic",
});

// Generate authorization URL with PKCE
const code_verifier = generators.codeVerifier();
const code_challenge = generators.codeChallenge(code_verifier);

const authUrl = client.authorizationUrl({
  scope: "openid profile email",
  code_challenge,
  code_challenge_method: "S256",
});
```

---

## Scopes and Claims

| Scope | Claims Returned |
|-------|----------------|
| `openid` | `sub` |
| `email` | `email`, `email_verified` |
| `profile` | `name`, `preferred_username`, `given_name`, `family_name`, `picture` (absolute URL) |
| `profile:write` | None. Lets the [Account API](#account-api-user-access-tokens) edit the profile; the client's registered `scope` must include it |

Request scopes as a space-separated string: `scope=openid profile email`

---

## Error Handling

**Authorization errors** are returned as query parameters on your redirect URI:

```
{REDIRECT_URI}?error=access_denied&error_description=User+denied+consent
```

Common error codes:

| Error | Meaning |
|-------|---------|
| `access_denied` | User denied consent or is not authorized for this client |
| `invalid_request` | Missing or invalid parameters |
| `invalid_client` | Bad client_id or client_secret |
| `invalid_grant` | Expired or already-used authorization code |
| `unauthorized_client` | Client not allowed to use this grant type |

**Token endpoint errors** are returned as JSON with HTTP 400:

```json
{
  "error": "invalid_grant",
  "error_description": "Authorization code has expired"
}
```

---

## Security Checklist

- [ ] Always use PKCE (required by Aegis, S256 only)
- [ ] Validate the `state` parameter on callback to prevent CSRF
- [ ] Store tokens server-side when possible (httpOnly cookies)
- [ ] Never expose client secrets in frontend code
- [ ] Use HTTPS in production
- [ ] Set short access token lifetimes (1 hour default) and use refresh tokens
- [ ] Verify the `iss` and `aud` claims when validating JWTs locally
- [ ] Register only the exact redirect URIs you need
- [ ] Rotate client secrets periodically via the admin dashboard
