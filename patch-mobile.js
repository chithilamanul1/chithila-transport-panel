const fs = require('fs');
const file = 'src/components/GpsFleetPanel.tsx';
let content = fs.readFileSync(file, 'utf8');

// 1. Fix root container
content = content.replace(
  /className="flex flex-col lg:space-y-4 max-lg:fixed max-lg:inset-0 max-lg:z-\[100\] max-lg:bg-slate-50 max-lg:h-\[100dvh\] max-lg:w-full max-lg:overflow-hidden"/g,
  'className="flex flex-col h-full space-y-0 lg:space-y-4 fixed inset-0 z-[100] bg-slate-50 lg:static lg:h-auto lg:z-auto lg:overflow-visible"'
);

// 2. Fix top banner
content = content.replace(
  /className="bg-slate-900 text-white rounded-2xl p-4 sm:p-5 border border-slate-800 shadow-xl max-lg:hidden"/g,
  'className="bg-slate-900 text-white rounded-2xl p-4 sm:p-5 border border-slate-800 shadow-xl hidden lg:block"'
);

// 3. Fix main workspace
content = content.replace(
  /className="relative grid grid-cols-1 lg:grid-cols-12 lg:gap-4 lg:min-h-\[640px\] max-lg:flex-1 max-lg:h-full max-lg:w-full"/g,
  'className="relative flex-1 flex flex-col lg:grid lg:grid-cols-12 lg:gap-4 lg:min-h-[640px] h-full w-full"'
);

// 4. Fix sidebar container
content = content.replace(
  /className="lg:col-span-4 flex flex-col bg-white lg:border border-slate-200 lg:rounded-2xl shadow-sm overflow-hidden lg:h-\[640px\] max-lg:absolute max-lg:inset-x-0 max-lg:bottom-\[60px\] max-lg:h-\[35vh\] max-lg:z-30 max-lg:rounded-t-\[32px\] max-lg:shadow-\[0_-8px_30px_rgba\(0,0,0,0\.12\)\]"/g,
  'className="lg:col-span-4 flex flex-col bg-white lg:border border-slate-200 shadow-sm overflow-hidden h-[45vh] lg:h-[640px] absolute inset-x-0 bottom-0 z-30 rounded-t-[24px] lg:rounded-2xl lg:relative shadow-[0_-8px_30px_rgba(0,0,0,0.12)] lg:shadow-sm flex-shrink-0"'
);

// 5. Fix search filter container
content = content.replace(
  /className="p-3 lg:border-b border-slate-100 bg-white\/95 backdrop-blur-xl lg:bg-slate-50\/70 space-y-2 max-lg:fixed max-lg:top-0 max-lg:left-0 max-lg:right-0 max-lg:z-40 max-lg:pt-10 max-lg:pb-4 max-lg:px-4 max-lg:rounded-b-\[32px\] max-lg:shadow-\[0_8px_30px_rgba\(0,0,0,0\.08\)\]"/g,
  'className="p-3 lg:border-b border-slate-100 bg-white/95 backdrop-blur-xl lg:bg-slate-50/70 space-y-2 fixed top-0 left-0 right-0 z-40 pt-[calc(env(safe-area-inset-top)+1rem)] pb-4 px-4 rounded-b-[24px] shadow-sm lg:relative lg:pt-3 lg:pb-3 lg:rounded-none lg:shadow-none"'
);

// 6. Fix map wrapper container
content = content.replace(
  /className="lg:col-span-8 bg-slate-100 lg:rounded-2xl border border-slate-200 overflow-hidden relative max-lg:absolute max-lg:inset-0 max-lg:z-10"/g,
  'className="lg:col-span-8 bg-slate-100 lg:rounded-2xl border-slate-200 overflow-hidden relative flex-1 z-10 w-full lg:border h-full absolute inset-0 lg:static"'
);

// 7. Fix Geofences strip
content = content.replace(
  /className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm max-lg:hidden"/g,
  'className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm hidden lg:block"'
);

fs.writeFileSync(file, content, 'utf8');
console.log('Mobile layout patched');
