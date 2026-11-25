import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { Bridge, cliRunner, CONFIRMATION } from './bridge.mjs';
import { uploadMedia } from './upload.mjs';

const dir = process.env.LIBTV_MCP_DATA_DIR ?? join(homedir(), '.local', 'share', 'libtv-chatgpt-mcp');
const bin = process.env.LIBTV_MCP_BIN ?? join(homedir(), '.libtv', process.platform === 'win32' ? 'libtv.exe' : 'libtv');
const bridge = new Bridge({ dir, run: cliRunner(bin, join(dir, 'cwd')), allowPaid: process.env.LIBTV_MCP_ALLOW_PAID === '1', requireConfirmation: process.env.LIBTV_MCP_REQUIRE_CONFIRMATION !== '0' });
await bridge.init();
const server = new McpServer({ name: 'libtv-chatgpt', version: '0.3.0' }, { instructions:
  '图片可以直接调用 generate_media，无需额外确认。视频默认只调用 prepare_generation 准备画布，展示完整提示词、全部媒体绑定、模型、时长、画幅、480p和指纹，等待用户审阅；仅获当前节点明确代提交授权后才可调用 submit_generation 并提供确认字符串，禁止自行代填用户授权。环境变量不能取消视频审核。参考媒体必须是真实节点ID。requestId必须复用；失败不得自动重试付费。unknown只读核实，不得重提；cli_finished不等于视觉验收。' });
const project = z.string().regex(/^[a-fA-F0-9-]{32,36}$/).describe('LibTV canvas UUID, not workspace ID');
const node = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{1,127}$/).describe('Exact existing LibTV node ID, e.g. i-abc123 or v-abc123; not a canvas UUID');
const text = z.string().min(1).max(120).refine(v => !v.startsWith('-') && !v.includes('\0'), 'Invalid CLI value');
const annotations = readOnlyHint => ({ readOnlyHint, destructiveHint: false, openWorldHint: true, idempotentHint: readOnlyHint });
function register(name, description, inputSchema, readOnly, handler, meta = {}) {
  server.registerTool(name, { description, inputSchema, _meta: meta, annotations: annotations(readOnly) }, async input => {
    try {
      const value = await handler(input);
      return { content: [{ type: 'text', text: JSON.stringify(value) }], structuredContent: { result: value } };
    } catch (error) {
      return { isError: true, content: [{ type: 'text', text: error.message }] };
    }
  });
}
register('connection_status', 'Use this to verify LibTV login and whether paid generation is enabled. Does not generate.', {}, true, () => bridge.account());
register('list_models', 'Use this to find current image/video model names. Use exact modelName in subsequent tools.', { type: z.enum(['image', 'video']), query: text.optional() }, true, a => bridge.models(a.type, a.query));
register('get_model', 'Read current official model schema before selecting mode, duration, ratio and resolution.', { model: text }, true, a => bridge.run(['model', a.model]));
register('list_canvases', 'Find existing LibTV canvases. Returns canvas UUIDs; no current canvas binding is changed.', { page: z.number().int().min(1).max(100).default(1) }, true, a => bridge.projects(a.page));
register('list_nodes', 'List node IDs in the specified LibTV canvas.', { project }, true, a => bridge.run(['node', 'list', '-p', a.project]));
register('read_node', 'Read an existing node including output media URLs. Use to reconcile an unknown job; never resubmit automatically.', { project, node }, true, a => bridge.node(a.project, a.node));
register('upload_media', 'Upload a user-provided chat image or video into a LibTV canvas as a resource node; no paid generation. REQUIRED before using chat attachments as references. Pass the actual ChatGPT file object, not /mnt/data or a Mac path. Supports PNG/JPEG/WebP/GIF and MP4/MOV/WebM up to 100 MB. On success use returned node in generation references. Same file_id and canvas deduplicate; unknown requires reading the named node, never automatic re-upload.', {
  project,
  file: z.object({ download_url: z.string().max(16384), file_id: z.string().min(1).max(1024), mime_type: z.string().optional(), file_name: z.string().optional() }).strict()
}, false, a => uploadMedia(bridge,a), { 'openai/fileParams': ['file'] });
const generationSchema = {
  project, type: z.enum(['image', 'video']), model: text,
  prompt: z.string().min(1).max(30000).refine(v => !v.includes('\0')),
  ratio: text.optional(), resolution: text.optional().describe('BRIDGE LIMIT: videos MUST use 480p regardless of model default. Images use quality when available.'), quality: text.optional().describe('Image quality, e.g. 1K or 2K; read get_model first'), duration: z.number().int().min(1).max(30).optional(),
  modeType: z.string().regex(/^[A-Za-z0-9]+$/).optional(), references: z.array(node).max(15).default([])
};
register('prepare_generation', 'Prepare and read back a node without generating. Required for video: show the complete preview to the user and wait for explicit current-node approval.', generationSchema, false, a => bridge.prepare(a));
register('generate_media', 'Generate one IMAGE without additional confirmation. Videos are blocked: use prepare_generation and obtain explicit approval of the exact node fingerprint. PAID ACTION. Reuse requestId; never automatically retry paid failures.', {
  ...generationSchema, requestId: z.string().uuid().describe('Stable idempotency ID for this user request. Reuse on every retry.')
}, false, a => bridge.generate(a));
register('submit_generation', 'Submit a prepared node ONCE. Video requires the user to review the full preview and explicitly approve this exact fingerprint; only then pass confirmation. Images need no additional confirmation. Never fabricate approval or retry paid failures.', {
  previewId: z.string().uuid(), fingerprint: z.string().regex(/^[a-f0-9]{64}$/), confirmation: z.literal(CONFIRMATION).optional()
}, false, a => bridge.submit(a));
register('get_job', 'Wait up to 25 seconds for the existing local worker and read its result. cli_finished means CLI exited and node was read back; inspect result for success and visually review. unknown must be reconciled using read_node, never resubmitted.', { id: z.string().uuid() }, true, a => bridge.waitJob(a.id, 25000));
await server.connect(new StdioServerTransport());
