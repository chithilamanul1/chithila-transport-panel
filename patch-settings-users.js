const fs = require('fs');
let code = fs.readFileSync('src/components/SettingsView.tsx', 'utf8');

// First, add new state for users
code = code.replace(
  'const [submissionLogs, setSubmissionLogs] = useState<SubmissionLogRecord[]>([]);',
  `const [submissionLogs, setSubmissionLogs] = useState<SubmissionLogRecord[]>([]);
  const [usersList, setUsersList] = useState<any[]>([]);
  const [newUserUsername, setNewUserUsername] = useState("");
  const [newUserPin, setNewUserPin] = useState("");
  const [newUserRole, setNewUserRole] = useState("GPS_VIEWER");
  
  useEffect(() => {
    fetch("/api/users").then(r => r.json()).then(d => { if (d.ok) setUsersList(d.users || []) });
  }, []);`
);

const usersHtml = `
          {/* User Accounts Management */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm mt-8">
            <h2 className="text-base font-bold text-slate-900 flex items-center gap-2 mb-4">
              <span className="w-5 h-5 bg-indigo-100 text-indigo-600 rounded flex items-center justify-center">@</span>
              User Accounts & Roles
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-4">
                <h3 className="text-sm font-bold text-slate-700">Existing Users</h3>
                <div className="space-y-2">
                  {usersList.map((u: any) => (
                    <div key={u.id} className="flex items-center justify-between p-3 bg-slate-50 border border-slate-200 rounded-xl text-sm">
                       <div>
                         <div className="font-bold text-slate-900">{u.username}</div>
                         <div className="text-xs text-slate-500 font-mono">{u.role}</div>
                       </div>
                       {u.username !== "admin" && (
                         <button onClick={async () => {
                           if (!confirm("Delete user?")) return;
                           await fetch(\`/api/users?id=\${u.id}\`, { method: "DELETE" });
                           const res = await fetch("/api/users");
                           const d = await res.json();
                           if (d.ok) setUsersList(d.users || []);
                         }} className="text-rose-600 font-bold hover:underline">Delete</button>
                       )}
                    </div>
                  ))}
                </div>
              </div>
              
              <div className="bg-indigo-50 border border-indigo-100 rounded-xl p-4 space-y-4">
                <h3 className="text-sm font-bold text-indigo-900">Create New Account</h3>
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Username</label>
                    <input type="text" value={newUserUsername} onChange={e => setNewUserUsername(e.target.value)} className="w-full p-2 rounded-lg border border-slate-300 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">PIN Code (Password)</label>
                    <input type="text" value={newUserPin} onChange={e => setNewUserPin(e.target.value)} className="w-full p-2 rounded-lg border border-slate-300 text-sm" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Role</label>
                    <select value={newUserRole} onChange={e => setNewUserRole(e.target.value)} className="w-full p-2 rounded-lg border border-slate-300 text-sm bg-white">
                      <option value="GPS_VIEWER">GPS Viewer (GPS only)</option>
                      <option value="DRIVER">Driver (Uploads only)</option>
                      <option value="ADMIN">Admin (Full Access)</option>
                    </select>
                  </div>
                  <button onClick={async () => {
                     if (!newUserUsername || !newUserPin) return alert("Missing fields");
                     await fetch("/api/users", {
                       method: "POST",
                       headers: { "Content-Type": "application/json" },
                       body: JSON.stringify({ username: newUserUsername, pin: newUserPin, role: newUserRole })
                     });
                     setNewUserUsername(""); setNewUserPin("");
                     const res = await fetch("/api/users");
                     const d = await res.json();
                     if (d.ok) setUsersList(d.users || []);
                  }} className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-sm font-bold shadow-sm transition">Create Account</button>
                </div>
              </div>
            </div>
          </div>
`;

// replace only the LAST instance of that string
const parts = code.split('<div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">');
if (parts.length > 1) {
    const lastPart = parts.pop();
    code = parts.join('<div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">') + 
           usersHtml + 
           '\n          <div className="bg-white border border-slate-200 rounded-xl p-6 shadow-sm">' + lastPart;
}

fs.writeFileSync('src/components/SettingsView.tsx', code);
console.log('patched users UI into settings');