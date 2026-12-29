# Remsy website scan security review

Status: review gate; this document does not certify the website scanner as SSRF-safe.

## Current controls verified in source

- HTTPS-only URLs; rejects credentials, non-default ports, obvious local names, single-label hosts, numeric IPv4-style hosts, and IPv6 literals.
- Manual redirects, maximum three, restricted to the original hostname.
- HTML/XHTML only, 1 MiB response-body limit, 10-second timeout, 30,000-character extracted-text cap.
- Same-origin POST; authenticated owner/admin membership for the exact business; active business; draft assistant only.
- Imported content is saved as draft knowledge, never automatically published.
- Account routes remain behind the default-off `ACCOUNT_AUTH_ENABLED` release gate.

## Release-blocking verification: platform outbound-fetch protections

Cloudflare's current Workers Fetch documentation states that deployed global `fetch()` calls automatically block direct IP-literal requests (except its documented resolver exception), hostnames resolving to private, loopback, link-local, or broadcast ranges, and internal Cloudflare IP ranges. The documentation says these protections apply regardless of the `global_fetch_strictly_public` compatibility flag. This is an important platform mitigation; the source-level hostname checks are not the only protection.

However, this repository has not yet verified those protections against the deployed Worker, its compatibility date, or this scanner's complete redirect flow. Unit tests using local Node/workerd mocks cannot establish Cloudflare edge enforcement. The application also does not perform its own A/AAAA resolution or pin a validated address, so it must not claim independent DNS validation or complete SSRF immunity.

Keep the dedicated website-scan feature gate disabled until a controlled staging test confirms that deployed Worker fetches reject direct and DNS-resolved special-use targets on the initial request and every redirect. If the deployed runtime does not consistently enforce the documented protections, keep scanning disabled and redesign the outbound-fetch boundary before reconsidering release.

## Required work before enabling website scanning

1. Add a deployed staging verification plan covering the special-use ranges Cloudflare documents: IPv4 unspecified, private, loopback, link-local, broadcast; IPv6 loopback, unique-local, and link-local; plus internal Cloudflare destinations. Include direct IP literals and hostnames whose DNS answers change between requests.
2. Verify the platform protections on the actual deployed Worker, not only local unit tests, for both the first URL and every manually followed redirect. Retain the same-host redirect restriction.
3. Add deterministic unit tests for URL normalization and redirect policy, including IPv4-mapped IPv6, alternate numeric IP spellings, cross-host redirects, and redirects to special-use targets. Treat these as application-policy tests, not proof of edge IP blocking.
4. `AbortSignal.timeout()` is documented to require an active Workers request context; this scanner calls it from the request handler, so the documented context requirement is met. Still verify that the 10-second timeout actually aborts an upstream request in deployed staging and that response-body reads stop promptly.
5. Re-test tenant isolation, draft-only persistence, prompt-injection treatment, and review-before-publish behavior.

## Operational boundary

This review does not authorize production deployment, account-release enablement, D1 migrations, secret changes, or enabling website scanning. Keep `ACCOUNT_AUTH_ENABLED` off until the complete account and email-delivery release contract is satisfied.

## Platform references

- Cloudflare Workers Fetch API, outbound IP protections: https://developers.cloudflare.com/workers/runtime-apis/fetch/
- Cloudflare Workers Request API, `AbortSignal.timeout()` request-context requirement and redirect behavior: https://developers.cloudflare.com/workers/runtime-apis/request/

