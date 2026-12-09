const fs = require('fs');
let code = fs.readFileSync('src/components/AdminDashboard.tsx', 'utf8');

const oldTabs = `          <div className="max-w-7xl mx-auto px-4 sm:px-6 flex gap-1 overflow-x-auto border-t border-slate-800/80">
            <button
              type="button"
              onClick={() => setSection("DISPATCH")}
              className={\`px-4 py-2.5 text-xs font-bold border-b-2 flex items-center gap-2 whitespace-nowrap cursor-pointer \${
                section === "DISPATCH"`;

const newTabs = `          <div className="max-w-7xl mx-auto px-4 sm:px-6 flex gap-1 overflow-x-auto border-t border-slate-800/80">
            {user?.role !== "GPS_VIEWER" && (
              <button
                type="button"
                onClick={() => setSection("DISPATCH")}
                className={\`px-4 py-2.5 text-xs font-bold border-b-2 flex items-center gap-2 whitespace-nowrap cursor-pointer \${
                  section === "DISPATCH"`;

code = code.replace(oldTabs, newTabs);
code = code.replace(oldTabs.replace(/\n/g, '\r\n'), newTabs);

code = code.replace(
  '<button\n              type="button"\n              onClick={() => setSection("HIRES")}',
  '{user?.role !== "GPS_VIEWER" && (<button\n              type="button"\n              onClick={() => setSection("HIRES")}'
);
code = code.replace(
  '<button\r\n              type="button"\r\n              onClick={() => setSection("HIRES")}',
  '{user?.role !== "GPS_VIEWER" && (<button\r\n              type="button"\r\n              onClick={() => setSection("HIRES")}'
);

code = code.replace(
  'Trips (No PO Yet)\n            </button>',
  'Trips (No PO Yet)\n            </button>)}'
);
code = code.replace(
  'Trips (No PO Yet)\r\n            </button>',
  'Trips (No PO Yet)\r\n            </button>)}'
);


code = code.replace(
  '<button\n              type="button"\n              onClick={() => setSection("MONTHLY")}',
  '{user?.role !== "GPS_VIEWER" && (<button\n              type="button"\n              onClick={() => setSection("MONTHLY")}'
);
code = code.replace(
  '<button\r\n              type="button"\r\n              onClick={() => setSection("MONTHLY")}',
  '{user?.role !== "GPS_VIEWER" && (<button\r\n              type="button"\r\n              onClick={() => setSection("MONTHLY")}'
);

code = code.replace(
  'Driver Uploads & Book\n            </button>',
  'Driver Uploads & Book\n            </button>)}'
);
code = code.replace(
  'Driver Uploads & Book\r\n            </button>',
  'Driver Uploads & Book\r\n            </button>)}'
);


code = code.replace(
  '<button\n              type="button"\n              onClick={() => setSection("DRIVERS")}',
  '{user?.role !== "GPS_VIEWER" && (<button\n              type="button"\n              onClick={() => setSection("DRIVERS")}'
);
code = code.replace(
  '<button\r\n              type="button"\r\n              onClick={() => setSection("DRIVERS")}',
  '{user?.role !== "GPS_VIEWER" && (<button\r\n              type="button"\r\n              onClick={() => setSection("DRIVERS")}'
);

code = code.replace(
  'Drivers\n            </button>',
  'Drivers\n            </button>)}'
);
code = code.replace(
  'Drivers\r\n            </button>',
  'Drivers\r\n            </button>)}'
);


code = code.replace(
  '<button\n              type="button"\n              onClick={() => setSection("WHATSAPP")}',
  '{user?.role !== "GPS_VIEWER" && (<button\n              type="button"\n              onClick={() => setSection("WHATSAPP")}'
);
code = code.replace(
  '<button\r\n              type="button"\r\n              onClick={() => setSection("WHATSAPP")}',
  '{user?.role !== "GPS_VIEWER" && (<button\r\n              type="button"\r\n              onClick={() => setSection("WHATSAPP")}'
);

code = code.replace(
  'WhatsApp & QR\n            </button>',
  'WhatsApp & QR\n            </button>)}'
);
code = code.replace(
  'WhatsApp & QR\r\n            </button>',
  'WhatsApp & QR\r\n            </button>)}'
);


code = code.replace(
  '<button\n              type="button"\n              onClick={() => setSection("STATEMENTS")}',
  '{user?.role !== "GPS_VIEWER" && (<button\n              type="button"\n              onClick={() => setSection("STATEMENTS")}'
);
code = code.replace(
  '<button\r\n              type="button"\r\n              onClick={() => setSection("STATEMENTS")}',
  '{user?.role !== "GPS_VIEWER" && (<button\r\n              type="button"\r\n              onClick={() => setSection("STATEMENTS")}'
);

code = code.replace(
  '<FileText className="w-3.5 h-3.5" />\n              Statements\n            </button>',
  '<FileText className="w-3.5 h-3.5" />\n              Statements\n            </button>)}'
);
code = code.replace(
  '<FileText className="w-3.5 h-3.5" />\r\n              Statements\r\n            </button>',
  '<FileText className="w-3.5 h-3.5" />\r\n              Statements\r\n            </button>)}'
);


code = code.replace(
  '<button\n              type="button"\n              onClick={() => setSection("TRASH")}',
  '{user?.role !== "GPS_VIEWER" && (<button\n              type="button"\n              onClick={() => setSection("TRASH")}'
);
code = code.replace(
  '<button\r\n              type="button"\r\n              onClick={() => setSection("TRASH")}',
  '{user?.role !== "GPS_VIEWER" && (<button\r\n              type="button"\r\n              onClick={() => setSection("TRASH")}'
);

code = code.replace(
  '<Trash2 className="w-3.5 h-3.5" />\n              Trash\n            </button>',
  '<Trash2 className="w-3.5 h-3.5" />\n              Trash\n            </button>)}'
);
code = code.replace(
  '<Trash2 className="w-3.5 h-3.5" />\r\n              Trash\r\n            </button>',
  '<Trash2 className="w-3.5 h-3.5" />\r\n              Trash\r\n            </button>)}'
);

code = code.replace(
  'const [section, setSection] = useState("DISPATCH");',
  'const [section, setSection] = useState(user?.role === "GPS_VIEWER" ? "GPS" : "DISPATCH");'
);

// also let's hide "Connect Gmail in Settings" and other top right icons for GPS_VIEWER
code = code.replace(
  '{!demoMode && (',
  '{!demoMode && user?.role !== "GPS_VIEWER" && ('
);
code = code.replace(
  '<Link\n              href="/settings"',
  '{user?.role !== "GPS_VIEWER" && (<Link\n              href="/settings"'
);
code = code.replace(
  '<Link\r\n              href="/settings"',
  '{user?.role !== "GPS_VIEWER" && (<Link\r\n              href="/settings"'
);
code = code.replace(
  'Connect Gmail in Settings\n            </Link>',
  'Connect Gmail in Settings\n            </Link>)}'
);
code = code.replace(
  'Connect Gmail in Settings\r\n            </Link>',
  'Connect Gmail in Settings\r\n            </Link>)}'
);


fs.writeFileSync('src/components/AdminDashboard.tsx', code);
console.log('Restricted tabs for GPS_VIEWER');