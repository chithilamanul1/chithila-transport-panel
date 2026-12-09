const fs = require('fs');
let code = fs.readFileSync('src/components/GpsFleetPanel.tsx', 'utf8');

// Add new state variables right after the existing ones
code = code.replace(
  'const [sendingDiscord, setSendingDiscord] = useState<boolean>(false);',
  `const [sendingDiscord, setSendingDiscord] = useState<boolean>(false);
  const [historyDate, setHistoryDate] = useState<string>("");
  const [isPlaybackMode, setIsPlaybackMode] = useState<boolean>(false);
  const [playbackIndex, setPlaybackIndex] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const playbackTimerRef = useRef<any>(null);`
);

// Update fetch history effect
code = code.replace(
  /const fetchHistory = async \(\) => \{[\s\S]*?const res = await fetch\([\s\S]*?\/api\/gps\/history\?vehicleNo=\$\{encodeURIComponent\(selectedVehicleNo\)\}&limit=1000\`\);/,
  `const fetchHistory = async () => {
        try {
          const url = historyDate 
            ? \`/api/gps/history?vehicleNo=\${encodeURIComponent(selectedVehicleNo)}&limit=5000&date=\${historyDate}\`
            : \`/api/gps/history?vehicleNo=\${encodeURIComponent(selectedVehicleNo)}&limit=1000\`;
          const res = await fetch(url);`
);

// We also need to rerun this effect when `historyDate` changes.
code = code.replace(
  `}, [selectedVehicleNo]);`,
  `}, [selectedVehicleNo, historyDate]);`
);

// Playback effect
const playbackEffect = `
  useEffect(() => {
    if (isPlaying && historyPoints.length > 0) {
      playbackTimerRef.current = setInterval(() => {
        setPlaybackIndex(prev => {
          if (prev >= historyPoints.length - 1) {
            setIsPlaying(false);
            return prev;
          }
          return prev + 1;
        });
      }, 100); // 100ms per point
    } else {
      clearInterval(playbackTimerRef.current);
    }
    return () => clearInterval(playbackTimerRef.current);
  }, [isPlaying, historyPoints]);
`;
code = code.replace(
  '// 4. Cleanup map on unmount',
  playbackEffect + '\n  // 4. Cleanup map on unmount'
);

// Update route polyline drawing to respect playback mode
code = code.replace(
  `const routeCoords = historyPoints.map((p) => [p.latitude, p.longitude] as [number, number]);`,
  `const displayPoints = isPlaybackMode && historyPoints.length > 0 
          ? historyPoints.slice(0, playbackIndex + 1) 
          : historyPoints;
        const routeCoords = displayPoints.map((p) => [p.latitude, p.longitude] as [number, number]);`
);

// And update the marker if playback
code = code.replace(
  `if (v.vehicle_no === selectedVehicleNo) {
            isSelected = true;
          }`,
  `if (v.vehicle_no === selectedVehicleNo) {
            isSelected = true;
          }
          let markerLat = v.latitude;
          let markerLng = v.longitude;
          let markerSpeed = v.speed;
          
          if (isSelected && isPlaybackMode && historyPoints.length > 0) {
            const currentPt = historyPoints[playbackIndex];
            if (currentPt) {
               markerLat = currentPt.latitude;
               markerLng = currentPt.longitude;
               markerSpeed = currentPt.speed;
            }
          }`
);

// replace lat, lng, speed in marker
code = code.replace(
  `L.marker([v.latitude, v.longitude], {`,
  `L.marker([markerLat, markerLng], {`
);

fs.writeFileSync('src/components/GpsFleetPanel.tsx', code);
console.log('Playback state logic patched');