# Partner preview deployment

Deploy this directory as the Vercel project root. `public/` contains styles only. All batch HTML, admin actions, and updates are served by the authenticated function. The rewrite destination is `/api`, matching Vercel's index function route.

## Setup

Connect a persistent Upstash Redis store to this project through Vercel Storage/Marketplace. Set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` for Production. Configure `SESSION_SECRET`, `APP_ORIGIN`, and `PARTNER_INVITATIONS` using the private local setup file. Never commit environment files or invitation links. Deploy, then accept an administrator invitation at the configured production origin.

## Access

Two audiences: `teaser` (Lead in the interface) sees batch size, broad verticals, six pooled credentials and the next pitch date only, for seven days from activation; `partner` sees the evolving page and updates through the configured partnership end date. `admin` is restricted to Anna and Luisa's approved email addresses and has ongoing access. Browser sessions last up to one year; server-side access records are checked on every request, so revocation and end dates apply immediately. Date fields expire at the end of the selected day in Europe/Berlin.

Invitations have a separate activation deadline. GET requests do not consume them, avoiding ordinary email-link scanner consumption. A same-origin confirmation form consumes an invitation atomically in Redis and creates an access record. Invitations are bearer links: they do not verify the recipient's email or lock access to one physical device. Send each link privately. Clearing cookies or changing browsers requires a new invitation.

## Administration

`/admin` creates invitations, lists pending invitations and active/revoked grants, revokes access, changes partnership end dates, and publishes/removes text updates. Tier previews never alter the administrator's actual privileges. Draft previews do not publish. Partners see published updates; Leads never receive them. Copy the invitation and message for manual email delivery; no email-sending service is used.

Updates are plain text, escaped before display. Editing the main batch cards still uses the existing local page build; the admin editor handles ongoing partner updates only. Invitation raw tokens are returned once and not stored; hashes identify invitations in Redis. Remove an update hides it, preserving its stored record.

## Validation

Run `node --test auth.test.mjs`. Tests exercise invitation consumption, access boundaries, admin restrictions, revocation, expiry, date extensions, draft previews, escaping, and fail-closed behavior with simulated persistent storage. Before sharing real links, verify these flows against the deployed Redis store and check anonymous direct URLs cannot expose HTML.

Partner invitation creation requires administrator confirmation that the contract is signed and payment received. Leads do not see the detailed vertical cards, midterm lineup placeholder, or updates. No traction counters are displayed until verified figures are supplied.
