# A public page paints a device copy that belongs to no viewer

Status: accepted (2026-12-28)

Amends ADR 0074: a device copy may belong to no viewer. Spec: #3633, ruling 32.

The public pages (`/rankings`, `/waiver-wire`, `/recaps`, `/players/:id`) are read
signed out, so they have no viewer for a device copy to belong to. ADR 0074's
copies are read and written only while the viewer copy names this tab's viewer,
which is why a signed-out first paint had no copy to show.

We decide that a read made with the public client may keep a copy of its response
on the device, and that the copy belongs to no viewer:

- **A public copy holds a response fetched with `publicApiClient`.** That client
  sends no credentials, so the response is the same for every visitor and carries
  nothing of a viewer's. It is read and written signed out.
- **It lives beside the viewer's copies.** `savePublicCopy(parts, data)`,
  `readPublicCopy(parts)` and `removePublicCopy(parts)` in `src/lib/deviceCopy.js`
  store under this build's prefix with `'public'` as the first key part. It keeps
  the build rule and the seven-day rule of ADR 0074.
- **It never makes a page signed in.** `deviceViewer()`, `claimDevice`,
  `saveDeviceCopy` and `readDeviceCopy` behave as before. A public copy is not
  readable as a viewer's data copy, and a viewer's copy is not readable as a public
  one.
- **Everything that clears the device clears public copies too:** a session change,
  another build, a full storage, a claim that finds no viewer copy. That costs a
  visitor one skeleton and keeps one rule for the whole store.
- **The logout bar from ADR 0074 covers viewer copies only.** A tab that another tab's logout has barred still saves and reads public copies, as the spec requires, because a public response is the same for every visitor.
- **A read made with the signed-in `apiClient` never gets a public copy.** The
  signed-in read takes ADR 0074's route. `InYourLeaguesBlock` on the public player
  profile is such a read and stays as it is.

The hook is `usePublicResource(fetcher, deps, { copy })`, where `copy` is an array of
key parts or absent. Absent, the hook is unchanged. Given `copy`:

- the first state, and the state after each change of `deps` or `copy`, is
  `{ loading: true, error: false, data: <that key's public copy, or null> }`, so the
  first render on a new key never shows the previous key's data;
- a response that resolves is saved as the copy;
- a rejection leaves `data` null and `error` true, as before. A `4xx` other than
  `429` also removes the copy, because the server no longer answers that key. A
  `5xx`, a `429` or a network failure keeps it for the next load.

The first page to opt in is Rankings. A page that shows the copy while loading
passes `loading` to its table only when it has no data, so the loading rows stay for
`loading` with no data.

## Why

A public response carries nothing of a viewer's, so there is no viewer to bind it to.
Binding it to one would make a signed-out visitor's first paint depend on a sign-in
that these pages never ask for. ADR 0074's rules that a copy needs a viewer, and
that a viewer copy names the session, stay as they are for every read that has one.

## Considered options

- **Keep a public copy under the viewer copy's rules.** Rejected: those rules need a
  viewer on the device, and a signed-out visitor has none.

## Consequences

- Public data stays on the device between visits, readable by anyone with the
  browser profile, until a session change, the next build, a full storage, or seven
  days for a copy that is read again. The data is public, so nothing of a viewer's
  is kept.
- A repeat visit to an opted-in public page shows the last visit's figures until the
  request lands. A public page that opts in must keep any control that writes
  disabled while its read is loading; Rankings has none.
- A signed-in visitor's session change clears public copies too, so the first load
  after a sign-in is a first visit for public pages.
