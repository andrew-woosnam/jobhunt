import { createRemoteJWKSet, customFetch, jwtVerify } from 'jose';

// Optional Worker secrets. A deployment without the experiment must still serve the UI.
declare global {
	interface Env {
		MCP_RESOURCE_METADATA_URL?: string;
		MCP_ACCESS_TEAM?: string;
		MCP_ACCESS_AUD?: string;
		MCP_ACCESS_EMAIL?: string;
	}
}

// Reuse jose's expiring key cache within an isolate. Never cache a user's authorization.
let keys: { issuer: string; resolve: ReturnType<typeof createRemoteJWKSet> } | undefined;

export async function checkMcpAccess(request: Request, env: Env): Promise<Response | undefined> {
	const { MCP_RESOURCE_METADATA_URL: metadata, MCP_ACCESS_TEAM: team, MCP_ACCESS_AUD: audience, MCP_ACCESS_EMAIL: email } = env;
	if (
		!metadata ||
		!/^https:\/\/[a-z0-9.-]+\/\.well-known\/(?:cloudflare-access|oauth)-protected-resource(?:\/mcp)?\/?$/.test(metadata) ||
		!team ||
		!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(team) ||
		!audience ||
		!/^[a-f0-9]{64}$/.test(audience) ||
		!email ||
		!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)
	)
		return new Response('MCP unavailable', { status: 503 });

	const origin = new URL(request.url).origin;
	if (!metadata.startsWith(origin + '/')) return new Response('Not found', { status: 404 });
	const caller = request.headers.get('Origin');
	if (caller !== null && caller !== origin && caller !== 'https://chatgpt.com') return new Response('Forbidden', { status: 403 });

	// Access consumes the opaque OAuth token at the edge and forwards an application JWT.
	const assertion = request.headers.get('Cf-Access-Jwt-Assertion');
	const unauthorized = () =>
		new Response('Unauthorized', {
			status: 401,
			headers: { 'WWW-Authenticate': `Bearer resource_metadata="${metadata}"` },
		});
	if (!assertion) return unauthorized();
	const issuer = `https://${team}.cloudflareaccess.com`;
	if (keys?.issuer !== issuer) {
		keys = {
			issuer,
			resolve: createRemoteJWKSet(new URL('/cdn-cgi/access/certs', issuer), {
				[customFetch](url, options) {
					console.info({ event: 'mcp_jwks_fetch' });
					return fetch(url, options);
				},
			}),
		};
	}
	try {
		const { payload } = await jwtVerify(assertion, keys.resolve, {
			issuer,
			audience,
			algorithms: ['RS256'],
			requiredClaims: ['exp', 'iat', 'sub'],
		});
		if (payload.iat === undefined || payload.iat > Date.now() / 1000) return unauthorized();
		if (
			payload.type !== 'app' ||
			typeof payload.sub !== 'string' ||
			!payload.sub ||
			typeof payload.email !== 'string' ||
			payload.email.toLowerCase() !== email.toLowerCase()
		) {
			return new Response('Forbidden', { status: 403 });
		}
	} catch {
		return unauthorized();
	}
}
