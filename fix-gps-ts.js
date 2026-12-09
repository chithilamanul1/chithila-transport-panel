const fs = require('fs');
let code = fs.readFileSync('src/lib/gps.ts', 'utf8');

code = code.replace(
  '// 3. Persist to PostgreSQL if configured\n  const pg = getPgPool();',
  '// 3. Persist to PostgreSQL if configured'
);

code = code.replace(
  '// 3. Persist to PostgreSQL if configured\r\n  const pg = getPgPool();',
  '// 3. Persist to PostgreSQL if configured'
);

fs.writeFileSync('src/lib/gps.ts', code);
console.log('fixed pg duplicate');