// Tells search engines that use IndexNow (Bing and others) that pages changed.
// .github/workflows/indexnow.yml runs this after each production deploy.
//
//   node scripts/indexnow.mjs                                     every URL in sitemap.xml
//   node scripts/indexnow.mjs https://timeblocks.in/guides/<name>  only these URLs
//   node scripts/indexnow.mjs --dry-run                            print the request, send nothing
import { readFile } from 'node:fs/promises';

const HOST = 'timeblocks.in';
const KEY = 'c187eddb6af84974b91d9d36f5f035f9';
const KEY_LOCATION = `https://${HOST}/${KEY}.txt`;
const ENDPOINT = 'https://api.indexnow.org/indexnow';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
let urlList = args.filter((arg) => arg !== '--dry-run');

if (urlList.length === 0) {
  const sitemap = await readFile(new URL('../sitemap.xml', import.meta.url), 'utf8');
  urlList = [...sitemap.matchAll(/<loc>\s*(.*?)\s*<\/loc>/g)].map((match) => match[1]);
}
urlList = [...new Set(urlList)];

const unclean = urlList.filter((url) => !url.startsWith(`https://${HOST}/`) || /\.html?($|[?#])/i.test(url));
if (urlList.length === 0 || unclean.length > 0) {
  console.error(urlList.length === 0 ? 'No URLs to submit.' : `Not clean https://${HOST}/ URLs:\n${unclean.join('\n')}`);
  process.exit(1);
}

const body = { host: HOST, key: KEY, keyLocation: KEY_LOCATION, urlList };
console.log(`Submitting ${urlList.length} URLs:\n${urlList.join('\n')}`);

if (dryRun) {
  console.log(JSON.stringify(body, null, 2));
} else {
  const response = await fetch(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify(body),
  });
  // On GitHub, "::notice::" also shows the status on the run's summary page.
  console.log(`${process.env.GITHUB_ACTIONS ? '::notice::' : ''}IndexNow status: ${response.status}`);
  if (response.status !== 200 && response.status !== 202) {
    console.error(await response.text());
    process.exitCode = 1;
  }
}
