# White-labelling (Phase 5, E3)

Per-college branding: name, logo and accent colour (College
columns, since Phase 2 A5) plus product name, support email,
hide-"Powered by" and email-from in `College.settings.branding`
(no migration). Admins edit these in **Admin → Settings →
White-labelling**; the accent colour picker is in the College
section of the same page.

Plan rule: hiding "Powered by College Companion" is the Pro
`white-label` feature. Trial colleges evaluate everything (same
semantics as all gates); Core/Plus keep the footer credit; a
lapsed college sees it again.

## Subdomains (inactive until varsiq.in exists)

Code is ready; nothing changes until the domain is registered and
`TENANT_ROOT_DOMAIN` is set.

1. Register `varsiq.in` (registrar of choice) and add it to the
   Vercel project (Settings → Domains), including the wildcard
   `*.varsiq.in`. Vercel shows the exact DNS records; typically:
   - `A @ → 76.76.21.21` (or the value Vercel shows)
   - `CNAME * → cname.vercel-dns.com`
     Wildcard domains on Vercel need the domain's nameservers
     delegated to Vercel for automatic TLS — follow the dashboard
     prompts; do not guess record values.
2. Set env vars in Vercel (Production + Preview):
   - `TENANT_ROOT_DOMAIN=varsiq.in`
   - `APP_URL` / `NEXT_PUBLIC_APP_URL` / `BETTER_AUTH_URL` to
     `https://varsiq.in` (then redeploy; NEXT_PUBLIC_ is inlined).
   - `SUPPORT_EMAIL` to the real support inbox.
3. Each college's subdomain is its slug (`vesit.varsiq.in`) or the
   `College.subdomain` column when set. Reserved labels (`www`,
   `app`, `api`, `admin`, `platform`, `mail`, `support`, `help`,
   `status`, …) never resolve to a tenant.
4. What the subdomain changes today: login chrome and
   privacy/terms carry the college name, product name, accent
   colour and support email. Sign-in itself is unchanged (college
   email + password, any host). The logo stays session-only
   because the Blob store is private and the logo route requires
   a signed-in user.
5. After the domain is live and verified, consider HSTS preload
   (see `docs/security.md`) — only once every subdomain is HTTPS.

## Email from the college's domain

1. College admin sets **Send email from** in branding settings
   (e.g. `noreply@vesit.edu.in`). Nothing changes yet.
2. Add the college domain in Resend and publish the SPF/DKIM DNS
   records Resend shows, on the college's DNS.
3. Once Resend shows the domain verified, platform super-admin
   opens **Platform → college → White-labelling** and switches on
   **Email domain verified**. Invites, resets, notifications and
   digests then send from the tenant address.
4. Changing the email-from address resets verification
   automatically. Revoking the switch returns to the platform
   sender (`EMAIL_FROM`, else Resend's shared onboarding sender).

A college admin can never self-verify: the flag is platform-only
and audited (`EMAIL_DOMAIN_VERIFIED`).
