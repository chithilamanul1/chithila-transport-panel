const fs = require('fs');
const file = 'src/components/GpsReportsPanel.tsx';
let content = fs.readFileSync(file, 'utf8');

// Fix escaped template literals
content = content.replace(/\\`/g, "`");
content = content.replace(/\\\$/g, "$");

fs.writeFileSync(file, content, 'utf8');
console.log('Fixed escaped backticks');
