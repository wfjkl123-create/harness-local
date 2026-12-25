import '../helpers/clean-temp.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { LibTvImageContextAdapter, runLibTvImageCommand } from '../../src/adapters/libtv-image-context-adapter.js';
import { NO_SHEBANG } from '../helpers/platform.js';

test('only diagnosed read timeouts receive one bounded retry; generation and uploads never retry', async () => {
  const calls = [];
  const adapter = new LibTvImageContextAdapter({ runner: async (args, options) => {
    calls.push({ args, options });
    if (calls.length === 1) throw new Error('UND_ERR_CONNECT_TIMEOUT');
    return { ok: true };
  } });
  await adapter.inspect({ canvasUuid: 'canvas', nodeId: 'node' });
  assert.equal(calls.length, 2); assert.equal(calls[0].options.readTimeoutMs, 30000);
  for (const operation of [a=>a.run({ canvasUuid:'canvas',nodeId:'node' }),a=>a.upload({canvasUuid:'canvas',name:'source',path:'source.png'})]) {
    let attempts = 0;
    const a = new LibTvImageContextAdapter({ runner: async () => { attempts++; throw new Error('UND_ERR_CONNECT_TIMEOUT'); } });
    await assert.rejects(operation(a), /CONNECT_TIMEOUT/); assert.equal(attempts, 1);
  }
});

test('CLI preparation selects image2image with references and never includes --run', async () => {
  let command;
  const a=new LibTvImageContextAdapter({runner:async args=>{command=args;return{};}});
  await a.create({canvasUuid:'canvas',name:'candidate',model:'Seedream 5.0 Pro',prompt:'成年人物',inputs:['i-source'],ratio:'4:3',quality:'2K',count:1});
  assert.ok(command.includes('modeType=image2image')); assert.ok(!command.includes('--run'));
});

test('read timeout can stop only a read subprocess and cannot terminate --run', { skip: NO_SHEBANG }, async () => {
  const dir=await mkdtemp(join(tmpdir(),'libtv-read-timeout-'));
  const binary=join(dir,'mock-cli');
  await writeFile(binary,`#!${process.execPath}\nsetTimeout(()=>{process.stdout.write('{"ok":true}');},400);\n`,{mode:0o700});
  await assert.rejects(runLibTvImageCommand(['node','n','-p','canvas'],{binary,readTimeoutMs:50}),/READ_TIMEOUT/);
  const value=await runLibTvImageCommand(['node','n','-p','canvas','--run'],{binary,readTimeoutMs:50});
  assert.equal(value.ok,true);
});

test('official download plain-text stdout is accepted only after a successful CLI exit',{ skip: NO_SHEBANG },async()=>{
  const dir=await mkdtemp(join(tmpdir(),'libtv-download-output-')),binary=join(dir,'mock-cli');
  await writeFile(binary,`#!${process.execPath}\nprocess.stdout.write('Downloaded original image to local file.');\n`,{mode:0o700});
  const r=await runLibTvImageCommand(['download','-n','node','-p','canvas'],{binary});
  assert.equal(r.downloadCommandCompleted,true);assert.ok(r.stdoutBytes>0);
  await assert.rejects(runLibTvImageCommand(['node','node','-p','canvas'],{binary}),/non-JSON/);
});
