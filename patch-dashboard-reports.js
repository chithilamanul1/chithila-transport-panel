const fs = require('fs');
const file = 'src/components/AdminDashboard.tsx';
let content = fs.readFileSync(file, 'utf8');

// 1. Add Reports Tab to Top Nav
const liveGpsTab = `<button
            type="button"
            onClick={() => setSection("GPS")}
            className={\`px-4 py-2.5 text-xs font-bold border-b-2 flex items-center gap-2 whitespace-nowrap cursor-pointer \${
              section === "GPS"
                ? "border-blue-500 text-white"
                : "border-transparent text-slate-400 hover:text-white"
            }\`}
          >
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500"></span>
            </span>
            <Navigation className="w-3.5 h-3.5 text-blue-400" />
            Live GPS Fleet
          </button>`;

const reportsTab = `
          <button
            type="button"
            onClick={() => setSection("REPORTS")}
            className={\`px-4 py-2.5 text-xs font-bold border-b-2 flex items-center gap-2 whitespace-nowrap cursor-pointer \${
              section === "REPORTS"
                ? "border-purple-500 text-white"
                : "border-transparent text-slate-400 hover:text-white"
            }\`}
          >
            <svg xmlns="http://www.w3.org/2000/svg" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-purple-400"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
            GPS Reports
          </button>`;

if (content.includes('onClick={() => setSection("GPS")}')) {
  // Try simple regex replacement
  const replaced = content.replace(/(<button[^>]*onClick=\{\(\) => setSection\("GPS"\)\}[^>]*>[\s\S]*?<\/button>)/, "$1" + reportsTab);
  content = replaced;
}

// 2. Add Reports View to switch
const gpsSectionRender = `{section === "GPS" ? (
          <GpsFleetPanel />`;

const reportsSectionRender = `{section === "REPORTS" ? (
          <GpsReportsPanel />
        ) : section === "GPS" ? (
          <GpsFleetPanel />`;

if (content.includes(gpsSectionRender)) {
  content = content.replace(gpsSectionRender, reportsSectionRender);
}

// 3. Import GpsReportsPanel
if (!content.includes('GpsReportsPanel')) {
  content = content.replace('import GpsFleetPanel from "./GpsFleetPanel";', 'import GpsFleetPanel from "./GpsFleetPanel";\nimport GpsReportsPanel from "./GpsReportsPanel";');
}

fs.writeFileSync(file, content, 'utf8');
console.log('AdminDashboard patched with REPORTS tab');
