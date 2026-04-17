#!/usr/bin/env bash
#
# setup.sh - Bootstrap the SaaS Platform development environment.
#
# Usage:
#   ./scripts/setup.sh
#
# What this script does:
#   1. Copies .env.example to .env (if .env does not already exist)
#   2. Installs npm dependencies
#   3. Starts PostgreSQL and Redis via Docker Compose
#   4. Waits for PostgreSQL to accept connections
#   5. Runs Prisma migrations (dev mode)
#   6. Seeds the database
#

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"

cd "$PROJECT_ROOT"

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

log()  { printf "\033[1;34m==>\033[0m %s\n" "$*"; }
ok()   { printf "\033[1;32m OK\033[0m %s\n" "$*"; }
fail() { printf "\033[1;31mERR\033[0m %s\n" "$*"; exit 1; }

# ---------------------------------------------------------------------------
# 1. Environment file
# ---------------------------------------------------------------------------

if [ ! -f .env ]; then
  if [ -f .env.example ]; then
    log "Copying .env.example to .env"
    cp .env.example .env
    ok ".env created"
  else
    fail ".env.example not found. Please create one first."
  fi
else
  ok ".env already exists, skipping copy"
fi

# ---------------------------------------------------------------------------
# 2. Install dependencies
# ---------------------------------------------------------------------------

log "Installing npm dependencies..."
npm install
ok "Dependencies installed"

# ---------------------------------------------------------------------------
# 3. Docker Compose (Postgres + Redis only)
# ---------------------------------------------------------------------------

log "Starting PostgreSQL and Redis containers..."

# Start only the database and cache services (skip the app container)
docker compose -f docker-compose.dev.yml up -d postgres redis
ok "Docker containers started"

# ---------------------------------------------------------------------------
# 4. Wait for PostgreSQL
# ---------------------------------------------------------------------------

log "Waiting for PostgreSQL to be ready..."

MAX_RETRIES=30
RETRY_INTERVAL=2
RETRIES=0

until docker compose -f docker-compose.dev.yml exec -T postgres \
  pg_isready -U saas_user -d saas_platform -q 2>/dev/null; do
  RETRIES=$((RETRIES + 1))
  if [ "$RETRIES" -ge "$MAX_RETRIES" ]; then
    fail "PostgreSQL did not become ready after $((MAX_RETRIES * RETRY_INTERVAL)) seconds"
  fi
  sleep "$RETRY_INTERVAL"
done

ok "PostgreSQL is ready"

# ---------------------------------------------------------------------------
# 5. Run Prisma migrations
# ---------------------------------------------------------------------------

log "Running Prisma migrations..."
npx prisma migrate dev --name init --skip-generate 2>/dev/null || npx prisma migrate dev
npx prisma generate
ok "Migrations applied and Prisma Client generated"

# ---------------------------------------------------------------------------
# 6. Seed the database
# ---------------------------------------------------------------------------

log "Seeding the database..."
npx prisma db seed
ok "Database seeded"

# ---------------------------------------------------------------------------
# Done
# ---------------------------------------------------------------------------

echo ""
log "Setup complete! You can now start the application:"
echo ""
echo "  npm run start:dev"
echo ""
echo "  Admin credentials:  admin@acme.com / password123"
echo "  API:                http://localhost:3000"
echo "  Swagger:            http://localhost:3000/api/docs"
echo ""
