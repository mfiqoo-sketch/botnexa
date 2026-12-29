# Remsy website scan security review

Status: review gate; this document does not certify the website scanner as SSRF-safe.

## Current controls verified in source

- HTTPS-only URLs; rejects credentials, non-default ports, obvious local names, single-label hosts, numeric IPv4-style hosts, and IPv6 literals.
- Manual redirects, maximum three, restricted to the original hostname.
- HTML/XHTML only, 1 MiB response-body limit, 10-second timeout, 30,000-character extracted-text cap.
- Same-origin POST; authenticated owner/admin membership for the exact business; active business; draft assistant only.
- Imported content is saved as draft knowledge, never automatically published.
- Account routes remain behind the default-off `ACCOUNT_AUTH_ENABLED` release gate.

## Release-blocking security gap: DNS resolution / rebinding

Hostname string validation does not prove that a hostname resolves only to public IP addresses. A public-looking hostname can resolve to private, loopback, link-local, or other special-use addresses, and DNS answers can change between validation and connection (DNS rebinding). Same-host redirect checks do not close this gap.

The current implementation uses platform `fetch()` without an independently verified public-address pinning step. Therefore the scanner must not be described as SSRF-hardened and must not be enabled for untrusted tenants until this is resolved.

## Required work before enabling website scanning

1. Choose a Workers-compatible outbound-fetch design that validates every A and AAAA answer against maintained IPv4/IPv6 special-use ranges and ensures the actual connection uses the validated address. A DNS pre-check alone is insufficient if the connection can resolve again.
2. Re-apply the policy to every redirect target; retain same-host restriction unless a reviewed business requirement justifies otherwise.
3. If the runtime cannot guarantee address pinning, disable website scanning at the route/feature-flag layer rather than claiming validation is sufficient.
4. Add tests for IPv4 loopback/private/link-local, IPv6 loopback/ULA/link-local, IPv4-mapped IPv6, alternate numeric IP spellings, mixed public/private DNS answers, DNS answer changes, redirect rebinding, redirect-to-special-use, and timeout/abort behavior.
5. Verify `AbortSignal.timeout` against the deployed Workers compatibility date, or use a tested compatibility-safe abort-controller implementation.
6. Re-test tenant isolation, draft-only persistence, prompt-injection treatment, and review-before-publish behavior.

## Operational boundary

This review does not authorize production deployment, account-release enablement, D1 migrations, secret changes, or enabling website scanning. Keep `ACCOUNT_AUTH_ENABLED` off until the complete account and email-delivery release contract is satisfied.
