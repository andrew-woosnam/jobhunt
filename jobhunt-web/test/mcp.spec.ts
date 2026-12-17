import { env } from 'cloudflare:workers';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import worker from '../src/index';

const origin = 'https://jobhunt.example';
const config: Env = {
	DB: new Proxy(env.DB, {
		get() {
			throw new Error('Unexpected D1 access');
		},
	}),
	MCP_RESOURCE_METADATA_URL: origin + '/.well-known/cloudflare-access-protected-resource/mcp',
	MCP_ACCESS_TEAM: 'synthetic',
	MCP_ACCESS_AUD: 'a'.repeat(64),
	MCP_ACCESS_EMAIL: 'tester@example.org',
};
const issuer = 'https://synthetic.cloudflareaccess.com';
const pair = await generateKeyPair('RS256');
const jwk = { ...(await exportJWK(pair.publicKey)), kid: 'test-key', alg: 'RS256' };

function sign(overrides = {}, key = pair.privateKey) {
	const now = Math.floor(Date.now() / 1000);
	return new SignJWT({
		iss: issuer,
		aud: [config.MCP_ACCESS_AUD!],
		type: 'app',
		sub: 'user',
		email: config.MCP_ACCESS_EMAIL,
		iat: now,
		nbf: now,
		exp: now + 300,
		...overrides,
	})
		.setProtectedHeader({ alg: 'RS256', kid: jwk.kid })
		.sign(key);
}

const ping = { method: 'tools/call', params: { name: 'ping', arguments: { nonce: 'test' } } };
function post(assertion?: string, message: object = ping, bindings = config, url = origin + '/mcp', headers = {}) {
	return worker.fetch(
		new Request(url, {
			method: 'POST',
			headers: {
				Accept: 'application/json, text/event-stream',
				'Content-Type': 'application/json',
				Authorization: 'Bearer opaque-example',
				...(assertion && { 'Cf-Access-Jwt-Assertion': assertion }),
				...headers,
			},
			body: JSON.stringify({ jsonrpc: '2.0', id: 1, ...message }),
		}),
		bindings,
	);
}

// The stateless SDK can return one JSON-RPC message in an SSE frame.
async function rpc(response: Response) {
	expect(response.status).toBe(200);
	const body = await response.text();
	return JSON.parse(/^data: (.+)$/m.exec(body)?.[1] ?? body);
}

