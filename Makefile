.PHONY: help up down restart logs status \
       db-up db-down db-logs \
       migrate migrate-dev migrate-create seed studio \
       build dev start stop \
       lint format test test-e2e test-cov \
       setup clean nuke

COMPOSE_DEV = docker compose -f docker-compose.dev.yml
COMPOSE_PROD = docker compose

# ─── Help ────────────────────────────────────────────────────────────
help: ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | \
		awk 'BEGIN {FS = ":.*?## "}; {printf "\033[36m%-20s\033[0m %s\n", $$1, $$2}'

# ─── Docker: infra only (postgres + redis) ──────────────────────────
db-up: ## Start postgres and redis
	$(COMPOSE_DEV) up -d postgres redis

db-down: ## Stop postgres and redis
	$(COMPOSE_DEV) stop postgres redis

db-logs: ## Tail postgres and redis logs
	$(COMPOSE_DEV) logs -f postgres redis

# ─── Docker: full stack ─────────────────────────────────────────────
up: ## Start all dev containers (app + db + redis)
	$(COMPOSE_DEV) up --build -d

down: ## Stop all dev containers
	$(COMPOSE_DEV) down

restart: down up ## Restart all dev containers

logs: ## Tail all container logs
	$(COMPOSE_DEV) logs -f

status: ## Show container status
	$(COMPOSE_DEV) ps

# ─── Docker: production ─────────────────────────────────────────────
prod-up: ## Start production stack
	$(COMPOSE_PROD) up --build -d

prod-down: ## Stop production stack
	$(COMPOSE_PROD) down

# ─── Prisma / Database ──────────────────────────────────────────────
migrate: ## Run pending migrations (deploy)
	npx prisma migrate deploy

migrate-dev: ## Create and apply migration in dev mode
	npx prisma migrate dev

migrate-create: ## Create a new migration (usage: make migrate-create NAME=add_field)
	npx prisma migrate dev --name $(NAME) --create-only

seed: ## Seed the database
	npx prisma db seed

studio: ## Open Prisma Studio (GUI)
	npx prisma studio

generate: ## Regenerate Prisma client
	npx prisma generate

db-reset: ## Reset database (drop + migrate + seed)
	npx prisma migrate reset --force

# ─── App ─────────────────────────────────────────────────────────────
build: ## Build the NestJS app
	npm run build

dev: ## Start in watch mode (hot reload)
	npm run start:dev

start: build ## Build and start the server
	node dist/src/main.js

stop: ## Stop the running server
	@lsof -ti:3000 | xargs kill -9 2>/dev/null && echo "Server stopped" || echo "No server running on port 3000"

# ─── Quality ─────────────────────────────────────────────────────────
lint: ## Run ESLint with auto-fix
	npm run lint

format: ## Run Prettier
	npm run format

test: ## Run unit tests
	npm run test

test-e2e: ## Run e2e tests
	npm run test:e2e

test-cov: ## Run tests with coverage
	npm run test:cov

# ─── Setup / Teardown ───────────────────────────────────────────────
setup: db-up ## Full setup: containers + install + migrate + seed
	@echo "Waiting for postgres to be ready..."
	@sleep 3
	npm install
	npx prisma generate
	npx prisma migrate deploy
	npx prisma db seed
	@echo ""
	@echo "✔ Setup complete. Run 'make dev' or 'make start' to launch the app."

clean: stop down ## Stop everything (app + containers)
	@echo "All services stopped."

nuke: stop ## Full reset: stop everything, remove volumes, reinstall
	$(COMPOSE_DEV) down -v
	rm -rf node_modules dist
	npm install
	npx prisma generate
	@echo "Run 'make setup' to reinitialize the database."
