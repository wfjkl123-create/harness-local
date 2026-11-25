import { homedir } from 'node:os';
import { join } from 'node:path';

// Resolved per machine: on the owner's Mac this is exactly
// /Users/wangfan/.codex/skills/seedance2-prompt-skill; on Windows it is
// C:\Users\<user>\.codex\skills\seedance2-prompt-skill.
// Kept in config/ so domain/ stays free of side-effect builtins.
export const CANONICAL_PROMPT_SKILL_ROOT = join(homedir(), '.codex', 'skills', 'seedance2-prompt-skill');
