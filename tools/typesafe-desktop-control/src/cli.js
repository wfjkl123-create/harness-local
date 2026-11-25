#!/usr/bin/env node
import { doctor, executePlan, runCommand } from './controller.js';
import { loadWorkspaceEnv } from './env.js';

function usage() {
  return `Usage:
  typesafe-desktop-control doctor
  typesafe-desktop-control command [--execute] <natural language request>
  typesafe-desktop-control execute '<plan JSON>'`;
}

async function main(argv) {
  const [command, ...rest] = argv;
  const env = loadWorkspaceEnv();
  if (command === 'doctor') return doctor({ env });
  if (command === 'command') {
    const execute = rest[0] === '--execute';
    const words = execute ? rest.slice(1) : rest;
    if (!words.length) throw new Error(usage());
    return runCommand(words.join(' '), { execute, env });
  }
  if (command === 'execute') {
    if (rest.length !== 1) throw new Error(usage());
    return executePlan(JSON.parse(rest[0]));
  }
  throw new Error(usage());
}

main(process.argv.slice(2)).then(
  result => process.stdout.write(`${JSON.stringify(result, null, 2)}\n`),
  error => {
    process.stderr.write(`${error.message}\n`);
    process.exitCode = 1;
  }
);
