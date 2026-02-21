#!/bin/sh
set -e

# Ensure data directory is writable (volume mounts override build-time chown)
if [ -d /app/data ] && [ ! -w /app/data ]; then
  echo "Fixing /app/data permissions..."
  chown -R nodejs:nodejs /app/data
fi

# Ensure keys subdirectory exists
mkdir -p /app/data/keys

exec "$@"
