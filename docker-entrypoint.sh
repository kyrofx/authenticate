#!/bin/sh
set -e

# Ensure data directory is writable (volume mounts override build-time chown)
if [ -d /app/data ] && [ ! -w /app/data ]; then
  echo "Fixing /app/data permissions..."
  chown -R nodejs:nodejs /app/data
fi

# Ensure keys subdirectory exists
mkdir -p /app/data/keys
# The server (running as nodejs) creates its ML-DSA signing key in here.
chown nodejs:nodejs /app/data/keys
chmod 700 /app/data/keys

# Auto-generate JWT keys if missing
if [ ! -f /app/data/keys/private.pem ]; then
  echo "Generating JWT key pair..."
  openssl genrsa -out /app/data/keys/private.pem 3072
  openssl rsa -in /app/data/keys/private.pem -pubout -out /app/data/keys/public.pem
  chown nodejs:nodejs /app/data/keys/private.pem /app/data/keys/public.pem
  echo "JWT keys generated."
fi

# The private key is authoritative. Re-derive the public key from it on every
# start and replace public.pem if it is missing or belongs to a different key,
# so the two files can never silently diverge.
if openssl pkey -in /app/data/keys/private.pem -pubout -out /app/data/keys/public.pem.derived 2>/dev/null; then
  if [ ! -f /app/data/keys/public.pem ] || ! cmp -s /app/data/keys/public.pem.derived /app/data/keys/public.pem; then
    [ -f /app/data/keys/public.pem ] && echo "JWT public key did not match the private key; rewriting it."
    mv /app/data/keys/public.pem.derived /app/data/keys/public.pem
    chmod 644 /app/data/keys/public.pem
  else
    rm -f /app/data/keys/public.pem.derived
  fi
else
  rm -f /app/data/keys/public.pem.derived
  echo "WARNING: could not derive the JWT public key from /app/data/keys/private.pem" >&2
fi
chmod 600 /app/data/keys/private.pem

# Ensure data dir is owned by nodejs
chown -R nodejs:nodejs /app/data

exec "$@"
