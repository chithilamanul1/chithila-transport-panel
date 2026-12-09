const fs = require('fs');
let code = fs.readFileSync('src/components/GpsFleetPanel.tsx', 'utf8');

// 1. Main wrapper
code = code.replace(
  '<div className="space-y-4">',
  '<div className="flex flex-col lg:space-y-4 max-lg:fixed max-lg:inset-0 max-lg:z-[100] max-lg:bg-slate-50 max-lg:h-[100dvh] max-lg:w-full max-lg:overflow-hidden">'
);

// 2. Alert Strip
code = code.replace(
  '<div className="bg-rose-950/80 border border-rose-500/50 rounded-2xl p-3.5 text-white flex items-center justify-between flex-wrap gap-3 shadow-lg">',
  '<div className="bg-rose-950/80 border border-rose-500/50 lg:rounded-2xl p-3.5 text-white flex items-center justify-between flex-wrap gap-3 shadow-lg max-lg:absolute max-lg:top-[160px] max-lg:left-4 max-lg:right-4 max-lg:z-40 max-lg:rounded-xl">'
);

// 3. KPI Strip
code = code.replace(
  '<div className="bg-slate-900 text-white rounded-2xl p-4 sm:p-5 border border-slate-800 shadow-xl">',
  '<div className="bg-slate-900 text-white rounded-2xl p-4 sm:p-5 border border-slate-800 shadow-xl max-lg:hidden">'
);

// 4. Main Grid
code = code.replace(
  '<div className="grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-[640px]">',
  '<div className="relative grid grid-cols-1 lg:grid-cols-12 lg:gap-4 lg:min-h-[640px] max-lg:flex-1 max-lg:h-full max-lg:w-full">'
);

// 5. Left Vehicle Directory Panel
code = code.replace(
  '<div className="lg:col-span-4 flex flex-col bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden h-[640px]">',
  '<div className="lg:col-span-4 flex flex-col bg-white lg:border border-slate-200 lg:rounded-2xl shadow-sm overflow-hidden lg:h-[640px] max-lg:absolute max-lg:inset-x-0 max-lg:bottom-[60px] max-lg:h-[35vh] max-lg:z-30 max-lg:rounded-t-[32px] max-lg:shadow-[0_-8px_30px_rgba(0,0,0,0.12)]">'
);

// 6. Search & Status Filters
code = code.replace(
  '<div className="p-3 border-b border-slate-100 bg-slate-50/70 space-y-2">',
  `<div className="p-3 lg:border-b border-slate-100 bg-white/95 backdrop-blur-xl lg:bg-slate-50/70 space-y-2 max-lg:fixed max-lg:top-0 max-lg:left-0 max-lg:right-0 max-lg:z-40 max-lg:pt-10 max-lg:pb-4 max-lg:px-4 max-lg:rounded-b-[32px] max-lg:shadow-[0_8px_30px_rgba(0,0,0,0.08)]">
              {/* Mobile Top Toggle (Quartix Style) */}
              <div className="lg:hidden flex items-center justify-center mb-4">
                <div className="flex bg-slate-100/80 backdrop-blur rounded-full p-1 border border-slate-200 w-3/4 max-w-xs mx-auto">
                  <button className="flex-1 py-1.5 px-4 rounded-full bg-white text-emerald-700 font-bold text-xs shadow-sm flex items-center justify-center gap-2"><Truck className="w-3.5 h-3.5"/>Vehicles</button>
                  <button className="flex-1 py-1.5 px-4 rounded-full text-slate-500 font-bold text-xs flex items-center justify-center gap-2"><Layers className="w-3.5 h-3.5"/>Drivers</button>
                </div>
              </div>`
);

// 7. Vehicle List Wrapper
code = code.replace(
  '<div className="flex-1 overflow-y-auto max-h-[640px] custom-scrollbar relative">',
  '<div className="flex-1 overflow-y-auto lg:max-h-[640px] max-lg:h-full max-lg:pb-[80px] custom-scrollbar relative bg-white lg:bg-transparent">'
);

// 8. Right Map Panel
code = code.replace(
  '<div className="lg:col-span-8 flex flex-col bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden h-[640px] relative">',
  '<div className="lg:col-span-8 flex flex-col bg-white lg:border border-slate-200 lg:rounded-2xl shadow-sm overflow-hidden lg:h-[640px] relative max-lg:absolute max-lg:inset-0 max-lg:z-0">'
);

// 9. Mobile Bottom Nav Injection
const navHtml = `
      {/* Mobile Bottom Nav */}
      <div className="lg:hidden fixed bottom-0 left-0 right-0 h-[70px] bg-white border-t border-slate-200 z-50 flex items-center justify-around text-[10px] font-semibold text-slate-500 pb-4 pt-2 shadow-[0_-4px_20px_rgba(0,0,0,0.05)]">
         <div className="flex flex-col items-center gap-1.5 cursor-pointer"><div className="w-6 h-6 flex items-center justify-center"><Navigation className="w-5 h-5"/></div>Home</div>
         <div className="flex flex-col items-center gap-1.5 cursor-pointer text-emerald-600"><div className="w-6 h-6 flex items-center justify-center bg-emerald-50 text-emerald-600 rounded-full"><MapPin className="w-4 h-4"/></div>Track Fleet</div>
         <div className="flex flex-col items-center gap-1.5 cursor-pointer"><div className="w-6 h-6 flex items-center justify-center"><Settings className="w-5 h-5"/></div>Settings</div>
      </div>
`;

code = code.replace(
  /<\/div>\s*<\/div>\s*\)\;\s*\}\s*$/,
  `      ${navHtml}\n      </div>\n    </div>\n  );\n}`
);

fs.writeFileSync('src/components/GpsFleetPanel.tsx', code);
console.log('Patched layout classes successfully.');
