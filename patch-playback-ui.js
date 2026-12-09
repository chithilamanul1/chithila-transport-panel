const fs = require('fs');
let code = fs.readFileSync('src/components/GpsFleetPanel.tsx', 'utf8');

const playbackUI = `
                {/* Historical Route Playback Controls */}
                <div className="mt-4 pt-4 border-t border-slate-700/50 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-300">Historical Route</span>
                    <input 
                      type="date" 
                      value={historyDate}
                      onChange={(e) => {
                        setHistoryDate(e.target.value);
                        setIsPlaybackMode(!!e.target.value);
                        setPlaybackIndex(0);
                        setIsPlaying(false);
                      }}
                      className="bg-slate-800 text-xs px-2 py-1 rounded border border-slate-600 focus:outline-none"
                    />
                  </div>
                  
                  {isPlaybackMode && historyPoints.length > 0 && (
                    <div className="space-y-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setIsPlaying(!isPlaying)}
                          className="w-8 h-8 rounded-full bg-blue-600 flex items-center justify-center hover:bg-blue-500 transition shadow-lg shrink-0"
                        >
                          {isPlaying ? <span className="w-3 h-3 bg-white block"></span> : <Play className="w-4 h-4 text-white ml-0.5" />}
                        </button>
                        
                        <input 
                          type="range" 
                          min="0" 
                          max={historyPoints.length - 1} 
                          value={playbackIndex}
                          onChange={(e) => {
                            setPlaybackIndex(parseInt(e.target.value, 10));
                            setIsPlaying(false);
                          }}
                          className="flex-1 w-full h-1 bg-slate-700 rounded-lg appearance-none cursor-pointer"
                        />
                      </div>
                      <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                        <span>{new Date(historyPoints[0]?.recorded_at || "").toLocaleTimeString()}</span>
                        <span>{new Date(historyPoints[playbackIndex]?.recorded_at || "").toLocaleTimeString()}</span>
                        <span>{new Date(historyPoints[historyPoints.length - 1]?.recorded_at || "").toLocaleTimeString()}</span>
                      </div>
                    </div>
                  )}
                  {isPlaybackMode && historyPoints.length === 0 && (
                     <div className="text-[10px] text-center text-slate-500 py-1">No route data for this date.</div>
                  )}
                </div>
`;

code = code.replace(
  '{selectedVehicle.address || "Fetching address..."}\n                    </div>\n                  </div>\n                )}',
  '{selectedVehicle.address || "Fetching address..."}\n                    </div>\n                  </div>\n                )}\n' + playbackUI
);

fs.writeFileSync('src/components/GpsFleetPanel.tsx', code);
console.log('Playback UI added');