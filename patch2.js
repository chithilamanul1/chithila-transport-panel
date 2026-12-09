const fs = require('fs');
let code = fs.readFileSync('src/components/GpsFleetPanel.tsx', 'utf8');

// Replace target 7
code = code.replace(
  '<div className="flex-1 overflow-y-auto max-h-[640px] custom-scrollbar relative">',
  '<div className="flex-1 overflow-y-auto lg:max-h-[640px] max-lg:h-[35vh] max-lg:pb-[80px] custom-scrollbar relative bg-white lg:bg-transparent">'
);

// Inject Navigation, Home, MapPin, Settings to lucide-react if missing
if (!code.includes('Home,')) {
    code = code.replace(
        'Navigation,',
        'Navigation, Home, Settings,'
    );
}

// Target 9
if (!code.includes('Mobile Bottom Nav')) {
    const navHtml = `
      {/* Mobile Bottom Nav */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 h-[70px] bg-white border-t border-slate-200 z-[110] flex items-center justify-around text-[10px] font-semibold text-slate-500 pb-4 pt-2 shadow-[0_-4px_20px_rgba(0,0,0,0.05)]">
         <div className="flex flex-col items-center gap-1.5 cursor-pointer"><div className="w-6 h-6 flex items-center justify-center"><Navigation className="w-5 h-5"/></div>Home</div>
         <div className="flex flex-col items-center gap-1.5 cursor-pointer text-emerald-600"><div className="w-6 h-6 flex items-center justify-center bg-emerald-50 text-emerald-600 rounded-full"><MapPin className="w-4 h-4"/></div>Track Fleet</div>
         <div className="flex flex-col items-center gap-1.5 cursor-pointer"><div className="w-6 h-6 flex items-center justify-center"><Settings className="w-5 h-5"/></div>Settings</div>
      </div>`;
    
    code = code.replace(
        '      </div>\r\n    </div>\r\n  );\r\n}',
        navHtml + '\r\n      </div>\r\n    </div>\r\n  );\r\n}'
    );
    code = code.replace(
        '      </div>\n    </div>\n  );\n}',
        navHtml + '\n      </div>\n    </div>\n  );\n}'
    );
}

fs.writeFileSync('src/components/GpsFleetPanel.tsx', code);
console.log("Patched imports and bottom nav.");