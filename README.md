# NEC Capstone Opportunities

A placement-coordinator register for final-year Information Technology capstone projects at National Engineering College, Kovilpatti. The React interface supports adding, viewing, editing, deleting, searching and filtering opportunities. The Node.js API stores records in PostgreSQL.

## Standalone deployment

The Compose project runs PostgreSQL 19, the Node.js application and Nginx. It creates its own networks and stores PostgreSQL data in the host directory `/datadrive/db`. No existing PostgreSQL or Nginx installation is required.

On Ubuntu, install Docker Engine and the Compose plugin, then clone the repository and enter its directory.

1. Run `cp .env.example .env` and `chmod 600 .env`.
2. Edit `.env` and set strong, unique values for `POSTGRES_PASSWORD` and `APP_PASSWORD`. The default login is `coordinator`. Keep the file private.
3. Ensure the data drive is mounted, then run `sudo mkdir -p /datadrive/db`. The PostgreSQL container must be able to write to this directory. Compose will stop if the host path does not exist.
4. Run `docker compose up -d --build`.
5. Check `docker compose ps` and `docker compose logs app`. The database starts first, the app initializes its schema and samples, and Nginx starts after the app is healthy.
6. Open `http://127.0.0.1:8080` on the server. For access from your computer without public HTTP, use an SSH tunnel such as `ssh -L 8080:127.0.0.1:8080 user@server`, then open that address on your computer.

Nginx publishes the HTTP host port. Change `HTTP_PORT` or `BIND_ADDRESS` in `.env` if needed. HTTP defaults to loopback because the application uses HTTP Basic authentication. Use HTTPS for remote access. PostgreSQL also publishes a loopback-only port for SSH tunneling.

## Connect to PostgreSQL from another computer

The default mapping is `127.0.0.1:5432` on the Ubuntu host. From your computer, open an SSH tunnel and keep it running

```bash
ssh -N -L 15432:127.0.0.1:5432 user@ubuntu-server
```

In DBeaver, pgAdmin or psql, use host `127.0.0.1`, port `15432`, database `NEC`, and your PostgreSQL username and password. The SSH connection encrypts traffic to the server. If `PG_HOST_PORT` differs from 5432, use that value on the right side of the tunnel command.

For direct access over a trusted private network or VPN, set `PG_BIND_ADDRESS` in `.env` to the Ubuntu server's private interface address and recreate the database container with `docker compose up -d`. Connect to that address and `PG_HOST_PORT`. Restrict source addresses at your network firewall and use a VPN or configure PostgreSQL TLS before transmitting credentials over an untrusted network. Docker-published ports can bypass UFW rules. Avoid binding the database to `0.0.0.0` on a public server.

For routine viewing, use a dedicated read-only PostgreSQL role where possible. The application database credentials are configured in the private `.env` file.

### HTTPS with bundled Nginx

Place your certificate chain in `certs/fullchain.pem` and its private key in `certs/privkey.pem`. These files are excluded from Git and the Docker build context. Ensure the certificate matches your server hostname and the Nginx container can read the files.

Run `docker compose -f compose.yaml -f compose.tls.yaml up -d --build`. This enables HTTPS on port 443 and redirects the loopback HTTP endpoint to HTTPS. The TLS configuration assumes the standard HTTPS port. If you change `HTTPS_PORT`, update the redirect in `nginx/tls.conf` to include the new port. Ensure DNS and firewall rules allow access to the server. Do not expose the HTTP endpoint publicly.

### Database and sample data

The PostgreSQL image initializes the quoted database `NEC` and the configured user on first start. The app creates the `capstone` schema, opportunity table and migration table. The host directory `/datadrive/db` is bind-mounted at `/var/lib/postgresql`, the PostgreSQL 18+ data directory parent.

With `SEED_SAMPLE_DATA=true`, the first successful initialization inserts 30 fictional opportunities. A migration marker prevents duplicate inserts on subsequent starts, including after a sample is deleted. Set it to `false` before the first start to skip samples. Existing records are retained.

Use `docker compose down` to stop the stack while retaining data. Back up the database regularly. For example, from the project directory run `docker compose exec -T db pg_dump -U nec_app -d NEC > nec-backup.sql`, adjusting the user if you changed it. Changing the PostgreSQL password in `.env` after initialization also requires changing the database role password.

If you previously ran the named-volume configuration, back up that database before switching. The new bind mount does not automatically copy data from the old volume. Restore your backup into the new database before starting the app, and retain the old volume until you have verified the restore.

## Local development

Use Node.js 24 and pnpm 11.25.0. For running Node directly, provide a reachable PostgreSQL instance and set `PGHOST`, `PGPORT`, `PGUSER`, `PGPASSWORD` and `PGDATABASE` in your private `.env`. The account needs permission to create the database if it is absent and create the schema in it. Set `APP_PASSWORD` for authentication.

Run `pnpm install --frozen-lockfile`, then `pnpm dev` for the API and `pnpm dev:ui` in a second terminal. Open the Vite URL shown in the terminal. Vite proxies API requests to port 3000.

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

The app uses a shared Basic authentication login and does not provide individual accounts or an audit trail. Use an institutional identity provider if individual access control is needed. Keep credentials and TLS keys out of Git. The health endpoint is unauthenticated and returns only readiness status.
