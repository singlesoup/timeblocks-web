// Fails when a guide is missing from sitemap.xml or is not linked from /guides.
import { readdir, readFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const sitemap = await readFile(new URL('sitemap.xml', root), 'utf8');
const hub = await readFile(new URL('guides/index.html', root), 'utf8');

const entries = await readdir(new URL('guides/', root), { withFileTypes: true });
const guides = entries
  .filter((entry) => entry.isDirectory() || (entry.name.endsWith('.html') && entry.name !== 'index.html'))
  .map((entry) => `/guides/${entry.name.replace(/\.html$/, '')}`);

const problems = guides.flatMap((path) => [
  ...(sitemap.includes(`<loc>https://timeblocks.in${path}</loc>`) ? [] : [`${path} is not in sitemap.xml`]),
  ...(hub.includes(`href="${path}"`) ? [] : [`${path} is not linked from guides/index.html`]),
]);

if (problems.length > 0) {
  console.error(problems.join('\n'));
  process.exit(1);
}
console.log(`All ${guides.length} guides are in sitemap.xml and linked from /guides.`);
