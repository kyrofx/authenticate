#!/bin/sh
set -e

# Ensure data directory is writable (volume mounts override build-time chown)
if [ -d /app/data ] && [ ! -w /app/data ]; then
  echo "Fixing /app/data permissions..."
  chown -R nodejs:nodejs /app/data
fi

# Ensure keys subdirectory exists
mkdir -p /app/data/keys

# Auto-generate JWT keys if missing
if [ ! -f /app/data/keys/private.pem ]; then
  echo "Generating JWT key pair..."
  openssl genrsa -out /app/data/keys/private.pem 2048
  openssl rsa -in /app/data/keys/private.pem -pubout -out /app/data/keys/public.pem
  chown nodejs:nodejs /app/data/keys/private.pem /app/data/keys/public.pem
  echo "JWT keys generated."
fi

# Ensure data dir is owned by nodejs
chown -R nodejs:nodejs /app/data

exec "$@"
