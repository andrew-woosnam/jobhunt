import { createMcpHandler, McpServer } from '@modelcontextprotocol/server';
import { z } from 'zod';
import { checkMcpAccess } from './mcp-access';

const nonce = z.string().min(1).max(128);
const handler = createMcpHandler(
	() => {
		const server = new McpServer({ name: 'jobhunt', version: '1.0.0' });
		server.registerTool(
			'ping',
			{
				description: 'Check Jobhunt connectivity by echoing a non-sensitive nonce.',
				inputSchema: z.strictObject({ nonce }),
				outputSchema: z.object({ status: z.literal('ok'), nonce, request_id: z.uuid(), server_time: z.iso.datetime() }),
				annotations: { readOnlyHint: true, openWorldHint: false },
				_meta: { securitySchemes: [{ type: 'oauth2', scopes: [] }] },
			},
			({ nonce }) => {
				const result = { status: 'ok' as const, nonce, request_id: crypto.randomUUID(), server_time: new Date().toISOString() };
				console.info({ tool: 'ping', request_id: result.request_id, outcome: result.status });
				return { structuredContent: result, content: [{ type: 'text', text: JSON.stringify(result) }] };
			},
		);
		return server;
	},
	{ maxRequestBodySize: 16 * 1024 },
);

// Identify shared module state and count MCP entries before any requests can interleave.
let isolateId: string | undefined;
let invocation = 0;

export async function handleMcp(request: Request, env: Env): Promise<Response> {
	isolateId ??= crypto.randomUUID();
	console.info({ event: 'mcp_request', isolate_id: isolateId, invocation: ++invocation });
	const denied = await checkMcpAccess(request, env);
	return denied ?? handler.fetch(request);
}
