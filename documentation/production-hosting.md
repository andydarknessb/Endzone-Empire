# Production hosting

## Decision

- Client: Netlify, serving the CRA `build/` directory from its CDN.
- Server: one paid Render Starter web-service instance in Virginia.
- Existing data services: Supabase Postgres, Auth, Realtime, and Storage remain unchanged.
- Public URLs: `https://endzoneempire.gg` (primary), `https://www.endzoneempire.gg` (redirect), and `https://api.endzoneempire.gg` (Express and Socket.IO).

This keeps the browser assets on a static host and leaves the stateful Node process,
WebSockets, scheduler, and live-game engine on one always-on managed service. Render's
free service is not suitable: it spins down after 15 idle minutes, while this server
runs scheduled work and persistent Socket.IO connections. Keep the Render service at
one instance until scheduled jobs are moved into a separate worker or proven safe to
run concurrently.

Configuration is checked in as `netlify.toml`, `render.yaml`, and `.node-version`.
Both providers use Node 24. Render auto-deploys are off for the API and the worker; `.github/workflows/deploy.yml` is the promotion path.
Netlify sets `CI = "true"` for the CRA build (`netlify.toml:6`).

## Environment variables

Set these in Netlify under Project configuration > Environment variables before the
first client build:

| Variable | Production value |
| --- | --- |
| `REACT_APP_API_ORIGIN` | `https://api.endzoneempire.gg` |
| `REACT_APP_SOCKET_ORIGIN` | `https://api.endzoneempire.gg` |
| `REACT_APP_SUPABASE_URL` | Existing Supabase project URL |
| `REACT_APP_SUPABASE_ANON_KEY` | Existing publishable/anon key |

CRA embeds every `REACT_APP_*` value in the generated JavaScript. Never put the
Supabase service-role key, database URL, JWT secret, or other server secret in Netlify.

Render's Blueprint prompts for the secret values marked `sync: false` in
`render.yaml`. Copy their values from the current secure environment; do not commit
them. Add any configured optional integrations from `.env.example` in the Render
dashboard (SMTP, VAPID, Sentry, Anthropic, and platform-admin IDs).

`CLIENT_ORIGINS` is an exact comma-separated allowlist. During initial testing, append
the assigned Netlify URL, such as `https://<site-name>.netlify.app`, then remove it if
only the custom domains should be permitted. Do not use `*`.

After saving secrets in Render's Environment tab, hard-reload the dashboard and re-read
every field before deploying. Edits there have been observed not to persist on save, and
a paste that includes the leading `KEY=` stores the key name inside the value — a
`SUPABASE_URL` of `SUPABASE_URL=https://...` fails at startup with `Invalid supabaseUrl`
rather than at save time. Verify the reloaded values, not the in-page state.

## Database connection hosts

Supabase exposes two Postgres endpoints, and only one of them works from Render:

| Endpoint | Host | Notes |
| --- | --- | --- |
| Connection pooler | `aws-0-<region>.pooler.supabase.com:6543` | pgbouncer, IPv4 |
| Direct connection | `db.<project-ref>.supabase.co:5432` | IPv6 only |

Point both `DATABASE_URL_RUNTIME` and `DATABASE_URL_MIGRATIONS` at the pooler host.
Render's build and pre-deploy environment has no outbound IPv6, so the direct host fails
there with `connect ENETUNREACH` against an IPv6 address — during `preDeployCommand`
(`npm run migrate`), before the service ever starts. The failure looks like a database
outage, not a networking mismatch, so check the host first. The pooler is also the
correct runtime target; there is no reason to use the direct host in this deployment.

## Database role privileges

The app connects as a scoped Postgres role (`endzone_app` in the current project), not
the Supabase project's superuser. `knexfile.js` picks the connection string in this
order: `DATABASE_URL_MIGRATIONS`, then `DATABASE_URL_RUNTIME`, then `DATABASE_URL`. In
Render these are distinct secrets (see `render.yaml`); locally, only `DATABASE_URL` is
usually set, so the same role runs both migrations and runtime queries.

