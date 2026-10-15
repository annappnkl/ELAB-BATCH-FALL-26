# Partner preview deployment

Deploy this directory as the Vercel project root. `public/` contains styles only. All batch HTML, admin actions, and updates are served by the authenticated function. The rewrite destination is `/api`, matching Vercel's index function route.

## Setup

Connect a persistent Upstash Redis store to this project through Vercel Storage/Marketplace. Set `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` for Production. Configure `SESSION_SECRET`, `APP_ORIGIN`, and `PARTNER_INVITATIONS` using the private local setup file. Set `RESEND_API_KEY` for Production and verify `elab.tum-ai.com` in Resend. Verification emails default to `E-Lab <access@elab.tum-ai.com>`; set `AUTH_EMAIL_FROM` to override the sender. Never commit environment files or invitation links. Deploy, then accept an administrator invitation at the configured production origin.

## Access

The Lead page is public and requires no login. It shares the batch overview and anonymous vertical experience cards with the partner page, and previews Selected founders, Midterm and Final packages. Calls to action open an email to Anna. Partners receive a `midterm` or `final` package; exact selected profiles and pitch details are rendered on the server only for their package. Existing partner invitations without a package default to Midterm. Admins can preview each package separately. Revoked or expired visitors return to the public Lead page; administrator actions remain restricted to Anna and Luisa.

Approved profiles belong in `private/selected-founders.json` as objects with `name`, `focus`, `background`, and `packages` (an array of `midterm` / `final`). No profiles have been published yet. Final pitch date and dinner attendance remain to be confirmed. Partner updates currently remain shared across partner packages; do not use them for package-specific founder or pitch details.

Generate local read-only previews with `node scripts/export-preview.mjs`, then open `local-preview/lead.html`, `midterm.html`, `final.html`, `partner.html`, or `admin.html`. `lib/pages.js` renders the shared layout from `private/batch.html`. Regenerate previews after changing the layout, profiles or styles.

Invitations have a separate activation deadline. GET requests do not consume them, avoiding ordinary email-link scanner consumption. Activation sends a six-digit code to the email stored on the invitation. The code expires in 10 minutes, allows five attempts, and is bound to the invitation and requesting browser. Only successful email verification consumes the invitation atomically in Redis and creates access. A forwarded link alone cannot activate access. Existing accounts can return through `/login` using an email code, including from a new browser or after clearing cookies. Sign-in preserves the existing role, package, expiry and revocation state; it does not create new access. Emails are limited to one per minute and five per hour for each invitation or sign-in email. Missing email configuration or delivery failures grant no access.

## Administration

`/admin` creates invitations, lists pending invitations and active/revoked grants, revokes access, changes partnership end dates, and publishes/removes text updates. Tier previews never alter the administrator's actual privileges. Draft previews do not publish. Partners see published updates; Leads never receive them. Copy the invitation and message for manual email delivery; invitation links are delivered manually; Resend sends activation and sign-in codes.

Updates are plain text, escaped before display. Editing the main batch cards still uses the existing local page build; the admin editor handles ongoing partner updates only. Invitation raw tokens are returned once and not stored; hashes identify invitations in Redis. Remove an update hides it, preserving its stored record.

## Validation

Run `node --test auth.test.mjs email-auth.test.mjs`. Tests exercise invitation consumption, access boundaries, admin restrictions, revocation, expiry, date extensions, draft previews, escaping, and fail-closed behavior with simulated persistent storage. Before sharing real links, verify these flows against the deployed Redis store and check anonymous requests expose only the public page, never exact profiles or package-specific pitch details.

Partner invitation creation requires administrator confirmation that the contract is signed and payment received. Leads see the detailed anonymous vertical cards and package previews, but no exact founder profiles, unlocked pitch previews or partner updates. No traction counters are displayed until verified figures are supplied.