describe('Access-protected MCP', () => {
	const log = vi.fn();
	beforeEach(() => {
		vi.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ keys: [jwk] }));
		vi.spyOn(console, 'info').mockImplementation(log.mockClear());
	});
	afterEach(() => {
		vi.restoreAllMocks();
	});

	function expectLogs(requestCount: number, ...pings: object[]) {
		const { isolate_id, invocation } = log.mock.calls[0][0];
		expect(isolate_id).toMatch(/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/);
		expect(invocation).toBeGreaterThan(0);
		expect(log.mock.calls.filter(([entry]) => entry.event === 'mcp_request')).toStrictEqual(
			Array.from({ length: requestCount }, (_, i) => [{ event: 'mcp_request', isolate_id, invocation: invocation + i }]),
		);
		expect(log.mock.calls.filter(([entry]) => entry.event !== 'mcp_request')).toStrictEqual([
			...vi.mocked(fetch).mock.calls.map(() => [{ event: 'mcp_jwks_fetch' }]),
			...pings.map((ping) => [ping]),
		]);
	}

	it('counts overlapping requests from one before authentication completes', async () => {
		vi.resetModules();
		const { handleMcp } = await import('../src/mcp');
		const denied = handleMcp(new Request(origin + '/mcp'), config);
		const disabled = handleMcp(new Request(origin + '/mcp'), env);
		expectLogs(2);
		expect(log.mock.calls[0][0].invocation).toBe(1);
		expect((await denied).status).toBe(401);
		expect((await disabled).status).toBe(503);
	});

	it('stays disabled with missing or malformed private settings', async () => {
		const token = await sign();
		for (const bad of [
			env,
			{ ...config, MCP_ACCESS_TEAM: '../other' },
			{ ...config, MCP_ACCESS_EMAIL: '' },
			{ ...config, MCP_ACCESS_AUD: undefined },
			{ ...config, MCP_RESOURCE_METADATA_URL: 'http://jobhunt.example' },
		]) {
			expect((await post(token, ping, bad)).status).toBe(503);
		}
		expect(fetch).not.toHaveBeenCalled();
		expectLogs(5);
	});

	it('requires the forwarded assertion even for discovery and rejects other hosts and untrusted origins', async () => {
		for (const message of [ping, { method: 'initialize' }, { method: 'tools/list' }]) {
			const denied = await post(undefined, message);
			expect(denied.status).toBe(401);
			expect(denied.headers.get('WWW-Authenticate')).toBe(`Bearer resource_metadata="${config.MCP_RESOURCE_METADATA_URL}"`);
		}
		const token = await sign();
		expect((await post(token, ping, config, 'https://preview.example/mcp')).status).toBe(404);
		expect((await post(token, ping, config, undefined, { Origin: 'https://other.example' })).status).toBe(403);
		expect(fetch).not.toHaveBeenCalled();
		expectLogs(5);
	});

	it('rejects malformed, forged, wrong-issuer, wrong-application, invalid-time and unauthorized user assertions', async () => {
		const forged = await sign({}, (await generateKeyPair('RS256')).privateKey);
		expect((await post('malformed')).status).toBe(401);
		expect((await post(forged)).status).toBe(401);
		for (const claims of [
			{ iss: 'https://other.example' },
			{ aud: ['b'.repeat(64)] },
			{ exp: 1 },
			{ exp: undefined },
			{ nbf: 9e9 },
			{ iat: 9e9 },
			{ sub: undefined },
		]) {
			expect((await post(await sign(claims))).status).toBe(401);
		}
		for (const claims of [{ email: 'another@example.org' }, { email: undefined }, { type: 'org' }]) {
			expect((await post(await sign(claims))).status).toBe(403);
		}
		expectLogs(12);
	});

	it('fails closed when the team signing keys are unavailable', async () => {
		vi.mocked(fetch).mockRejectedValueOnce(new Error('offline'));
		const token = await sign({ iss: 'https://offline.cloudflareaccess.com' });
		expect((await post(token, ping, { ...config, MCP_ACCESS_TEAM: 'offline' })).status).toBe(401);
		expect(fetch).toHaveBeenCalledTimes(1);
		expectLogs(1);
	});

	it('initializes, lists only OAuth ping and logs one JWKS fetch across multiple requests', async () => {
		const team = 'synthetic-success';
		const iss = `https://${team}.cloudflareaccess.com`;
		const token = await sign({ iss });
		const call = async (message: object) => rpc(await post(token, message, { ...config, MCP_ACCESS_TEAM: team }));
		const init = await call({
			method: 'initialize',
			params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'fixture', version: '1' } },
		});
		expect(init.result.serverInfo.name).toBe('jobhunt');
		expect(fetch).toHaveBeenCalledTimes(1);
		expectLogs(1);
		expect((await post()).status).toBe(401);
		const { result } = await call({ method: 'tools/list' });
		expect(result.tools).toHaveLength(1);
		expect(result.tools[0]).toMatchObject({
			name: 'ping',
			annotations: { readOnlyHint: true, openWorldHint: false },
			_meta: { securitySchemes: [{ type: 'oauth2', scopes: [] }] },
		});
		const nonce = '  exact-π  ';
		const message = { ...ping, params: { name: 'ping', arguments: { nonce } } };
		const first = (await call(message)).result;
		const { request_id, server_time } = first.structuredContent;
		expect(request_id).toMatch(/^[a-f0-9-]{36}$/);
		expect(new Date(server_time).toISOString()).toBe(server_time);
		expect(first.structuredContent).toEqual({ status: 'ok', nonce, request_id, server_time });
		expect(JSON.parse(first.content[0].text)).toEqual(first.structuredContent);
		const secondId = (await call(message)).result.structuredContent.request_id;
		expect(secondId).not.toBe(request_id);
		expectLogs(5, { tool: 'ping', request_id, outcome: 'ok' }, { tool: 'ping', request_id: secondId, outcome: 'ok' });
		expect(fetch).toHaveBeenCalledTimes(1);
		expect(vi.mocked(fetch).mock.calls[0][0]).toBe(iss + '/cdn-cgi/access/certs');
	});

	it('rejects invalid arguments before invoking ping', async () => {
		const token = await sign();
		for (const args of [{}, { nonce: '' }, { nonce: 1 }, { nonce: 'x'.repeat(129) }, { nonce: 'test', extra: true }]) {
			const reply = await rpc(await post(token, { ...ping, params: { name: 'ping', arguments: args } }));
			expect(reply.result?.isError || reply.error?.code === -32602).toBe(true);
		}
		expectLogs(5);
	});

	it('keeps ordinary HTTP routing outside the exact MCP path', async () => {
		expect((await post(undefined, ping, config, origin + '/mcp/')).status).toBe(405);
		expect((await worker.fetch(new Request(origin + '/history'), config)).status).toBe(200);
		expect((await worker.fetch(new Request(config.MCP_RESOURCE_METADATA_URL!), config)).status).toBe(404);
		expect(log).not.toHaveBeenCalled();
	});
});
