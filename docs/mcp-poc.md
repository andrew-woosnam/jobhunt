# JH-061.1 · Private Jobhunt ping

**JH-061.1 remains open.** The user reports successful deployment, interactive and unattended pings through Managed OAuth, and continued unattended access beyond 15 minutes. The intended endpoint returned 401 for unauthenticated and invalid-bearer requests. Representative browser and API routes remained protected. See the [December 16–17 production observations](../JOURNAL.md#2026-12-17---mcp-findings-and-automatic-queue-intake).

**Outstanding checks.** Complete alternate-host and preview-URL checks, narrow callback scope where possible, and verify task-to-log correlation, token renewal and multi-day continuity. First MCP use and signing-key retrieval correlated with higher CPU. Free-tier reliability and request volume still need verification. Retain the diagnostics and revisit performance with representative workloads if this fallback remains relevant. JH-061.2 is unimplemented and paused pending [JH-092](../BACKLOG.md#now). No unattended D1 write or independent read-back through MCP has been demonstrated.

Obtain separate approval for rollout. Keep settings and evidence private. Use synthetic nonces. Stop if any step requires a paid upgrade, broader access or an unapproved release.

[Cloudflare Access Managed OAuth](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/managed-oauth/) owns discovery, registration, login, token exchange and renewal. Access resolves the opaque bearer token and forwards a [signed application assertion](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/). The Worker validates it on **every** MCP request, including initialization and tool listing. Access can also issue an equivalent assertion for an authorized browser session. The assertion alone cannot prove which flow ran.

The [stateless SDK handler](https://ts.sdk.modelcontextprotocol.io/v2/api/%40modelcontextprotocol/server/server/createMcpHandler.html) exposes only `ping` (one string of 1–128 UTF-16 code units, 16 KiB request cap). No D1 access. Each isolate reuses jose’s expiring key cache for `https://<team>.cloudflareaccess.com/cdn-cgi/access/certs`, the only outbound lookup.

## 1. Isolate the Access application

1. Under **Workers & Pages → jobhunt-web**, record the active version, triggers, bindings and routes. Verify the approved release matches the live schema. Run the signed-out browser route checks below on every custom domain, [workers.dev and preview URL](https://developers.cloudflare.com/workers/configuration/routing/workers-dev/). Require Access login or denial without app content. Protect or disable any alternate entry point before rollout.
2. Keep the browser app unchanged. In **Zero Trust → Access controls → Applications**, add a **Self-hosted** app solely for the protected hostname at `/mcp` with its own AUD. [Path policies take precedence](https://developers.cloudflare.com/cloudflare-one/access-controls/policies/app-paths/). Add one Allow policy with **Include → Emails** for the tester and explicitly retain existing IdP and security requirements. Deny everyone else. No bypass, linked tokens or additional domains.
3. On this application only, enable **Advanced settings → Managed OAuth** and dynamic client registration (DCR). Disable localhost and loopback clients. Keep registration restricted and start with the exact ChatGPT redirect URI in section 4. Set **Access token lifetime** to 15 minutes and **Grant session duration** to 24 hours. Save. Record the MCP application audience tag and team name.
4. Stop if path scoping fails, discovery redirects to browser login or MCP authorization covers other routes. The alternative for separate approval is a dedicated proxied hostname and Access app with only the exact `/mcp` route to this Worker and all other origin traffic denied. Mapping the whole host would expose Jobhunt.

## 2. Probe Access before and after deployment

Run in PowerShell with no credentials. Repeat with an invalid bearer by adding `-H 'Authorization: Bearer invalid'` to the first curl command.

```powershell
$origin = 'https://' + (Read-Host 'Protected hostname without path')
$body = '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"ping","arguments":{"nonce":"jh061-denied"}}}'
$body | curl.exe -q -sS -D - -o NUL -H 'Content-Type: application/json' -H 'Accept: application/json, text/event-stream' --data-binary '@-' "$origin/mcp" | Select-String '^(HTTP/|WWW-Authenticate:)'
'/', '/history', '/app.js', '/api/workspace', '/api/listings' | ForEach-Object {
    curl.exe -q -sS -o NUL -w "%{http_code} $_\n" "$origin$_"
}
```

Require HTTP 401 with a Bearer challenge and no successful ping in Worker logs. A login redirect or HTML at `/mcp` fails OAuth discovery. Copy the exact same-origin HTTPS `resource_metadata` URL from the challenge. [Cloudflare's discovery example](https://developers.cloudflare.com/cloudflare-one/access-controls/authenticate-agents/) uses a provider-specific path. Do not guess it.

```powershell
$metadata = Read-Host 'Verified resource_metadata URL'
$resource = Invoke-RestMethod $metadata -MaximumRedirection 0
$resource | Select-Object resource, authorization_servers, scopes_supported
$as = $resource.authorization_servers[0].TrimEnd('/')
Invoke-RestMethod "$as/.well-known/oauth-authorization-server" -MaximumRedirection 0 | ConvertTo-Json -Depth 5
```

Require public metadata JSON, matching HTTPS issuer, authorization and token endpoints, `registration_endpoint`, authorization code, PKCE `S256`, compatible client authentication and refresh support. Check `offline_access` if advertised or Access’s managed grant equivalent. No custom scopes are needed. ChatGPT must use the advertised RFC 8707 `resource` unchanged through authorization and exchange. Verify it selects only the MCP app, especially for a host-only resource. Cloudflare’s [DCR example](https://developers.cloudflare.com/cloudflare-one/access-controls/authenticate-agents/) also sends `resource` during registration. Check that ChatGPT’s registration succeeds with this configuration. Record failures without authorization codes, tokens or headers.

## 3. Deploy the reviewed version

From `jobhunt-web/` with Node 24 and the existing Wrangler login, prepare a private JSON file outside the repository. Replace all four values. The metadata URL pins the accepted hostname and supplies the Worker's fallback challenge. Supported paths are `/.well-known/cloudflare-access-protected-resource` or `/.well-known/oauth-protected-resource`, optionally followed by `/mcp` and an optional trailing slash.

```json
{
  "MCP_RESOURCE_METADATA_URL": "<exact resource_metadata URL>",
  "MCP_ACCESS_TEAM": "<team label from https://TEAM.cloudflareaccess.com>",
  "MCP_ACCESS_AUD": "<64 lowercase hex characters from the MCP app>",
  "MCP_ACCESS_EMAIL": "<single allowed email>"
}
```

All four secrets are required for MCP. The expected JWT issuer is `https://<team>.cloudflareaccess.com`. The audience must include the MCP app tag. No new resource bindings or migrations are needed.

```powershell
npm.cmd ci
npx.cmd wrangler deployments list
npx.cmd wrangler versions upload --dry-run
$settings = Read-Host 'Absolute path to private JSON'
npx.cmd wrangler versions upload --keep-vars --secrets-file "$settings" --message "JH-061.1 ping"
$version = Read-Host 'New version ID from upload'
npx.cmd wrangler versions deploy "${version}@100%"
```

Review each result before continuing. [Version deployment](https://developers.cloudflare.com/workers/versions-and-deployments/gradual-deployments/) leaves routes and Cron Triggers separate. Avoid `wrangler deploy` and `triggers deploy` here because the checkout includes a screening schedule whose live status is unconfirmed. Confirm triggers are unchanged. Repeat step 2 and confirm other hosts cannot run MCP. For requests reaching the Worker, 503 indicates disabled configuration, 401 indicates a missing or unverifiable assertion (check issuer, AUD, clocks and JWKS reachability), and 403 indicates an origin or identity rejection.

## 4. Connect privately and verify

1. In [ChatGPT Plugins](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt), choose **+ → Add custom MCP server**. Name it **Jobhunt**, enter `https://<protected-host>/mcp`, select **OAuth** only and DCR if prompted. Leave manual client credentials blank. Review the warning and create the private plugin. Do not publish.
2. Copy the [exact production redirect URI](https://developers.openai.com/plugins/build/auth#redirect-url) from this server's setup or management page into the MCP Access application's **Allowed redirect URIs**. It can be callback-specific. If registration initially fails, save the exact allowlist entry and retry the same connection. If no URI is shown or registration still fails, record the blocker. The December experiment required a callback-path wildcard confined to ChatGPT’s origin. Revisit that exception to narrow the allowlist. Do not generalize it to other registrations.
3. Sign in through Access and authorize. Record the UTC time. Install or refresh the plugin. Verify the scan finds exactly one OAuth tool, `ping`, with read-only and closed-world annotations. In a new chat select `@Jobhunt` and ask “Call ping once with nonce jh061-interactive-A7. Show the exact returned JSON or the actual error.”
4. Require `status=ok`, the exact nonce, a new UUID and a UTC `server_time`. Under **Workers & Pages → jobhunt-web → Observability → Logs**, search the UUID. Match the `tool=ping`, `outcome=ok` event timestamp to the returned time and inspect the associated POST invocation. The nonce stays out of logs. Verify in Access logs that the MCP login used the separate app. Confirm the browser app still requires its own authorization, then sign in normally and check Queue, History, Companies and the workspace API without making edits.

## 5. Test unattended access and cost

After separate authorization, create two temporary one-time ChatGPT tasks with the connected plugin, roughly 5 and 25 minutes after authorization. Use this prompt for the first and replace `A7` with `B8` for the second. Avoid manual calls or reconnection between runs.

> Invoke only the Jobhunt plugin’s ping tool once with nonce "jh061-scheduled-A7". Report the actual returned status, nonce, request_id and server_time verbatim. If unavailable or unsuccessful, report the failed step and exact non-sensitive authentication, permission, confirmation or execution error. Never simulate a result, reuse an earlier response or substitute another service. Do not report secrets.

For each run, match a distinct returned ID and timestamp to Worker logs and the task history. Record any human intervention. One unattended success establishes initial connectivity. Success beyond the original 15-minute lifetime shows continued access. Claim token refresh only with independent evidence of a refresh exchange.

For initialization, discovery and each call, inspect [invocation logs and metrics](https://developers.cloudflare.com/workers/observability/metrics-and-analytics/) including first and subsequent requests. Record CPU for the **whole Worker invocation** (JWT verification plus MCP), wall time, requests per run and failures. Check **Metrics → CPU Time**, **Requests** and **Errors → Invocation Statuses** for `exceededCpu` or 1102. Compare account usage with [Workers Free](https://developers.cloudflare.com/workers/platform/limits/) at 10 ms CPU/request, 50 subrequests/request and 100,000 requests/day. Local timings and HTTP success cannot establish compliance. Keep JH-061.1 open until all checks pass. Synthetic D1 writes and read-back belong to JH-061.2.

## 6. Compare first and subsequent MCP requests

1. After an approved rollout, repeat the interactive ping at wide intervals and then in quick succession on the same Worker version. In **Observability → Logs**, find `event=mcp_request`. Use the returned `request_id` to locate a specific successful ping.
2. Filter by the event’s [`$metadata.requestId`](https://developers.cloudflare.com/workers/observability/logs/workers-logs/#invocation-log-fields) to see all logs for that invocation. Record `$workers.cpuTimeMs`, `$workers.wallTimeMs`, `$workers.outcome` and HTTP status from the invocation log. Flag any `mcp_jwks_fetch` in that group. It marks an outbound signing-key attempt, including failed attempts.
3. Within each `isolate_id`, compare `invocation = 1` with later entries, separating requests with and without key fetches. Compare successful `tool=ping` calls separately. Initialization, discovery and Worker-side denials also advance the counter. Access denials before the Worker do not.

`isolate_id` is a random label for shared module state. The first MCP entry can follow non-MCP traffic, and overlapping requests can finish out of order. Neither spacing nor the first visible log proves a fresh physical isolate. Whole-invocation CPU can show correlation but cannot isolate the cost of JWT verification, key retrieval or SDK setup.

## Disable or roll back

Remove the temporary tasks, disconnect the plugin, revoke its grant and block the MCP app (remove its Allow policy). For immediate Worker rollback, run `npx wrangler versions deploy "<previous-version-id>@100%"` using the recorded compatible version. To retain later code, remove `MCP_ACCESS_AUD` under **Worker → Settings → Variables and Secrets** and deploy that change. Omitting a secret on upload preserves it. Verify denied calls, unchanged triggers and browser protection before retiring the path-specific application.
