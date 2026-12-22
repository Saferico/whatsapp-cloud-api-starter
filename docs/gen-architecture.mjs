import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * Builds docs/ARCHITECTURE.md from the real module tree: the nodes are files in
 * this repository and the arrows are the imports that actually exist between
 * them. Run it with `npm run architecture`; a test fails when the file is stale.
 */

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DIRS = ['src', 'scripts'];
const EXT = /\.(js|mjs|html)$/;

function resolveImport(fromFile, spec) {
  const base = fromFile.split('/').slice(0, -1);
  const parts = [...base, ...spec.split('/')];
  const out = [];
  for (const part of parts) {
    if (part === '.' || part === '') continue;
    if (part === '..') out.pop();
    else out.push(part);
  }
  return out.join('/');
}

export function buildGraph() {
  const files = DIRS.flatMap((dir) =>
    readdirSync(`${ROOT}${dir}`)
      .filter((name) => EXT.test(name))
      .sort()
      .map((name) => `${dir}/${name}`)
  );

  return files.map((file) => {
    const source = readFileSync(ROOT + file, 'utf8');
    const imports = [...source.matchAll(/from\s+['"](\.[^'"]+)['"]/g)]
      .map((match) => resolveImport(file, match[1]))
      .filter((target) => files.includes(target));
    const lines = source.split('\n').length - (source.endsWith('\n') ? 1 : 0);
    return { file, lines, imports: [...new Set(imports)].sort() };
  });
}

const nodeId = (file) => file.replace(/[^a-zA-Z0-9]/g, '_');

export function mermaidBlock() {
  const graph = buildGraph();
  const byDir = new Map();
  for (const module of graph) {
    const dir = module.file.split('/')[0];
    if (!byDir.has(dir)) byDir.set(dir, []);
    byDir.get(dir).push(module);
  }
  const lines = ['flowchart TD'];
  for (const [dir, modules] of byDir) {
    lines.push(`  subgraph ${dir}["${dir}"]`);
    for (const module of modules) lines.push(`    ${nodeId(module.file)}["${module.file.split('/').slice(1).join('/')}"]`);
    lines.push('  end');
  }
  for (const module of graph) {
    for (const target of module.imports) lines.push(`  ${nodeId(module.file)} --> ${nodeId(target)}`);
  }
  return `\`\`\`mermaid\n${lines.join('\n')}\n\`\`\``;
}

export function syncReadmes() {
  const block = mermaidBlock();
  const changed = [];
  for (const name of readdirSync(ROOT).filter((file) => /^README(\.[a-zA-Z-]+)?\.md$/.test(file))) {
    const source = readFileSync(ROOT + name, 'utf8');
    const pattern = /(<!-- architecture:start -->\n)[\s\S]*?(\n<!-- architecture:end -->)/;
    if (!pattern.test(source)) continue;
    const next = source.replace(pattern, `$1${block}$2`);
    if (next !== source) {
      writeFileSync(ROOT + name, next);
      changed.push(name);
    }
  }
  return changed;
}

export function renderArchitecture() {
  const graph = buildGraph();
  const byDir = new Map();
  for (const module of graph) {
    const dir = module.file.split('/')[0];
    if (!byDir.has(dir)) byDir.set(dir, []);
    byDir.get(dir).push(module);
  }

  const mermaid = ['flowchart TD'];
  for (const [dir, modules] of byDir) {
    mermaid.push(`  subgraph ${dir}["${dir}"]`);
    for (const module of modules) mermaid.push(`    ${nodeId(module.file)}["${module.file.split('/').slice(1).join('/')}"]`);
    mermaid.push('  end');
  }
  for (const module of graph) {
    for (const target of module.imports) mermaid.push(`  ${nodeId(module.file)} --> ${nodeId(target)}`);
  }

  const totalLines = graph.reduce((sum, module) => sum + module.lines, 0);

  const rows = graph
    .map((module) => `| \`${module.file}\` | ${module.lines} | ${module.imports.length ? module.imports.map((i) => `\`${i}\``).join('<br>') : '—'} |`)
    .join('\n');

  return `# Architecture

Generated from the module tree by \`node docs/gen-architecture.mjs\`. The nodes below are the files in this repository and the arrows are the imports that exist between them; nothing here is drawn by hand. A test fails when this file and the code disagree.

\`\`\`mermaid
${mermaid.join('\n')}
\`\`\`

## Modules

| File | Lines | Imports from this repository |
| --- | ---: | --- |
${rows}

${totalLines} lines across ${graph.length} modules, ${graph.reduce((sum, module) => sum + module.imports.length, 0)} imports between them, and no dependency outside Node's standard library.
`;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(new URL('ARCHITECTURE.md', import.meta.url), renderArchitecture());
  const changed = syncReadmes();
  console.log(`wrote docs/ARCHITECTURE.md; README diagram updated in ${changed.length ? changed.join(', ') : 'no file (already current)'}`);
}
