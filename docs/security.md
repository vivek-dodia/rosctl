# Security

What protects what, how it is implemented, and where the current implementation stops. The last two sections list known gaps and a hardening checklist; treat them as the starting point for any production deployment.

## Credential encryption

Device API/SSH passwords, SNMP communities, the GitHub token and the NetBox token are encrypted at rest with Fernet (`cryptography`). The key is `sha256(SECRET_KEY)`, derived once and cached.

Consequence: **rotating `SECRET_KEY` makes every stored secret undecryptable.** Re-enter device credentials and integration tokens after a rotation. `SECRET_KEY` also signs JWTs, so a rotation logs everyone out.

## Authentication

- `POST /auth/login` verifies a bcrypt hash and returns an HS256 JWT with `sub` (user id), `username`, `iat` and `exp`. Lifetime is `ACCESS_TOKEN_EXPIRE_MINUTES` (default 60). There are no refresh tokens or server-side sessions.
- The REST dependency loads the user, requires `is_active`, and rejects tokens issued before `password_changed_at`, so a password change invalidates existing tokens.
- WebSocket endpoints decode the JWT themselves (subprotocol or `?token=`). They do **not** check `password_changed_at`.
- The frontend keeps the token in `localStorage` and, on load, trusts a cached user object until the first 401.
- `AUTH_DISABLED=true` turns every auth dependency off. Use it only for a single-user deployment on a trusted network.
- Login is rate-limited to 5 attempts per minute per IP. Login success and failure are logged under the `auth` category.

## Authorization

Three roles (`superuser`, `admin`, `viewer`) plus optional permission sets with fine-grained action strings. `User.can_write(action)`:

1. superusers always pass;
2. a user with a permission set passes only if the action is in it;
3. otherwise admins pass and viewers fail.

### What is enforced server-side

| Check | Where |
|-------|-------|
| Role `admin`+ | device create, system reboot/shutdown, DNS flush, package operations, pseudo-CLI, enrollment keys and adoption, credential sets, site writes, settings writes, staging settings and change edits |
| Role `superuser` | user and permission-set management, staging approve/reject/execute, clearing logs |
| `device:edit`, `device:delete` | device update and delete |
| `backup:create`, `backup:delete`, `backup:github` | backups |
| `terminal` | direct-mode and RoMON terminal WebSockets |
| Non-viewer | agent terminal WebSocket |
| Any authenticated user | `/command`, `/resource`, RoMON discover, staging a change, reading everything |

The per-section `*:write` actions (`vlans:write`, `bridge-ports:write`, …), `backup:download` and `system-reboot` exist in the catalog but are **not** checked by the backend. The frontend uses `canWrite()` to show or hide controls, so a permission set restricts the UI, not the API. Similarly, a device's `staging_enabled` flag is honoured by the frontend; `POST /devices/{id}/resource` writes immediately for any authenticated user.

## Configuration write guards

For `/resource`:

- Only the 28 whitelisted resource paths can be modified (list in [API Reference](api.md#resource-configuration-crud)).
- Before writing, the backend reads `/system/routerboard` and compares the serial with the database (falling back to `/system/identity` for CHR/x86). A mismatch aborts the operation.
- Every action is logged to `system_logs` with device, action, resource and sanitized data.

Staging execute applies the same whitelist but does not perform the serial check.

## Error sanitization

RouterOS API errors can echo the login sentence. `sanitize_error_message` replaces `=password=<value>` with `***` and collapses "invalid user name or password" errors to a fixed message before they reach API responses.

## Transport and headers

- Security headers on every response (`X-Frame-Options: DENY`, `nosniff`, Referrer-Policy) and `Cache-Control: no-store` on `/api/*`.
- Request bodies over 10 MB are rejected.
- CORS is restricted to `CORS_ORIGINS`.
- TLS is not terminated by any rosctl component. Put the frontend and backend behind a reverse proxy that handles HTTPS and WSS.
- All asyncssh connections use `known_hosts=None` (no host-key verification). RouterOS API TLS is off by default (`api_ssl=false`).

## Rate limiting

See [API Reference](api.md#rate-limits). REST limits are per IP via slowapi; WebSockets are limited to 30 new connections per IP per minute and 10 concurrent. The IP is read from `X-Forwarded-For` when present, so only deploy behind a proxy that sets it, or a client can choose its own bucket.

## Known gaps

Verified against the current code.

1. **Unauthenticated agent helper endpoints.** `GET /api/v1/agent/ws/status` lists connected agents and `POST /api/v1/agent/ws/send/{serial}` sends an arbitrary `exec` or `fetch` to any connected container agent, with no authentication. Block these at the reverse proxy until they are protected.
2. **Unauthenticated device-side endpoints.** `POST /agent/heartbeat/{serial}` and `POST /agent/response/{serial}` accept a `token` but do not verify it. `GET /agent/poll/{serial}` verifies the token only if the device has one. `POST /enrollment/validate` and all `/mac-vendor/*` endpoints (including `POST /update`, which downloads from IEEE) are open.
3. **Staging is advisory at the API level.** See [Authorization](#what-is-enforced-server-side).
4. **Permission-set `*:write` actions are UI-only.** A viewer with a permission set can still call `/resource` directly.
5. **Secrets in query strings.** Enrollment keys and device tokens travel in WebSocket query parameters and the MQTT agent's poll URL, so they appear in proxy and access logs.
6. **Anonymous MQTT.** `mqtt/nanomq.conf` sets `allow_anonymous = true` with no ACLs or TLS. Anyone who can reach port 1883 can publish heartbeats or registrations for any serial.
7. **MQTT agent script executes arbitrary commands.** `cli` and `script` command types run through `:execute`. Combined with (1) and (6), protect the controller's network perimeter.
8. **Development defaults in `docker-compose.yml`.** `SECRET_KEY=dev-secret-key-change-in-production`, `ADMIN_PASSWORD=admin`, Postgres `rosctl/rosctl` exposed on host port 5432, `LOG_LEVEL=DEBUG`.
9. **Minimum password length is 4.**
10. **Agent API user is created with `group=full`** by the generated setup scripts and the agent README.

## Hardening checklist

- Put everything behind a TLS-terminating reverse proxy; expose only the frontend (and `/api` through it). Do not publish 8000, 5432, 1883 or 8083 to the internet.
- Override `SECRET_KEY`, `ADMIN_PASSWORD` and `CORS_ORIGINS` in `docker-compose.override.yml` ([Deployment](deployment.md#production-overrides)). Generate `SECRET_KEY` with at least 32 random bytes and never rotate it without a plan to re-enter secrets.
- Set `LOG_LEVEL=INFO` and rotate or disable `backend/rosctl.log`.
- Deny `/api/v1/agent/ws/status` and `/api/v1/agent/ws/send/` at the proxy.
- Enable broker authentication in `mqtt/nanomq.conf` and update the generated MQTT agent script accordingly.
- Create a dedicated RouterOS user for rosctl with the narrowest group that still permits the API calls you use, and firewall the API and SSH ports to the controller IP (snippet in [Connection Modes](connection-modes.md#direct-mode)).
- Review `/api/v1/settings/logs` (category `auth`, `device`, `staging`) periodically; it is the audit trail.
