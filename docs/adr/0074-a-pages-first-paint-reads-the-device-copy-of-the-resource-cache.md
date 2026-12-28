# A page's first paint reads the device copy of the resource cache

Status: accepted (2026-12-28)

Amends ADR 0004 and ADR 0059: the resource cache may keep a copy of a read on
the device, and the admission rule gains a second way in. Spec: #3633.

On 2026-12-28 a signed-in refresh of an app page on production (desktop
Chrome, every script from cache) took 640 to 2,240 ms to finish loading its
data. Every page waited on the same five requests, one after another: the
session refresh, `/api/user`, `/api/league/:id`, the page's chunk, then the
page's own reads, at 115 to 275 ms each. Run side by side they still cannot
finish under about 480 ms, because the page's reads need the token the
refresh returns. The owner's target is 500 ms for every page, refresh
included, so a repeat visit has to paint before the network answers.

We decide that a read may opt in to a device copy. `useResource(key, url,
{ persist: true })` saves each response it stores to `localStorage`, and the
next page load paints that copy in its first commit while the request goes
out as before. The rules:

- **A device copy is never fresh.** It fills the first paint and nothing
  else: every mount that starts from one sends its request, whatever the
  TTL, and `loading` stays true until the answer lands. A reader already has
  to cope with data that is on screen while `loading` is true (a TTL expiry
  and an invalidation both do it), so a device copy adds age, not a new state.
- **The copies belong to the session.** `invalidate` removes the device
  copies of the keys it forgets, so `dropSessionCaches` (login, logout,
  registration, expiry) removes all of them, the same guarantee the service
  worker's `api-cache-v1` store had before ADR 0059. A response in flight when
  its key is invalidated is not saved, by the generation guard that already
  keeps it out of the store.
- **The server's refusal removes a copy.** A request answered 4xx deletes its
  key's device copy (the reader lost access, or the thing is gone). A network
  failure or a 5xx keeps it.
- **A copy lives seven days.** An older one, or one that does not parse, is
  removed when it is read. Storage that throws (quota, a privacy mode) costs
  the copy, never the read.
- **A copy belongs to the build that saved it.** Its key carries the build's
  hash, and a build drops every other build's copies when it loads. A later
  build may read a response differently, and a copy it cannot render would
  fail the first paint before the request that replaces it is ever sent.
- **The viewer is a copy too.** The `/api/user` row, without its email, is kept
  under `['viewer']` and, on a load that carries the session hint, is the
  store's first `user`.
  `ProtectedRoute` therefore renders the page before the session is restored.
  This is the session hint's rule applied to more data: it is a paint, never
  an auth decision, and the server still answers every request on the token.
- **A request sent before the session is restored waits for it.** With a
  session hint and no access token, `apiClient` holds a request until the one
  shared refresh settles, and a socket handshake does the same, so a page that
  mounts early sends each read once with its token instead of taking a 401 and
  sending it again.

Admission, replacing the rule in ADR 0004 as amended by ADR 0059: a GET is read
through the resource cache when it is on ADR 0059's list and more than one
mount reads it per typical navigation (unchanged), or when a page needs it for
its first paint and reads it with `persist: true`. A read admitted the second
way must be read-only and viewer-safe in the sense of ADR 0059's list. It needs
no invalidation sites of its own when it sets no TTL, because it is then never
served without a request.

## Considered options

- **Collapse the request chain only.** Rejected as the whole answer: the floor
  is about 480 ms on the owner's desktop and higher everywhere else. The chain
  still gets shorter here (reads no longer wait for `/api/user`).
- **A cache in the service worker.** Rejected by ADR 0059: any `fetch`
  listener puts the worker's start on the path of every load.
- **IndexedDB.** Rejected for now: its reads are asynchronous, so the first
  commit could not hold the data. `localStorage` is read during render. The
  5 MB origin quota is the limit; a read too large for it (a paged list with
  many keys) is the signal to move the store.
- **TanStack Query with a persister.** ADR 0004's reasons stand, and its
  persister restores asynchronously.

## Consequences

- League data stays on the device between visits, readable by anyone with the
  browser profile, until logout, a refused session or seven days. The owner
  accepted this on 2026-12-28. No token or credential is stored.
- A repeat visit shows the last visit's figures until the request lands. A
  control that writes must stay disabled while its read is `loading`; each
  page that opts in checks its own controls. The first page to opt in, Power
  Rankings, has none.
- A dead session paints the last visit for the length of one refused refresh,
  then the login screen, and the copies are gone.
- A first visit to a page has no copy and is not faster for this decision
  beyond the shorter chain. The first load after a release is a first visit
  for every page.
- A page opts in read by read. Pending Lineup moves
  (`['team-lineup-pending', leagueId]`, ADR 0004's amendment) are not a
  response and are never copied.
