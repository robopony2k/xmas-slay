// Preserve the publisher's complete saved license body without website scripts,
// fonts or navigation. The original downloaded page remains unchanged in sources.
import { readFile, writeFile } from 'node:fs/promises';
const source = await readFile('sources/music/sheetsound-licence.html', 'utf8');
const body = source.match(/<main\b[^>]*>[\s\S]*?<\/main>/)?.[0];
if (!body || !body.includes('What you cannot do') || !body.includes('Changes to this licence')) throw Error('Saved license body is incomplete');
const content = body.replace(/href="\/(?!\/)/g, 'href="https://sheetsound.com/');
const html = `<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>SheetSound license — bundled publisher text</title>
<style>body{max-width:850px;margin:32px auto;padding:0 20px;font:16px/1.7 system-ui;color:#18372b;background:#fff8e9}h1,h2,h3{line-height:1.3}a{color:#9b2140}nav{border-bottom:1px solid #cbbd9e;padding-bottom:18px}</style>
<nav>Publisher text from the retained SheetSound license snapshot, dated 14 November 2026.
<a href="https://sheetsound.com/licence">Publisher page</a>. Website scripts and navigation omitted; license text unchanged.</nav>
${content}
</html>
`;
const output = 'public/music/sheetsound-licence.html';
if (process.argv.includes('--check')) {
  if (await readFile(output, 'utf8') !== html) throw Error('Run node scripts/build-licenses.mjs to refresh the bundled license');
} else await writeFile(output, html);
