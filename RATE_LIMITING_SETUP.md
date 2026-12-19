# BotNexa rate-limiting setup (future Cloudflare step)

This guide prepares rate limits for the public AI chat endpoint and the admin login endpoint. It does not create or activate Cloudflare rules.

## Important prerequisite

Cloudflare WAF rate-limiting rules are configured for a Cloudflare zone. BotNexa currently uses a `workers.dev` hostname and a GitHub Pages website. Do not assume these rules protect the current `workers.dev` address. First connect a custom hostname for the Worker through a domain/zone managed by Cloudflare, then confirm the Worker is reached through that hostname. Keep the existing Worker deployment and D1 setup unchanged until the planned deployment session.

Rate-limiting rule fields and actions depend on the Cloudflare plan. On Free plans, the documented rule-expression fields are limited (including URI path), and IP is the counting characteristic. If the dashboard does not offer a field or action below, do not substitute an unrelated rule.

## Suggested rules

Create these as separate **Security rules → Rate limiting rules**. Start with the conservative thresholds below, then review Security Events and adjust if legitimate customers are affected.

### 1. Protect AI chat

- Rule name: `BotNexa - AI chat per-IP limit`
- Match: URI Path **equals** `/api/chat`
- Counting characteristic: **IP**
- Rate: **20 requests per 1 minute**
- Action: **Block**
- Mitigation duration: **1 minute**

The Worker accepts customer chat requests at this path. A low threshold can affect customers sharing one public IP, so review real traffic before tightening it.

### 2. Protect admin login

- Rule name: `BotNexa - admin login per-IP limit`
- Match: URI Path **equals** `/admin/login`
- Counting characteristic: **IP**
- Rate: **5 requests per 1 minute**
- Action: **Block**
- Mitigation duration: **5 minutes**

The Worker uses this path for login POST requests. A path-only rule may also count other methods to the same path; that is acceptable for this endpoint, which does not serve a public page there.

## Deployment and verification

1. Confirm the custom Worker hostname is proxied through the Cloudflare zone where the rules are created.
2. Check that the account plan exposes zone rate-limiting rules and the required fields.
3. Create the two rules and review the expression and thresholds before selecting Deploy.
4. Test a normal customer chat and a valid admin login.
5. Review **Security → Events** for false positives. If a shared network is affected, raise the threshold rather than disabling all protection.
6. Record the rule names and final thresholds in the deployment notes.

## Limits and privacy

- These rules are edge protection; they do not replace Worker input validation, admin authentication, or API-key protection.
- IP-based counters can affect multiple people behind the same home, school, office, or mobile carrier network.
- Do not store passwords, API keys, or raw customer messages in rate-limit configuration.
- Do not claim rate limiting is active until the rules have actually been deployed and tested.

## Official Cloudflare documentation

- [Create a rate-limiting rule in the dashboard](https://developers.cloudflare.com/waf/rate-limiting-rules/create-zone-dashboard/)
- [Rate-limiting rule availability and parameters](https://developers.cloudflare.com/waf/rate-limiting-rules/)
- [Rate-limiting rule examples](https://developers.cloudflare.com/waf/rate-limiting-rules/use-cases/)
