const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const output = process.argv[2] || 'dist';
const file = path.join(output, 'index.html');
let html = fs.readFileSync(file, 'utf8');
if (!html.includes('</head>')) throw new Error('Exported HTML head missing');
const metadata = [
  '<meta name="description" content="La communauté Juste Debout : événements, billetterie et billets sur ton téléphone.">',
  '<meta property="og:type" content="website">',
  '<meta property="og:site_name" content="Juste Debout">',
  '<meta property="og:title" content="Juste Debout">',
  '<meta property="og:description" content="Événements, billetterie et billets sur ton téléphone.">',
  '<meta property="og:url" content="https://justedeboutapp.com/">',
  '<meta property="og:image" content="https://justedeboutapp.com/app-icon.png?v=20261008">',
  '<meta property="og:image:secure_url" content="https://justedeboutapp.com/app-icon.png?v=20261008">',
  '<meta property="og:image:type" content="image/png">',
  '<meta property="og:image:width" content="512">',
  '<meta property="og:image:height" content="512">',
  '<meta property="og:image:alt" content="Wavetruv Juste Debout">',
  '<meta name="twitter:card" content="summary">',
  '<meta name="twitter:title" content="Juste Debout">',
  '<meta name="twitter:description" content="Événements, billetterie et billets sur ton téléphone.">',
  '<meta name="twitter:image" content="https://justedeboutapp.com/app-icon.png?v=20261008">'
].join('\n');
const release = createHash('sha256')
  .update(process.env.VERCEL_GIT_COMMIT_SHA || html)
  .update(fs.readFileSync(__filename))
  .digest('hex');
const releaseMarker = '<meta name="jd-web-release" content="' + release + '">';
const cruiseHead = [
  releaseMarker,
  '<link rel="manifest" href="/cruise.webmanifest">',
  '<link rel="apple-touch-icon" sizes="180x180" href="/media/cruise-brasil-icon-180.png">',
  '<meta name="apple-mobile-web-app-title" content="JD Brasil">',
  '<meta property="og:title" content="Juste Debout Cruise Brasil">',
  '<meta property="og:url" content="https://justedeboutapp.com/cruise">',
  '<meta property="og:image" content="https://justedeboutapp.com/media/cruise-brasil-icon-512.png">',
].join('\n');
const cruiseHtml = html.replace(/<title>[^<]*<\/title>/i, '<title>Juste Debout Cruise Brasil</title>')
  .replace('</head>', cruiseHead + '\n</head>');
fs.writeFileSync(path.join(output, 'cruise-entry.html'), cruiseHtml);
fs.writeFileSync(path.join(output, 'cruise-release.json'), JSON.stringify({ release }));
html = html.replace('</head>', releaseMarker + '\n' + metadata + '\n</head>');
html = html.replace('</body>', '<script src="https://www.juste-debout.com/galaxy/widget.js" data-current="tickets" defer></script>\n</body>');
fs.writeFileSync(file, html);
console.log('Static share metadata added.');
