# NEC Capstone Opportunities

A small placement-coordinator register for final-year Information Technology capstone projects at National Engineering College, Kovilpatti. The React interface supports adding, viewing, editing, deleting, searching and filtering opportunities. The Node.js API stores records in PostgreSQL.

## What starts up

The application connects to an existing PostgreSQL server. It creates the database named `NEC` if it does not exist, then creates the `capstone` schema, opportunity table and migration table. Database names are case-sensitive here, so `NEC` is created with quotes. Existing databases and tables are retained.

With `SEED_SAMPLE_DATA=true`, the first successful startup inserts 30 fictional opportunities. A migration marker prevents repeat inserts, including after a sample is deleted. Samples are labeled in the UI. Set the variable to `false` to skip loading them. No existing records are removed by startup.

## Deploy on Ubuntu

You need Docker Engine with the Compose plugin, access to the existing PostgreSQL container, and a Docker network shared by the app and PostgreSQL. The database account must be able to connect to the maintenance database (normally `postgres`) and create the database if absent. It also needs permission to create the schema and tables in `NEC`. For an existing database, grant the necessary schema privileges or use an appropriate owner account. Back up an existing database before deploying.

1. Clone this repository and enter its directory.
2. Identify the PostgreSQL container's network and DNS name using `docker network ls` and `docker inspect <postgres-container>`. If necessary, create a network and connect the existing containers to it with `docker network create <network>` and `docker network connect <network> <container>`. Use an existing network when possible.
3. Copy `.env.example` to `.env` and edit it. Set `PGHOST` to the PostgreSQL container name or network alias, `PGPORT` to its internal port, `PGUSER` and `PGPASSWORD` to its credentials, and `SHARED_NETWORK` to the actual network name. Set a strong unique `APP_PASSWORD`. Keep `.env` private.
4. Start the application with `docker compose up -d --build`. Check `docker compose ps` and `docker compose logs app`. The app waits for a successful database initialization before listening. If startup fails, check database reachability, credentials and privileges.
5. Route an existing Nginx server to the app as described below.

### Existing Nginx

Connect the existing Nginx container to the same Docker network if it is not already connected. Add the location in `nginx/existing-server.conf.example` to a server block for a dedicated hostname. It forwards to `nec-capstone-app:3000`. Preserve the Host header as shown. Test the Nginx configuration with `nginx -t` inside the container before reloading it. Configure HTTPS on the existing Nginx server before allowing remote access. The app uses HTTP Basic authentication with `APP_USERNAME` and `APP_PASSWORD`, so TLS is essential.

### Optional bundled Nginx

If you do not want to modify an existing Nginx configuration, run `docker compose --profile proxy up -d --build`. The bundled proxy binds to `127.0.0.1:8080` by default. Change `HTTP_PORT` or `BIND_ADDRESS` in `.env` if needed. It serves HTTP and is suitable for local access or an upstream TLS terminator. Do not expose Basic authentication over public HTTP.

Stop the application with `docker compose --profile proxy down`. This does not delete the external database or network.

## Local development

Use Node.js 24 and pnpm 11.25.0. Copy `.env.example` to `.env` and set the PostgreSQL connection details to an address reachable from your host. Set `APP_PASSWORD` for authentication. Then run `pnpm install --frozen-lockfile`, `pnpm dev` for the API, and `pnpm dev:ui` in a second terminal. Open the Vite URL shown in the terminal. Vite proxies API requests to port 3000.

Run `pnpm test` for validation and HTTP route tests with a mock database. Run `pnpm build` for the production frontend build. To serve the built UI from Node, run `pnpm start` after building.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Database readiness |
| GET | `/api/opportunities` | List with optional `q`, `status` and `page` parameters |
| GET | `/api/opportunities/:id` | Read one opportunity |
| POST | `/api/opportunities` | Create an opportunity |
| PUT | `/api/opportunities/:id` | Replace fields, including the current `version` |
| DELETE | `/api/opportunities/:id?version=1` | Delete using the current version |

JSON fields include `title`, `organization`, `domain`, `description`, `skills`, `contact_email`, `status`, `team_size` and `deadline` in YYYY-MM-DD format or null. Title, organization, domain and description are required. Status is one of Open, Under review, Assigned, Completed and Closed. Updates and deletes reject stale versions with HTTP 409.

## Operational notes

The app does not provide individual user accounts or an audit trail. Use your institutional identity provider at the reverse proxy if individual access control or auditing is needed. Restrict database access to the application network and keep credentials out of Git. Back up `NEC` using your normal PostgreSQL backup process. The health endpoint is unauthenticated and returns only readiness status.
