/** The part of the VS Code editor needed to compare and edit files, with the colors chosen in the settings. */
import * as monaco from 'monaco-editor/editor/editor.api.js';
import 'monaco-editor/basic-languages/monaco.contribution.js';
import 'monaco-editor/features/bracketMatching/register.js';
import 'monaco-editor/features/clipboard/register.js';
import 'monaco-editor/features/codeEditor/register.js';
import 'monaco-editor/features/codicon/register.js';
import 'monaco-editor/features/comment/register.js';
import 'monaco-editor/features/diffEditor/register.js';
import 'monaco-editor/features/find/register.js';
import 'monaco-editor/features/folding/register.js';
import 'monaco-editor/features/indentation/register.js';
import 'monaco-editor/features/linesOperations/register.js';
import 'monaco-editor/features/multicursor/register.js';
import 'monaco-editor/features/wordOperations/register.js';
// `features/suggest` only brings the inline suggestions, not the list.
import 'monaco-editor/editor/contrib/suggest/browser/suggestController.js';
import EditorWorker from 'monaco-editor/editor/editor.worker.js?worker';
import { CODE_THEMES, type Part } from './code-themes';
import { token } from './theme';

self.MonacoEnvironment = { getWorker: () => new EditorWorker() };

/** File types without their own grammar here. */
const SIMILAR: Record<string, string> = { json: 'javascript', jsonc: 'javascript', svelte: 'html', vue: 'html', mod: 'go', toml: 'ini', env: 'ini', zsh: 'shell' };

export function languageOf(path: string): string | undefined {
  const name = path.split('/').pop()!.toLowerCase();
  const extension = name.split('.').pop()!;
  if (SIMILAR[extension]) return SIMILAR[extension];
  return monaco.languages.getLanguages().find((l) => l.filenames?.some((f) => f.toLowerCase() === name) || l.extensions?.some((e) => name.endsWith(e)))?.id;
}

/** Colors every editor. `id` is one of `CODE_THEMES`, or Ayu, which follows the app. */
export function applyTheme(id: string) {
  const theme = CODE_THEMES[id];
  const mode = theme?.mode ?? document.documentElement.dataset.theme;
  const c = (name: string) => theme?.colors[name as Part] ?? token(name);
  const rule = (scope: string, color: string, fontStyle?: string) => ({ token: scope, foreground: c(color).slice(1), fontStyle });
  monaco.editor.defineTheme('chosen', {
    base: mode === 'light' ? 'vs' : 'vs-dark',
    inherit: true,
    rules: [
      rule('', 'ink'),
      rule('comment', 'comment', 'italic'),
      rule('keyword', 'keyword'),
      rule('string', 'string'),
      rule('string.key', 'tag'),
      rule('number', 'constant'),
      rule('regexp', 'tag'),
      rule('type', 'type'),
      rule('tag', 'tag'),
      rule('attribute.name', 'function'),
      rule('attribute.value', 'string'),
      rule('annotation', 'function'),
      rule('delimiter', 'muted'),
    ],
    colors: {
      'editor.background': c('bg'),
      'editor.foreground': c('ink'),
      'editorLineNumber.foreground': c('muted'),
      'editorLineNumber.activeForeground': c('ink'),
      'editor.selectionBackground': c('selection'),
      'editorWidget.background': c('raised'),
      'editorWidget.border': c('line'),
      'editorSuggestWidget.selectedBackground': c('selection'),
      'editorSuggestWidget.highlightForeground': c(theme ? 'accent' : 'accent-ink'),
      'editorSuggestWidget.focusHighlightForeground': c(theme ? 'accent' : 'accent-ink'),
      'editorCursor.foreground': c('accent'),
      'editor.lineHighlightBackground': c(theme ? 'raised' : 'panel'),
      'input.background': c('bg'),
      'focusBorder': c('accent'),
      'diffEditor.insertedLineBackground': c('added-bg'),
      'diffEditor.removedLineBackground': c('removed-bg'),
      'diffEditor.insertedTextBackground': c('added-word'),
      'diffEditor.removedTextBackground': c('removed-word'),
      'diffEditor.diagonalFill': c('line'),
      'diffEditor.border': c('line'),
      'editorOverviewRuler.border': c('bg'),
      'scrollbar.shadow': '#00000000',
    },
  });
  monaco.editor.setTheme('chosen');
}

export { monaco };
