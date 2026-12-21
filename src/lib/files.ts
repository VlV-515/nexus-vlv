/** How a changed file is shown in a list. */
import type { FileKind } from './types';

export const LETTER: Record<FileKind, string> = { modified: 'M', added: 'A', deleted: 'D', renamed: 'R', copied: 'C', type: 'T', untracked: 'U', conflict: '!' };

/** Long lists are drawn in steps of this size. */
export const STEP = 200;

/** `[name, folder]` of a path. */
export function splitPath(path: string): [string, string] {
  const cut = path.lastIndexOf('/') + 1;
  return [path.slice(cut), path.slice(0, Math.max(0, cut - 1))];
}
