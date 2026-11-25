import { constants } from 'node:fs';
import { copyFile, link } from 'node:fs/promises';
import { sha256File } from './checksum.js';
import { assertWritablePath } from './path-guard.js';

export async function publishFileExclusive(source, destination, operations = { link, copyFile, sha256File }) {
  assertWritablePath(destination);
  try {
    await operations.link(source, destination);
  } catch (error) {
    if (!['ENOTSUP', 'EPERM', 'EXDEV'].includes(error.code)) throw error;
    await operations.copyFile(source, destination, constants.COPYFILE_EXCL);
  }
  if (await operations.sha256File(source) !== await operations.sha256File(destination)) {
    throw new Error('published file checksum mismatch');
  }
}
