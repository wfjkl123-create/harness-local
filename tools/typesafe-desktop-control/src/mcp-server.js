#!/usr/bin/env node
import { doctor, executePlan, runCommand } from './controller.js';
import { loadWorkspaceEnv } from './env.js';

const env = loadWorkspaceEnv();
let buffer = '';

const TOOLS = [
  {
    name: 'desktop_observe',
    description: 'Read the current macOS desktop state and safety configuration. This does not change computer state.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false }
  },
  {
    name: 'desktop_command',
    description: 'Use TypeSafe to route a natural-language request to one low-risk desktop action, a visual-controller handoff, or a high-risk block. Set execute=true only when the user explicitly asked to perform the action. Sending, publishing, deleting, paying, installing, settings, credentials, and arbitrary shell commands are never auto-executed.',
    inputSchema: {
      type: 'object',
      required: ['request'],
      properties: {
        request: { type: 'string', minLength: 1, maxLength: 16000 },
        execute: { type: 'boolean', default: false }
      },
      additionalProperties: false
    }
  },
  {
    name: 'desktop_execute_plan',
    description: 'Execute an already-reviewed structured plan through the deterministic safety policy. Only the low-risk allowlist can run.',
    inputSchema: {
      type: 'object',
      required: ['plan'],
      properties: {
        plan: {
          type: 'object',
          required: ['action'],
          properties: {
            action: { enum: ['observe', 'list_windows', 'open_app', 'focus_window', 'open_url', 'open_path', 'reveal_path'] },
            target: { type: ['string', 'object', 'null'] },
            ready: { type: 'boolean' },
            confidence: { type: 'number', minimum: 0, maximum: 1 },
            reason: { type: 'string' }
          },
          additionalProperties: true
        }
      },
      additionalProperties: false
    }
  }
];

function content(value, isError = false) {
  return { content: [{ type: 'text', text: JSON.stringify(value, null, 2) }], isError };
}

async function handle(message) {
  if (message.method === 'initialize') {
    return {
      protocolVersion: message.params?.protocolVersion ?? '2024-11-05',
      capabilities: { tools: {} },
      serverInfo: { name: 'typesafe-desktop-control', version: '0.1.0' }
    };
  }
  if (message.method === 'ping') return {};
  if (message.method === 'tools/list') return { tools: TOOLS };
  if (message.method === 'tools/call') {
    const { name, arguments: args = {} } = message.params ?? {};
    if (name === 'desktop_observe') return content(await doctor({ env }));
    if (name === 'desktop_command') return content(await runCommand(args.request, { execute: args.execute === true, env }));
    if (name === 'desktop_execute_plan') return content(await executePlan(args.plan));
    throw new Error(`Unknown tool: ${name}`);
  }
  if (message.method?.startsWith('notifications/')) return undefined;
  throw new Error(`Method not found: ${message.method}`);
}

function send(message) {
  process.stdout.write(`${JSON.stringify(message)}\n`);
}

async function dispatch(message) {
  if (message.id === undefined) {
    await handle(message);
    return;
  }
  try {
    send({ jsonrpc: '2.0', id: message.id, result: await handle(message) });
  } catch (error) {
    send({ jsonrpc: '2.0', id: message.id, error: { code: -32000, message: error.message } });
  }
}

function drain() {
  while (buffer.includes('\n')) {
    const index = buffer.indexOf('\n');
    const line = buffer.slice(0, index).trim();
    buffer = buffer.slice(index + 1);
    if (line) void dispatch(JSON.parse(line));
  }
}

process.stdin.on('data', chunk => {
  buffer += chunk.toString('utf8');
  drain();
});
process.stdin.resume();
