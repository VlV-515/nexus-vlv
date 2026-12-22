/** Colors of the code in the editor and in comparisons. Ayu follows the app; the others bring their own. */
import type { Mode } from './theme';

const PARTS = ['bg', 'ink', 'muted', 'raised', 'line', 'selection', 'accent', 'comment', 'keyword', 'string', 'constant', 'function', 'type', 'tag'] as const;
export type Part = (typeof PARTS)[number];

export interface CodeTheme {
  name: string;
  mode: Mode;
  colors: Record<Part, string>;
}

function palette(name: string, mode: Mode, colors: string): CodeTheme {
  const list = colors.split(' ');
  return { name, mode, colors: Object.fromEntries(PARTS.map((part, i) => [part, `#${list[i]}`])) as Record<Part, string> };
}

/** Palettes published by each theme, in the order of `PARTS`. */
export const CODE_THEMES: Record<string, CodeTheme> = {
  'dracula': palette('Dracula', 'dark', '282a36 f8f8f2 6272a4 21222c 44475a 44475a f8f8f2 6272a4 ff79c6 f1fa8c bd93f9 50fa7b 8be9fd ff79c6'),
  'shades-of-purple': palette('Shades of Purple', 'dark', '2d2b55 ffffff a599e9 1e1e3f 4d4a80 5c4a91 fad000 b362ff ff9d00 a5ff90 ff628c fad000 9effff 9effff'),
  'tokyo-night': palette('Tokyo Night', 'dark', '1a1b26 a9b1d6 565f89 16161e 292e42 283457 c0caf5 565f89 bb9af7 9ece6a ff9e64 7aa2f7 2ac3de f7768e'),
  'catppuccin': palette('Catppuccin Mocha', 'dark', '1e1e2e cdd6f4 7f849c 181825 313244 45475a f5e0dc 9399b2 cba6f7 a6e3a1 fab387 89b4fa f9e2af 89b4fa'),
  'one-dark': palette('One Dark', 'dark', '282c34 abb2bf 636d83 21252b 3b4048 3e4451 528bff 7f848e c678dd 98c379 d19a66 61afef e5c07b e06c75'),
  'monokai': palette('Monokai', 'dark', '272822 f8f8f2 90908a 1e1f1c 414339 49483e f8f8f0 88846f f92672 e6db74 ae81ff a6e22e 66d9ef f92672'),
  'night-owl': palette('Night Owl', 'dark', '011627 d6deeb 4b6479 0b2942 122d42 1d3b53 80a4c2 637777 c792ea ecc48d f78c6c 82aaff ffcb8b 7fdbca'),
  'nord': palette('Nord', 'dark', '2e3440 d8dee9 7b88a1 3b4252 434c5e 434c5e d8dee9 616e88 81a1c1 a3be8c b48ead 88c0d0 8fbcbb 81a1c1'),
  'github-dark': palette('GitHub Dark', 'dark', '0d1117 e6edf3 6e7681 161b22 30363d 264f78 2f81f7 8b949e ff7b72 a5d6ff 79c0ff d2a8ff ffa657 7ee787'),
  'solarized-dark': palette('Solarized Dark', 'dark', '002b36 93a1a1 586e75 073642 0a4250 274642 d33682 586e75 859900 2aa198 d33682 268bd2 b58900 268bd2'),
  'github-light': palette('GitHub Light', 'light', 'ffffff 1f2328 8c959f f6f8fa d0d7de bbdfff 0969da 6e7781 cf222e 0a3069 0550ae 8250df 953800 116329'),
  'solarized-light': palette('Solarized Light', 'light', 'fdf6e3 657b83 93a1a1 eee8d5 ddd6c1 e3dcc4 d33682 93a1a1 859900 2aa198 d33682 268bd2 b58900 268bd2'),
};

/** The default, with the colors in `app.css`. */
export const AYU = 'ayu';

/** Value for CSS of one of the colors of a theme. */
export const codeColor = (id: string, part: Part) => CODE_THEMES[id]?.colors[part] ?? `var(--${part})`;
