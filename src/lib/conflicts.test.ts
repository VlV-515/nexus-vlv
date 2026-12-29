import { describe, expect, it } from 'vitest';
import { findConflicts, locate, resolution, type Choice } from './conflicts';

const TEXT = `a
<<<<<<< HEAD
one
=======
uno
dos
>>>>>>> side
b
<<<<<<< HEAD
||||||| 1234567
old
=======
new
>>>>>>> side`;
const lines = TEXT.split('\n');

/** Applies a resolution the way the editor does. */
function apply(text: string[], index: number, choice: Choice) {
  const { from, to, text: inserted } = resolution(text, findConflicts(text).blocks[index], choice);
  const offset = ([line, column]: [number, number]) => text.slice(0, line - 1).reduce((n, l) => n + l.length + 1, 0) + column - 1;
  const all = text.join('\n');
  return all.slice(0, offset(from)) + inserted + all.slice(offset(to));
}

describe('conflicts', () => {
  it('finds both sides, with or without the original', () => {
    const { blocks, broken } = findConflicts(lines);
    expect(broken).toBe(false);
    expect(blocks).toMatchObject([
      { start: 2, end: 7, middle: 4, separator: 4, current: ['one'], incoming: ['uno', 'dos'], names: { current: 'HEAD', incoming: 'side' } },
      { start: 9, end: 14, middle: 10, separator: 12, current: [], incoming: ['new'] },
    ]);
  });

  it('ignores what only looks like a marker, and notices broken ones', () => {
    expect(findConflicts(['Title', '=======', '<<<<<<<< x', '>>>>>>>y'])).toEqual({ blocks: [], broken: false });
    expect(findConflicts(['<<<<<<< HEAD', 'a', '======='])).toEqual({ blocks: [], broken: true });
    expect(findConflicts(['a', '>>>>>>> side'])).toEqual({ blocks: [], broken: true });
    const nested = findConflicts(['<<<<<<< HEAD', '<<<<<<< HEAD', 'a', '=======', 'b', '>>>>>>> side']);
    expect([nested.blocks.length, nested.broken]).toEqual([1, true]);
  });

  it('resolves without leaving extra lines', () => {
    const rest = lines.slice(7).join('\n');
    expect(apply(lines, 0, 'current')).toBe(`a\none\n${rest}`);
    expect(apply(lines, 0, 'incoming')).toBe(`a\nuno\ndos\n${rest}`);
    expect(apply(lines, 0, 'both')).toBe(`a\none\nuno\ndos\n${rest}`);
    expect(apply(lines, 1, 'current')).toBe(lines.slice(0, 8).join('\n'));
    expect(apply(lines, 1, 'both')).toBe([...lines.slice(0, 8), 'new'].join('\n'));
    const middle = ['a', '<<<<<<< HEAD', '=======', 'x', '>>>>>>> side', 'b'];
    expect(apply(middle, 0, 'current')).toBe('a\nb');
    expect(apply(middle.slice(1, 5), 0, 'current')).toBe('');
  });

  it('finds each conflict in a version, also among equal lines', () => {
    const merged = ['added by the other side', 'f1 {', '}', 'f2 {', '<<<<<<< HEAD', '}', '=======', '  x', '}', '>>>>>>> side', 'end', '<<<<<<< HEAD', '=======', 'tail', '>>>>>>> side'];
    const { blocks } = findConflicts(merged);
    expect(locate(['f1 {', '}', 'f2 {', '}', 'end'], merged, blocks, 'current')).toEqual([{ line: 4, count: 1 }, { line: 6, count: 0 }]);
    expect(locate(['added by the other side', 'f1 {', '}', 'f2 {', '  x', '}', 'end', 'tail'], merged, blocks, 'incoming')).toEqual([{ line: 5, count: 2 }, { line: 8, count: 1 }]);
    expect(locate(['nothing'], merged, blocks, 'incoming')).toEqual([null, null]);
  });
});
