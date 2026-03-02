import { createHash } from 'crypto';

export const hashBufferSha256 = (buffer: Buffer): string => {
  return createHash('sha256').update(buffer).digest('hex');
};
