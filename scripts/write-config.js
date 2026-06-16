const fs = require('fs');
const path = require('path');

const apiBaseUrl = (process.env.API_BASE_URL || '').replace(/\/$/, '');

const content = `// Generated at build time — do not edit manually on Vercel
window.APP_CONFIG = ${JSON.stringify({ apiBaseUrl }, null, 2)};
`;

const outPath = path.join(__dirname, '../public/config.js');
fs.writeFileSync(outPath, content);
console.log(`Wrote ${outPath} (apiBaseUrl: ${apiBaseUrl || '(same origin)'})`);
