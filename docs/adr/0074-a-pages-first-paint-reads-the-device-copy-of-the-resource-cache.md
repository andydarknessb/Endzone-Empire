# A page's first paint reads the device copy of the resource cache

Status: accepted (2026-12-28)

Amends ADR 0004 and ADR 0059: a read may keep a copy of its response on the
device, and the admission rule gains a second way in. Spec: #3633.

On 2026-12-28 a signed-in refresh of an app page on production (desktop
Chrome, every script from cache) took 640 to 2,240 ms to finish loading its
data. Every page waited on the same five requests, one after another: the
session refresh, `/api/user`, `/api/league/:id`, the page's chunk, then the
page's own reads, at 115 to 275 ms each. Run side by side they still cannot
finish under about 480 ms, because the page's reads need the token the
refresh returns. The owner's target is 500 ms for every page, refresh
included, so a repeat visit has to paint before the network answers.

We decide that a read may opt in to a device copy. `useResource(key, url,
{ persist: true })` saves each response it stores to `localStorage`
(`src/lib/deviceCopy.js`), and the next page load's mount shows that copy in
its first commit while the request goes out as before. The rules:

- **Only a mount that asks sees a copy.** A device copy never enters the
  shared store. A mount that does not pass `persist` behaves exactly as it did
  before this decision, whatever the device holds for its key. A page opts in
  read by read, and a route guard in front of it opts in with it
  (`<FantasyOnly persist>`).
- **A copy is on screen only while its request is out.** It is never fresh:
  the request is sent whatever the TTL, and `loading` stays true. The answer
  replaces it. A failure removes it from the screen, which leaves the page
  where a failed first load leaves it.
- **The copies belong to the viewer on the device.** The `/api/user` row,
  without its email, is the viewer copy. A data copy is read or written only
  while the viewer copy names this tab's viewer, and a tab never replaces a
  viewer copy that names someone else. A tab left signed in as another
  account can therefore neither paint from the device nor leave data on it.
  The viewer copy is bound to the session that claimed it: the session hint
  now holds a mark for its session, kept across token refreshes, and a viewer
  copy whose mark is not the hint's is unusable.
- **Every session change releases the device.** `dropSessionCaches` (login,
  logout, registration, expiry) removes every copy of every build, the viewer
  copy included. A response in flight when its key is invalidated is not
  saved, by the generation guard that already keeps it out of the store, and
  `fetchUser` drops an answer that arrives for a session that has ended.
- **The server's refusal removes a copy.** A request answered 4xx deletes its
  key's device copy (the reader lost access, or the thing is gone). A network
  failure, a 5xx or a rate limit (429) keeps it for the next load.
- **A render error releases the device.** The app's error boundary removes
  every copy when it catches, so a copy the page cannot render costs one
  failed load and not every load after it.
- **Whatever outdates a read outdates its copy.** Invalidating a key removes
  its copy. A write-through or a patch updates the copy of a key this page
  opted in and removes the copy of one it did not.
- **A copy belongs to the build that saved it.** Its key carries the build's
  hash, and a build drops every other build's copies when it loads. A later
  build may read a response differently, and a copy it cannot render would
  fail the first paint before the request that replaces it is ever sent.
- **A copy lives seven days.** An older one, or one that does not parse, is
  removed when it is read. Storage that throws (quota, a privacy mode) costs
  the copy, never the read; a full store drops this build's data copies and
  tries once more.
- **The viewer copy paints the shell.** On a load that carries the session
  hint it is the store's first `user`, so `ProtectedRoute` renders the page
  before the session is restored. This is the session hint's rule applied to
  more data: it is a paint, never an auth decision, and the server still
  answers every request on the token.
- **A request sent before the session is restored waits for it.** With a
  session hint and no access token, `apiClient` holds a request until the one
  shared refresh settles, and a socket handshake does the same, so a page that
  mounts early sends each read once with its token instead of taking a 401 and
  sending it again. A request whose refresh is refused is not sent, and the
  session ends as it does for any refused refresh. A request that waited
  through a logout or a new login is not sent either.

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
- **Fill the shared store from the device.** Built first and withdrawn in
  review: every existing reader of a key started from the copy without having
  asked, so pages with controls that write rendered them live on week-old
  data.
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
  browser profile, until logout, a refused session, the next build or, for a
  copy that is read again, seven days. The owner accepted this on 2026-12-28.
  No token is stored. A league row read by its commissioner carries the
  invite code, which is on the device for as long as that copy is.
- A repeat visit shows the last visit's figures until the request lands. A
  page that opts in a read whose data feeds a control that writes must keep
  that control disabled while the read is `loading`. The first page to opt in,
  Power Rankings, has none.
- A dead session paints the last visit for the length of one refused refresh,
  then the login screen, and the copies are gone. This includes `/` and
  `/home`, which showed the landing page before.
- A first visit to a page has no copy and is not faster for this decision
  beyond the shorter chain. The first load after a release is a first visit
  for every page.
- A refetch invalidates its key, so a retry that fails again leaves no copy
  for the next load.
- A tab learns that another tab ended or replaced the session (a logout, a
  login, a registration) from the removal of the session hint, and keeps
  nothing on the device from then until it logs in or registers itself. With
  one account in two tabs, a login in one costs the other its early paint
  until it reloads. A login takes the device again just before it claims it,
  and a logout ends the session a second time once the server has answered
  it, so a tab that began loading while the logout was out keeps nothing
  either. That second end cannot tell such a tab from a new sign-in made in
  another tab while the logout was out, which then loses its early paint
  until it reloads.
- A load that was painted as one viewer and answered by the server as another
  releases the device before the right viewer claims it, so a device out of
  step with the cookie costs one wrong paint and not one on every load. No
  route to that state is known. A tab still running a bundle from before this
  decision removes the session hint when it logs out and writes `1` over it
  when it logs in or refreshes, which breaks the mark, so copies saved before
  that stop counting. While such tabs are open the early paint comes and goes.
- Pending Lineup moves (`['team-lineup-pending', leagueId]`, ADR 0004's
  amendment) are not a response and are never copied.
