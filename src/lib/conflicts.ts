/** Pure rules for the conflicts that Git leaves written inside a file. */

export type Side = 'current' | 'incoming';
export type Choice = Side | 'both';

export interface Block {
  /** Lines of the markers that open and close it, counting from 1. */
  start: number;
  end: number;
  /** Line that closes the current side: `|||||||` when Git also wrote the original, or `=======`. */
  middle: number;
  separator: number;
  current: string[];
  incoming: string[];
  /** What Git wrote next to the markers, such as a branch. */
  names: Record<Side, string>;
}

const marker = (line: string, sign: string) => line.startsWith(sign.repeat(7)) && (line.length === 7 || line[7] === ' ');

/** Conflicts of a text. `broken` says that there are markers that form none. */
export function findConflicts(lines: string[]): { blocks: Block[]; broken: boolean } {
  const blocks: Block[] = [];
  let broken = false;
  let start = 0;
  let base = 0;
  let separator = 0;
  lines.forEach((line, i) => {
    const at = i + 1;
    if (marker(line, '<')) {
      broken ||= !!start;
      [start, base, separator] = [at, 0, 0];
    } else if (marker(line, '>')) {
      if (separator) {
        const middle = base || separator;
        blocks.push({
          start,
          end: at,
          middle,
          separator,
          current: lines.slice(start, middle - 1),
          incoming: lines.slice(separator, i),
          names: { current: lines[start - 1].slice(8), incoming: line.slice(8) },
        });
      } else broken = true;
      [start, base, separator] = [0, 0, 0];
    } else if (start && !separator) {
      if (line === '=======') separator = at;
      else if (!base && marker(line, '|')) base = at;
    }
  });
  return { blocks, broken: broken || !!start };
}

export const chosen = (block: Block, choice: Choice) => (choice === 'both' ? [...block.current, ...block.incoming] : block[choice]);

/** Replacement that resolves a conflict, as line and column of both ends. */
export function resolution(lines: string[], block: Block, choice: Choice): { from: [number, number]; to: [number, number]; text: string } {
  const text = chosen(block, choice);
  const last = (line: number): [number, number] => [line, lines[line - 1].length + 1];
  if (text.length) return { from: [block.start, 1], to: last(block.end), text: text.join('\n') };
  // Nothing is left, not even an empty line.
  if (block.end < lines.length) return { from: [block.start, 1], to: [block.end + 1, 1], text: '' };
  return { from: block.start > 1 ? last(block.start - 1) : [1, 1], to: last(block.end), text: '' };
}

const CONTEXT = 8;

/**
 * Where each conflict is in the whole version of one side, or `null` when it is not found.
 * The file has more changes than the version, so the lines around decide between equal places.
 */
export function locate(version: string[], lines: string[], blocks: Block[], side: Side): ({ line: number; count: number } | null)[] {
  const merged: string[] = [];
  const places: number[] = [];
  let next = 0;
  for (const block of blocks) {
    merged.push(...lines.slice(next, block.start - 1));
    places.push(merged.length);
    merged.push(...block[side]);
    next = block.end;
  }
  merged.push(...lines.slice(next));

  let least = 0;
  let shift = 0;
  return blocks.map((block, i) => {
    const text = block[side];
    const place = places[i];
    let best: { at: number; score: number } | null = null;
    for (let at = least; at + text.length <= version.length; at++) {
      if (!text.every((line, k) => version[at + k] === line)) continue;
      let score = 0;
      for (let k = 1; k <= CONTEXT; k++) {
        // Outside of both texts counts as equal: it is the start or the end of the file.
        if (version[at - k] === merged[place - k]) score++;
        if (version[at + text.length + k - 1] === merged[place + text.length + k - 1]) score++;
      }
      const far = (found: number) => Math.abs(found - place - shift);
      if (!best || score > best.score || (score === best.score && far(at) < far(best.at))) best = { at, score };
    }
    if (!best) return null;
    least = best.at + text.length;
    shift = best.at - place;
    return { line: best.at + 1, count: text.length };
  });
}
