/** Icons of files and folders, from Material Icon Theme (MIT). Only the ones listed here are packaged. */
const drawings = import.meta.glob<string>(
  '/node_modules/material-icon-theme/icons/{angular,astro,audio,c,certificate,console,cpp,csharp,css,dart,database,docker,document,elixir,eslint,exe,file,folder,folder-open,font,git,go,go-mod,graphql,html,image,java,javascript,json,key,kotlin,less,license,lock,log,lua,makefile,markdown,nest,nodejs,npm,pdf,php,pnpm,powerpoint,prettier,proto,python,react,react_ts,readme,ruby,rust,sass,settings,svelte,svg,swift,table,tailwindcss,terraform,test-js,test-jsx,test-ts,toml,tsconfig,tune,typescript,typescript-def,video,vite,vue,word,xml,yaml,yarn,zip}.svg',
  { query: '?url', import: 'default', eager: true },
);

const NAMES: Record<string, string> = {
  dockerfile: 'docker', '.dockerignore': 'docker', 'go.mod': 'go-mod', 'go.sum': 'go-mod', 'go.work': 'go-mod',
  'package.json': 'nodejs', 'package-lock.json': 'npm', '.npmrc': 'npm', '.nvmrc': 'nodejs', 'pnpm-lock.yaml': 'pnpm', 'pnpm-workspace.yaml': 'pnpm', 'yarn.lock': 'yarn',
  'angular.json': 'angular', 'nest-cli.json': 'nest', 'cargo.toml': 'rust', 'cargo.lock': 'rust', gemfile: 'ruby',
  '.gitignore': 'git', '.gitattributes': 'git', '.gitmodules': 'git', '.gitkeep': 'git', '.editorconfig': 'settings',
  makefile: 'makefile', license: 'license', 'license.md': 'license', 'license.txt': 'license', 'readme.md': 'readme', readme: 'readme',
};

/** Checked in order, before the extension. */
const PATTERNS: [RegExp, string][] = [
  [/^(docker-)?compose.*\.ya?ml$|^dockerfile\b|\.dockerfile$/, 'docker'],
  [/^\.env/, 'tune'],
  [/^tsconfig.*\.json$/, 'tsconfig'],
  [/^vite(st)?\.config\./, 'vite'],
  [/^tailwind\.config\./, 'tailwindcss'],
  [/^(\.eslintrc|eslint\.config\.|\.eslintignore)/, 'eslint'],
  [/^(\.prettierrc|prettier\.config\.|\.prettierignore)/, 'prettier'],
  [/\.(component|module|directive|pipe|guard|service)\.ts$/, 'angular'],
  [/\.(spec|test)\.[mc]?ts$/, 'test-ts'],
  [/\.(spec|test)\.[mc]?js$/, 'test-js'],
  [/\.(spec|test)\.[jt]sx$/, 'test-jsx'],
  [/\.d\.[mc]?ts$/, 'typescript-def'],
];

const EXTENSIONS: Record<string, string> = Object.fromEntries(
  Object.entries({
    astro: 'astro', audio: 'mp3 wav ogg flac m4a', c: 'c h', certificate: 'crt cer pem', console: 'sh bash zsh fish command bat ps1', cpp: 'cpp cc cxx hpp', csharp: 'cs',
    css: 'css', dart: 'dart', database: 'sql db sqlite sqlite3', document: 'txt', elixir: 'ex exs', exe: 'exe dmg', font: 'ttf otf woff woff2', go: 'go', graphql: 'graphql gql', html: 'html htm',
    image: 'png jpg jpeg gif webp ico bmp icns avif', java: 'java jar', javascript: 'js mjs cjs', json: 'json jsonc json5', key: 'key pub', kotlin: 'kt kts', less: 'less', lock: 'lock', log: 'log', lua: 'lua',
    markdown: 'md mdx', pdf: 'pdf', php: 'php', powerpoint: 'ppt pptx', proto: 'proto', python: 'py ipynb', react: 'jsx', react_ts: 'tsx', ruby: 'rb', rust: 'rs', sass: 'scss sass',
    settings: 'ini conf cfg properties plist', svelte: 'svelte', svg: 'svg', swift: 'swift', table: 'csv tsv xls xlsx', terraform: 'tf tfvars', toml: 'toml', typescript: 'ts mts cts', video: 'mp4 mov webm avi',
    vue: 'vue', word: 'doc docx', xml: 'xml', yaml: 'yaml yml', zip: 'zip gz tar tgz rar 7z',
  }).flatMap(([icon, list]) => list.split(' ').map((extension) => [extension, icon])),
);

/** Name of the icon of a file. */
export function iconName(path: string): string {
  const name = path.slice(path.lastIndexOf('/') + 1).toLowerCase();
  const extension = name.includes('.') ? name.slice(name.lastIndexOf('.') + 1) : '';
  if (Object.hasOwn(NAMES, name)) return NAMES[name];
  const special = PATTERNS.find(([pattern]) => pattern.test(name));
  return special?.[1] ?? (Object.hasOwn(EXTENSIONS, extension) ? EXTENSIONS[extension] : 'file');
}

export const drawing = (icon: string) => drawings[`/node_modules/material-icon-theme/icons/${icon}.svg`];
