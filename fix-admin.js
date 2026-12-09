const fs = require('fs');
let code = fs.readFileSync('src/components/AdminDashboard.tsx', 'utf8');

code = code.replace(
  'Settings\n            </Link>',
  'Settings\n            </Link>)}'
);
code = code.replace(
  'Settings\r\n            </Link>',
  'Settings\r\n            </Link>)}'
);

code = code.replace(/<\/Link>\)}\)}/g, '</Link>)}');
code = code.replace(/<\/button>\)}\)}/g, '</button>)}');

fs.writeFileSync('src/components/AdminDashboard.tsx', code);
console.log('fixed link closing braces');