By default that role can `CREATE`/`ALTER TABLE` inside `public` but cannot
`CREATE SCHEMA` — Postgres schema creation requires `CREATE` on the *database*, which
isn't implied by table-level grants. A migration that creates a new schema (for example
`20260722000001_game_recaps.js`'s `private` schema) fails with
`permission denied for database postgres` until that's granted once:

```sql
GRANT CREATE ON DATABASE postgres TO endzone_app;
```

This is a one-time grant on the role, not part of any migration (a role that lacks
`CREATE` can't grant itself `CREATE` either, so it can't be self-healing via a migration
file). Before the first deploy against a new database — a fresh Supabase project, a
disaster-recovery restore, a staging clone — confirm whichever role
`DATABASE_URL_MIGRATIONS` resolves to in that environment already has this grant, or
`npm run migrate` (and Render's `preDeployCommand`, which runs the same command) will
fail on the next schema-creating migration.

## First manual deployment

1. Push the reviewed production commit to the intended production branch.
2. In Render, create a Blueprint from this repository and its root `render.yaml`.
   Supply every prompted secret. Confirm Starter, Virginia, one instance, and auto
   deploy off. The pre-deploy step runs `npm run migrate`; the service then starts with
   `npm start` and is considered healthy only when `/api/health` can query Supabase.
3. Record the assigned hostname: `<render-service>.onrender.com`. Confirm
   `https://<render-service>.onrender.com/api/health` returns HTTP 200 and `"ok":true`.
4. In Netlify, import the same repository. The checked-in settings use `npm run build`
   and publish `build/`. Set the four client variables above. Leave automatic deploys on:
   the `ignore` key in `netlify.toml` cancels push builds of `main`. Create the production
   build hook (Build & deploy > Build hooks) and POST it once to publish the first client
   build, before the smoke test in step 5: it is the only build that publishes. Each manual
   release POSTs it (see Repeat manual deploy and rollback).
5. Record the assigned hostname: `<site-name>.netlify.app`. Add it temporarily to
   Render's `CLIENT_ORIGINS`, redeploy Render, and smoke-test login plus a live page at
   the Netlify URL.
6. In Netlify Domain management, add `endzoneempire.gg`, make it the primary domain,
   and retain `www.endzoneempire.gg` as the redirect alias.
7. In Render Settings > Custom Domains, confirm `api.endzoneempire.gg` was added by
   the Blueprint. Render will show the exact DNS target and wait for verification.
8. Add the Dynadot records below. After public DNS resolves, use each provider's
   Verify DNS action and wait for both managed certificates to report active.
9. Run the verification checklist. Remove the temporary `*.netlify.app` origin if it
   is not intended to remain usable, redeploy Render, and recheck the custom domain.

Do not seed production during deployment. The migration step is additive schema work;
review every new migration before triggering a production deploy.

## Dynadot DNS

Use Dynadot DNS. In My Domains > Manage Domains > Action > DNS Settings, select
Dynadot DNS. Dynadot's **Domain Record** is the apex; leave its host/name blank rather
than entering `@`.

| Dynadot section | Host | Type | Target/value | TTL |
| --- | --- | --- | --- | --- |
| Domain Record | blank | `A` | `75.2.60.5` | 300 during cutover |
| Subdomain Records | `www` | `CNAME` | `<site-name>.netlify.app` | 300 during cutover |
| Subdomain Records | `api` | `CNAME` | `<render-service>.onrender.com` | 300 during cutover |

Use the exact Netlify and Render hostnames shown in their dashboards. Do not include
`https://` or a path in DNS values. Do not configure an apex ANAME and A record at the
same time. If CAA records are later added, permit both `letsencrypt.org` and `pki.goog`
because the two hosts use managed certificate authorities from that set.

**Do not use an apex `ANAME` on Dynadot.** An `ANAME` to
`apex-loadbalancer.netlify.com` makes Dynadot's nameservers answer *every* query type
for the apex with A records. Strict validating resolvers reject that: Google returned
SERVFAIL for CAA, TXT, MX, SRV, HTTPS and TLSA. A SERVFAIL on CAA hard-blocks Let's
Encrypt, which must check CAA before issuing, so managed certificates never provision.
The plain apex A record above is Netlify's supported fallback and resolves this; CAA
now returns a clean NODATA from all four Dynadot backends and from public resolvers.

### Known defect: `api` resolves inconsistently

Dynadot's nameservers answer `api.endzoneempire.gg` A-queries nondeterministically:
most responses are a bare `A 185.53.179.146` (Dynadot's parking IP) instead of the
configured `CNAME`. Polling all four authoritative backends returned the parking IP in
7 of 8 responses. This is **not** a stray record — the DNS panel has exactly one `api`
row, the correct CNAME — so it appears to come from a Dynadot forwarding/parking
feature that lives outside the records table.

Impact is real, not theoretical: resolvers that take the parking answer send clients to
Dynadot parking rather than Render, and `https://api.endzoneempire.gg` then fails its
TLS handshake outright. The certificate itself is valid — connecting to Render's IP
with SNI `api.endzoneempire.gg` returns `CN=api.endzoneempire.gg` with no policy
errors. Google and Cloudflare currently resolve `api` correctly, so the failure is
intermittent and resolver-dependent, which makes it easy to mistake for a client bug.

`www` and the apex do **not** show this behaviour (`www` was clean across 12 polls), so
it is specific to `api`. Resolve it with Dynadot support or by moving DNS to a provider
that does not overlay parking on delegated records.

## HTTPS/TLS verification

Run after both dashboards report that DNS verification and certificate provisioning
are complete:

```powershell
# Always resolve against a public resolver, not the local one - see the caveat below.
Resolve-DnsName endzoneempire.gg -Server 8.8.8.8
Resolve-DnsName www.endzoneempire.gg -Server 8.8.8.8
Resolve-DnsName api.endzoneempire.gg -Server 8.8.8.8

curl.exe -I http://endzoneempire.gg
curl.exe -I https://endzoneempire.gg
curl.exe -I https://www.endzoneempire.gg
curl.exe https://api.endzoneempire.gg/api/health
curl.exe "https://api.endzoneempire.gg/socket.io/?EIO=4&transport=polling"
```

**Caveat: a TLS failure here may be a resolution failure.** Because of the `api`
defect above, a workstation whose resolver returns the parking IP cannot reach the API
at all, and the tooling reports this as a certificate problem — `curl.exe` says
`SEC_E_WRONG_PRINCIPAL` via schannel, `Invoke-WebRequest` says "could not establish
trust relationship". Neither message mentions DNS. Before concluding the certificate is
broken, check which IP the name actually resolved to locally:

```powershell
[System.Net.Dns]::GetHostAddresses('api.endzoneempire.gg')
```

If that returns `185.53.179.146`, the local resolver took the parking answer and the
result says nothing about the certificate. Pin the connection to a real origin IP to
test TLS independently of resolution:

```powershell
curl.exe --resolve api.endzoneempire.gg:443:216.24.57.8 https://api.endzoneempire.gg/api/health
```

Note that PowerShell 5.1 defaults to TLS 1.0 and fails against modern endpoints with a
misleading trust error; set `[Net.ServicePointManager]::SecurityProtocol =
[Net.SecurityProtocolType]::Tls12` before using `Invoke-WebRequest` for these checks.

Pass criteria:

- HTTP redirects to HTTPS on all three names.
- The apex returns the client with no certificate error; `www` redirects to the apex.
- The API health response is HTTP 200 with `"ok":true` and `"db":{"ok":true}`.
- The Socket.IO polling probe returns a handshake beginning with `0{`.
- The browser can log in at the apex, make authenticated API requests without CORS
  errors, and establish a secure `wss://api.endzoneempire.gg` Socket.IO connection.
- Netlify and Render each show an active, automatically managed certificate covering
  their assigned custom domains.

Record the check time and certificate expiry/issuer in the release notes. TLS is not
confirmed until these checks pass against public DNS; configuration alone is not proof.

## Repeat manual deploy and rollback

For a release, merge/push the reviewed commit, manually deploy Render first, confirm
`/api/health`, then build the client by POSTing the production build hook (the
`NETLIFY_PRODUCTION_BUILD_HOOK` URL, see Deploy automation) and run the smoke checks above
once that deploy is live. The merge alone does not publish the client: Netlify starts a
build of `main` on every push, and the `ignore` command in `netlify.toml` cancels it.

If the client fails, publish the prior successful production deploy from Netlify's
Deploys page. If the server fails, use Render's Rollback action for the prior deploy.
Do not run `npm run migrate:rollback` automatically: production database rollback is a
separate, destructive decision and should only be used after reviewing that migration's
down path and current data.

## Deploy automation

`.github/workflows/deploy.yml` runs the release described above. It is
`workflow_dispatch` only — Actions > Promote deployment > Run workflow, with
`promote_production` checked — so the workflow does not deploy on a push to `main`.
Netlify starts a build of `main` on every push, and the `ignore` command in `netlify.toml`
cancels it, so the client goes live only through the hook build. A step before any
hook (`scripts/ci/check-ci-passed.js`, #2552) fails unless the `CI` workflow concluded
`success` for the dispatched commit (its push-event run); a failed, still-running or
missing CI run stops the deploy before any hook fires, with no human approval needed.
The Render and Netlify hooks build the tip of `main`, not the dispatched SHA, so the same
script also refuses unless `main` points at the dispatched commit (#2596), and each of the
three hook steps repeats that check right before its POST. A push to `main` in the
seconds between a check and its POST can still slip through. Promote has to be
dispatched from `main`. A dispatch from `integration` is refused unless `integration`
and `main` are the same commit, and a `worker_only` recovery is refused once `main` has
moved past the dispatched commit.

If `main` moves after the Render API hook fires, a later tip check refuses and leaves a
split release. When `main` moves before the Netlify check, the run stops there: the API
is rebuilt from the new `main`, while the client and the worker stay on the previous
release, since the worker step never runs. When `main` moves later, while the worker
step waits on the web deploy, only the worker stays on the previous release; the API and
client are on the dispatched commit. In both states, dispatch Promote again from the new
`main` once its CI run is green, with `deploy_worker` checked if the worker was part of
the run; `worker_only` is refused because `main` moved.

The workflow then triggers Render and waits for the web deploy at this commit to be live
with `/api/health/readyz` reporting its SHA, then triggers the Netlify build. Render's
auto-deploy is off (`render.yaml`, the API and the worker), so this workflow is the only
automated path for Render and the API. Netlify's auto-deploy is not off, so a push to `main`
starts a build of the same commit. The `ignore = "exit 0"` key in `netlify.toml`'s production
context cancels that build, and `ignore` never cancels a build hook's build, so the hook build
this step starts is the only client build that publishes.

After the client build hook, the `Wait for production client deploy` step runs
`scripts/ci/wait-for-netlify-deploy.js`, because the hook's 200 means Netlify accepted the
build, not that it went live. `worker_only` runs skip this step. The script polls Netlify's
public deploy list every 15 seconds without a token and counts only production deploys of
the promoted commit created at or after the hook POST less 60 seconds of clock skew; the
newest of those decides. It passes when that deploy is `ready` with a `published_at`; a
ready deploy without one keeps the step waiting. It fails on an `error` deploy within one
poll, or when the 10-minute ceiling passes first. A failed step skips
`Verify production readiness` and the two worker steps after it, so a red run stops
before the readiness check and the worker deploy. `worker_only` skips the web hook, readiness
wait, client build hook and Netlify wait and always deploys the worker, so it does not retry a
red client build. Recover a red client build by dispatching Promote again from `main` with
`promote_production` checked (`deploy_worker` if the worker is part of it),
subject to the `main` checks above.

Before the first run, configure in GitHub:

| Kind | Name | Value | State |
| --- | --- | --- | --- |
| Environment | `production` | See note on reviewers below | Created |
| Variable | `PRODUCTION_API_URL` | `https://api.endzoneempire.gg` | Set |
| Variable | `PRODUCTION_WEB_URL` | `https://endzoneempire.gg` | Set |
| Secret | `RENDER_PRODUCTION_DEPLOY_HOOK` | Render > `endzone-empire-api` > Settings > Deploy Hook | **Outstanding** |
| Secret | `NETLIFY_PRODUCTION_BUILD_HOOK` | Netlify > Build & deploy > Build hooks | **Outstanding** |
| Secret | `RENDER_API_KEY` | Render account API key | Required on every promote (the client build waits on the web deploy) |
| Variable | `RENDER_WEB_SERVICE_ID` | Render service id of the web API (`srv-...`) | Required on every promote (the client build waits on the web deploy) |
| Secret | `RENDER_WORKER_DEPLOY_HOOK` | Render > `endzone-empire-worker` > Settings > Deploy Hook | Required when `deploy_worker` or `worker_only` is checked |
| Variable | `RENDER_WORKER_SERVICE_ID` | Render service id of the worker (`srv-...`) | Required when `deploy_worker` or `worker_only` is checked |

Scope the hook secrets, `RENDER_PRODUCTION_DEPLOY_HOOK`, `NETLIFY_PRODUCTION_BUILD_HOOK` and
`RENDER_WORKER_DEPLOY_HOOK`, to the `production` environment, not the repository. Each hook URL is
itself the credential — anyone holding it can trigger a deploy — so copy them straight
from the provider dashboards into GitHub.

Required reviewers could not be enabled: GitHub rejects environment protection rules on
a private repository under this billing plan (HTTP 422). The `production` environment
therefore has no approval gate. The `workflow_dispatch`-only trigger, the
`promote_production` checkbox and the passing-CI check on the promoted commit are
currently the only things standing between a click and a production deploy. Enable
required reviewers if the repo moves to a plan that supports them, or make it public.

The apex certificate issued on 2026-07-24, so the final step's `$WEB_URL/` curl now
passes. One risk remains: the readiness steps curl `$API_URL`, which is subject to the
`api` resolution defect above. A runner that draws the parking answer will fail the wait
and the job even though the service is healthy, so treat a readiness timeout as a
suspected DNS result until the resolved IP is checked.

The workflow is production-only because no staging environment exists. Its API readiness
wait can pass against the still-running old instance, so it proves the API is up, not
that the new commit is live. The client build and the worker wait for the web deploy at
the commit instead, so confirm the deployed commit in Render before signing off a release. When staging is stood up, restore a `staging` job with its own hooks and
variables and gate production behind `needs: staging`.

## Provider references

- [Netlify CRA build settings](https://docs.netlify.com/build/frameworks/framework-setup-guides/react/)
- [Netlify external DNS](https://docs.netlify.com/manage/domains/configure-domains/configure-external-dns/)
- [Netlify managed HTTPS](https://docs.netlify.com/manage/domains/secure-domains-with-https/https-ssl/)
- [Render web services](https://render.com/docs/web-services)
- [Render custom domains and TLS](https://render.com/docs/custom-domains)
- [Render WebSocket support](https://render.com/docs/websocket)
- [Render Blueprint specification](https://render.com/docs/blueprint-spec)
- [Dynadot DNS setup](https://www.dynadot.com/help/question/set-up-DNS)
