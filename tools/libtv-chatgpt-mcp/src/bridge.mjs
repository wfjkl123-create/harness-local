import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile, rename, open, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { randomUUID, createHash } from 'node:crypto';

export const CONFIRMATION = '我已审阅完整提示词、全部媒体绑定、模型、时长、画幅和分辨率，批准提交此节点一次';
const stable = value => Array.isArray(value) ? value.map(stable) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(k => [k, stable(value[k])])) : value;
export const hash = value => createHash('sha256').update(JSON.stringify(stable(value))).digest('hex');
export function cliRunner(bin, cwd) {
  return (args) => new Promise((resolve, reject) => {
    // No shell, no inherited stdin, no raw stderr in MCP responses. CLI owns polling.
    const child = spawn(bin, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'], shell: false });
    let stdout = '', exceeded = false;
    child.stdout.on('data', bytes => {
      if (stdout.length + bytes.length < 16 * 1024 * 1024) stdout += bytes;
      else exceeded = true;
    });
    child.stderr.resume();
    child.on('error', () => reject(new Error('LIBTV_START_FAILED: check executable and local login.')));
    child.on('close', code => {
      if (code !== 0) return reject(new Error(`LIBTV_EXIT_${code}: inspect node in LibTV; never automatically retry generation.`));
      if (exceeded) return reject(new Error('LIBTV_OUTPUT_TOO_LARGE'));
      try { resolve(JSON.parse(stdout)); }
      catch { reject(new Error('LIBTV_INVALID_JSON: execution outcome may be unknown; do not resubmit.')); }
    });
  });
}
export class Bridge {
  constructor({ run, dir, allowPaid = false, requireConfirmation = true }) {
    this.run = run; this.dir = dir; this.allowPaid = allowPaid; this.requireConfirmation = requireConfirmation; this.active = new Set(); this.workers = new Map();
  }
  async init() {
    for (const sub of ['', 'previews', 'jobs', 'claims', 'requests', 'cwd']) await mkdir(join(this.dir, sub), { recursive: true, mode: 0o700 });
  }
  async save(kind, id, data) {
    const file = join(this.dir, kind, `${id}.json`), temp = `${file}.${randomUUID()}.tmp`;
    await writeFile(temp, JSON.stringify(data, null, 2), { mode: 0o600 });
    // Windows refuses to replace a file another handle is reading (EPERM/EACCES/EBUSY);
    // retry briefly so a status poll cannot make the job record silently stay "running".
    for (let attempt = 0; ; attempt += 1) {
      try { await rename(temp, file); return; }
      catch (error) {
        if (process.platform !== 'win32' || !['EPERM', 'EACCES', 'EBUSY'].includes(error.code) || attempt >= 50) throw error;
        await new Promise(resolve => setTimeout(resolve, 10 + attempt * 5));
      }
    }
  }
  async load(kind, id) {
    if (!/^[a-f0-9-]{36}$/.test(id)) throw new Error('INVALID_LOCAL_ID');
    try { return JSON.parse(await readFile(join(this.dir, kind, `${id}.json`), 'utf8')); }
    catch { throw new Error('LOCAL_RECORD_NOT_FOUND'); }
  }
  async models(type, query = '') {
    const result = await this.run(['model', 'search', '-t', type, ...(query ? [query] : [])]);
    return { models: (result.matches ?? []).map(({ modelKey, modelName, description }) => ({ modelKey, modelName, description })) };
  }
  async account() {
    const result = await this.run(['account', 'list']);
    return { accounts: (result.accounts ?? []).map(a => ({ name: a.accountName, active: a.isActive, type: a.accountType })), paidEnabled: this.allowPaid, requiresConfirmation: true, confirmationPolicy: { video: true, image: false } };
  }
  async projects(page = 1) {
    const result = await this.run(['project', 'list', '--page', String(page), '--page-size', '20']);
    return { total: result.total, projects: (result.projectMetaList ?? []).map(p => ({ id: p.uuid, name: p.name })) };
  }
  async node(project, node) { return this.run(['node', node, '-p', project]); }
  async snapshot(project, node) {
    const result = await this.node(project, node);
    if (!result.nodeKey || !result.data?.params) throw new Error('NOT_A_GENERATOR_NODE');
    const params = result.data.params;
    const mediaIds = [...new Set(['imageList', 'videoList', 'audioList', 'textList', 'mixedList']
      .flatMap(k => (params[k] ?? []).map(m => m.nodeId).filter(Boolean)))];
    const media = [];
    for (const id of mediaIds) {
      const source = await this.node(project, id);
      const d = source.data ?? {};
      media.push({ id, name: source.name, type: source.nodeType, url: d.url ?? [], content: d.content,
        resourceMeta: d.resourceMeta, params: d.params, taskInfo: d.taskInfo });
    }
    return { project, node: result.nodeKey, type: result.nodeType, name: result.name, params, media };
  }
  async prepare(input) {
    const { project, type, model, prompt, ratio, resolution, quality, duration, modeType, references = [] } = input;
    const modelList = await this.models(type);
    if (!modelList.models.some(m => m.modelName === model)) throw new Error('MODEL_NAME_NOT_IN_CURRENT_CATALOG');
    const detail = await this.run(['model', model]);
    if (detail.modality !== type) throw new Error('MODEL_MODALITY_MISMATCH');
    const props = detail.schema?.properties ?? {};
    const values = { ratio, resolution: resolution ?? (type === 'video' ? '480p' : undefined), quality, duration };
    // Official image schemas use quality for pixel size (e.g. Seedream 1K/2K).
    if (type === 'image' && props.quality && !props.resolution) {
      if (quality && resolution && quality !== resolution) throw new Error('CONFLICTING_IMAGE_QUALITY');
      values.quality = quality ?? resolution ?? props.quality.default;
      delete values.resolution;
    }
    if (type === 'video' && (!duration || !ratio)) throw new Error('VIDEO_REQUIRES_DURATION_AND_RATIO');
    // This first release only submits 480p videos. Higher resolution needs a separate scoped change.
    if (type === 'video' && values.resolution !== '480p') throw new Error('VIDEO_REQUIRES_480P');
    for (const [key, value] of Object.entries(values)) {
      if (value === undefined) continue;
      const prop = props[key];
      if (!prop) throw new Error(`UNSUPPORTED_SETTING_${key}`);
      const options = prop.enum?.map(v => typeof v === 'object' ? v.value : v);
      if (options && !options.includes(value)) throw new Error(`INVALID_SETTING_${key}`);
      if (typeof value === 'number' && (value < prop.min || value > prop.max || (prop.step && (value - (prop.min ?? 0)) % prop.step !== 0))) throw new Error(`INVALID_SETTING_${key}`);
    }
    // Resolve all references before mutating a canvas.
    for (const id of references) {
      const ref = await this.node(project, id);
      if (!['image', 'video', 'audio'].includes(ref.nodeType) || !ref.data?.url?.length) throw new Error('REFERENCE_HAS_NO_MEDIA_RESULT');
    }
    const id = randomUUID(), name = `ChatGPT-${type}-${id}`;
    const args = ['node', 'create', name, '-p', project, '-t', type, '-s', `model=${model}`, '-s', 'count=1', '--prompt', prompt];
    if (modeType) args.push('-s', `modeType=${modeType}`);
    const settings = Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));
    if (Object.keys(settings).length) args.push('-s', `settings=${JSON.stringify(settings)}`);
    for (const ref of references) args.push('--left', ref);
    // Never combine creation and --run. Read the actual persisted node back first.
    await this.run(args);
    const snapshot = await this.snapshot(project, name);
    if (snapshot.type !== type || snapshot.params.count !== 1 || snapshot.params.model !== model) throw new Error('PERSISTED_NODE_MISMATCH');
    if (modeType && snapshot.params.modeType !== modeType) throw new Error('PERSISTED_MODE_MISMATCH');
    if (!prompt.includes('{{Node ') && snapshot.params.prompt !== prompt) throw new Error('PERSISTED_PROMPT_MISMATCH');
    for (const [key, value] of Object.entries(values)) if (value !== undefined && snapshot.params.settings?.[key] !== value) throw new Error('PERSISTED_SETTINGS_MISMATCH');
    const actualRefs = snapshot.media.map(m => m.id).sort();
    if (JSON.stringify(actualRefs) !== JSON.stringify([...new Set(references)].sort())) throw new Error('PERSISTED_MEDIA_MISMATCH');
    const preview = { id, fingerprint: hash(snapshot), createdAt: Date.now(), snapshot, confirmation: CONFIRMATION, paidEnabled: this.allowPaid };
    await this.save('previews', id, preview);
    return preview;
  }
  async submit({ previewId, fingerprint, confirmation }) {
    if (!this.allowPaid) throw new Error('PAID_DISABLED: bridge connection testing only; no paid generation is enabled.');
    const preview = await this.load('previews', previewId);
    if (preview.snapshot.type === 'video' && confirmation !== CONFIRMATION) throw new Error('EXPLICIT_CURRENT_NODE_CONFIRMATION_REQUIRED');
    if (fingerprint !== preview.fingerprint) throw new Error('FINGERPRINT_MISMATCH');
    if (Date.now() - preview.createdAt > 30 * 60 * 1000) throw new Error('PREVIEW_EXPIRED');
    if (this.active.size) throw new Error('ONE_GENERATION_AT_A_TIME');
    // A durable global lock also blocks another server process or an unknown prior run.
    let globalLock;
    try { globalLock = await open(join(this.dir, 'generation.lock'), 'wx', 0o600); }
    catch { throw new Error('GENERATION_LOCKED: previous run active or un-reconciled; do not retry.'); }
    await globalLock.writeFile(JSON.stringify({ previewId, claimedAt: Date.now() })); await globalLock.close();
    // Exclusive disk claim before awaits: repeated calls/restarts cannot charge twice.
    let claim;
    try { claim = await open(join(this.dir, 'claims', `${previewId}.json`), 'wx', 0o600); }
    catch { await unlink(join(this.dir, 'generation.lock')); return this.job(previewId); }
    this.active.add(previewId);
    await claim.writeFile(JSON.stringify({ previewId, claimedAt: Date.now() })); await claim.close();
    const job = { id: previewId, project: preview.snapshot.project, node: preview.snapshot.node, fingerprint, status: 'checking', createdAt: Date.now() };
    await this.save('jobs', job.id, job);
    try {
      const current = await this.snapshot(job.project, job.node);
      if (hash(current) !== fingerprint) throw new Error('NODE_OR_MEDIA_CHANGED: new preview and approval required.');
      if (current.type === 'video' && current.params.settings?.resolution !== '480p') throw new Error('VIDEO_REQUIRES_480P');
      job.status = 'running'; await this.save('jobs', job.id, job);
      // Supervised promise waits for the CLI terminal result. MCP returns a local job ID;
      // status calls only read this ledger, never duplicate LibTV's internal polling.
      const worker = this.finish(job).catch(() => {}).finally(() => { this.active.delete(job.id); this.workers.delete(job.id); });
      this.workers.set(job.id, worker);
      return { id: job.id, status: 'running', submitted: 'pending_cli_result' };
    } catch (error) {
      job.status = 'blocked'; job.error = error.message; await this.save('jobs', job.id, job);
      this.active.delete(job.id); await unlink(join(this.dir, 'generation.lock')); throw error;
    }
  }
  async generate({ requestId, ...input }) {
    if (!this.allowPaid) throw new Error('PAID_DISABLED');
    if (input.type !== 'image') throw new Error('DIRECT_VIDEO_GENERATION_DISABLED: prepare and obtain explicit current-node confirmation');
    if (!/^[a-f0-9-]{36}$/.test(requestId)) throw new Error('INVALID_REQUEST_ID');
    const inputHash = hash(input), file = join(this.dir, 'requests', `${requestId}.json`);
    let claim;
    try { claim = await open(file, 'wx', 0o600); }
    catch (error) {
      if (error.code !== 'EEXIST') throw error;
      let prior;
      try { prior = await this.load('requests', requestId); }
      catch { return { requestId, status: 'needs_reconciliation', retry: false }; }
      if (prior.inputHash !== inputHash) throw new Error('REQUEST_ID_REUSED_WITH_CHANGED_INPUT');
      if (!prior.previewId) return { requestId, status: 'needs_reconciliation', error: prior.error, retry: false };
      // Never create or submit a second node for a replayed request.
      try { return await this.waitJob(prior.previewId); }
      catch { return { requestId, previewId: prior.previewId, status: 'needs_reconciliation', retry: false }; }
    }
    await claim.writeFile(JSON.stringify({ requestId, inputHash, status: 'preparing' })); await claim.close();
    let preview;
    try {
      preview = await this.prepare(input);
      await this.save('requests', requestId, { requestId, inputHash, previewId: preview.id, status: 'prepared' });
      await this.submit({ previewId: preview.id, fingerprint: preview.fingerprint });
      return await this.waitJob(preview.id);
    } catch (error) {
      await this.save('requests', requestId, { requestId, inputHash, previewId: preview?.id, status: 'blocked', error: error.message });
      throw error;
    }
  }
  async waitJob(id, waitMs = 45000) {
    const worker = this.workers.get(id);
    if (worker) {
      let timer;
      await Promise.race([worker, new Promise(resolve => { timer = setTimeout(resolve, waitMs); })]);
      clearTimeout(timer);
    }
    return this.job(id);
  }
  async finish(job) {
    try {
      job.cliResult = await this.run(['node', job.node, '-p', job.project, '--run']);
      job.readback = await this.node(job.project, job.node);
      job.status = 'cli_finished'; // A zero exit is not visual acceptance or proof of successful media.
    } catch (error) { job.status = 'unknown'; job.error = error.message; }
    job.finishedAt = Date.now(); await this.save('jobs', job.id, job);
    // Unknown outcomes retain the lock across restarts for read-only reconciliation.
    if (job.status === 'cli_finished') await unlink(join(this.dir, 'generation.lock'));
  }
  async job(id) {
    const job = await this.load('jobs', id);
    if (['checking', 'running'].includes(job.status) && !this.active.has(id)) {
      return { ...job, status: 'unknown', reason: 'Service restarted or worker outcome unavailable. Read the LibTV node; do not resubmit.' };
    }
    return job;
  }
}
