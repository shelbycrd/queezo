# Deploy Queezo on a single host

Use a Linux host running Docker Engine and Compose 2.24.4 or newer. The production overlay uses
`!override` to replace the development port binding. Only Nginx publishes 80 and 443. It terminates
TLS, redirects HTTP for the configured host, supplies HSTS over HTTPS, and refreshes the client IP
and protocol headers it forwards to the APIs. The documented topology is direct ingress on a Linux
Docker host. If you put a CDN or load balancer in front, explicitly configure and test trusted IP
forwarding before opening access, since the rate limiter otherwise sees that proxy’s IP.

## Prepare the host

1. Choose the DNS name and point it at the staging host. Use a trusted issuer to obtain a certificate.
   Keep `fullchain.pem` and `privkey.pem` in a restricted host directory. Configure automated renewal,
   using DNS validation or another method compatible with the gateway. After updating the files, run
   `nginx -t` inside the gateway container and reload it. Test renewal before public access.
2. Copy `.env.production.example` to `.env.production`, restrict its permissions and set the DNS name
   and the TLS and association directories. Both directories must exist. Start with an empty association
   directory if distribution signing is pending. Use the same HTTPS origin as `EXPO_PUBLIC_API_URL`
   when building the app. Keep app signing keys, Firebase credentials, TLS keys and backup secrets outside
   the repository and build context.
3. Allow TCP 80/443 through the public firewall and restrict operator access. The default release
   disables public signup and leaves push off. Run a single backend worker on the host. Use a private
   Ollama endpoint if available. Readiness and Classic Study work without Ollama.
4. Set up off-host encrypted backups and rehearse restoring to a new volume before accepting real data.
   Follow [database reliability](DATABASE_RELIABILITY.md).

From the intended release checkout on the deployment host:

```bash
compose=(docker compose --env-file .env.production -p queezo -f compose.yaml -f compose.production.yaml -f compose.backup.yaml)
"${compose[@]}" config --quiet
"${compose[@]}" up -d --build --wait
"${compose[@]}" ps
"${compose[@]}" exec backend python -m app.cli create-user
"${compose[@]}" run --rm --no-deps backup backup
```

Use a separate Compose project, volumes, credentials and domain for staging. Check for overlapping
network subnets if running another project on the same host. Retain the last known working checkout
and image IDs as well as the tested recovery snapshot.

## Verify each release

- Run `scripts/smoke-production.sh YOUR_DOMAIN` from outside the host. It checks redirect, HSTS,
  website HTML, both readiness endpoints, protected account access and hidden API docs. The certificate
  must validate. Probe infrastructure can use `/api/live` for backend process liveness,
  `/api/gwa/health` for GWA liveness and both `/ready` endpoints for schema compatibility and
  database access.
- With designated test accounts, open the website and Android app against the same origin. Log in,
  create a private deck, confirm visibility from the same account on both clients, calculate GWA and
  complete a short Classic session. Send a Study Room invite and reconnect while the other client
  remains connected. Check that auth cookies are Secure and unauthorized accounts cannot see the data.
- Check that backend, Vite and Ollama ports are unreachable externally. Confirm distinct test clients
  are rate-limited independently and that access logs omit path, query and identifiers.
- Verify backup freshness and off-host restore, certificate expiry, HTTP 5xx rate, readiness, host RAM,
  disk space and restart counts. Test graceful AI failure separately and record throughput on the host.
  Configure alerts before inviting real users.
- For Android App Links or remote push, follow [native setup](../mobile/NATIVE_SETUP.md) and test
  on signed device builds before enabling those features. Keep push disabled during ordinary smoke checks.

## Roll back a release

Record the image IDs, repository commit and last validated backup before upgrading. If verification
fails, stop public traffic. For a compatible schema, restart the previous release images and repeat the
external smoke tests. Compose should use the same project name and volume only for a compatible release.

For a schema mismatch or database incident, follow the restore runbook. Stop every process using the
affected volume, retain the original volume and sidecars, and verify a recovered copy on separate
volumes with the previous release. Restoring a snapshot loses writes made after that snapshot and
requires fresh sign-in. Confirm the cutover with the operator before promoting it.

Never use `docker compose down -v` on a deployment project. After certificate renewal, use
`"${compose[@]}" exec frontend nginx -t` and `"${compose[@]}" exec frontend nginx -s reload`.
