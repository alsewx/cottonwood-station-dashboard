import { useEffect, useState, useRef, useCallback } from "react";
import { MapContainer, TileLayer, Circle, Popup } from "react-leaflet";
import "leaflet/dist/leaflet.css";

const COTTONWOOD: [number, number] = [31.05, -85.30];
const KEOX: [number, number] = [31.4605, -85.4596];
const RAINVIEWER_API = "https://api.rainviewer.com/public/weather-maps.json";
const REFRESH_MS = 2 * 60 * 1000;
const FRAME_MS   = 700;

interface RVFrame { time: number; path: string; }
interface RVData  { host: string; past: RVFrame[]; nowcast: RVFrame[]; }

function formatTs(unix: number): string {
  return new Date(unix * 1000).toLocaleTimeString("en-US", {
    hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true,
  });
}

interface Props {
  isDark?: boolean;
}

export function RadarPanel({ isDark = false }: Props) {
  const [frames,  setFrames]  = useState<RVFrame[]>([]);
  const [host,    setHost]    = useState("");
  const [frameIdx, setFrameIdx] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [fetchedAt, setFetchedAt] = useState<string | null>(null);
  const [error,   setError]   = useState<string | null>(null);
  const [opacity, setOpacity] = useState(0.8);

  const playRef = useRef(playing);
  playRef.current = playing;
  const frameRef = useRef(frameIdx);
  frameRef.current = frameIdx;

  const fetchFrames = useCallback(async () => {
    try {
      const res = await fetch(RAINVIEWER_API, { cache: "no-store" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json() as { host: string; radar: { past: RVFrame[]; nowcast?: RVFrame[] } };
      const past = data.radar.past ?? [];
      const nowcast = data.radar.nowcast ?? [];
      const all = [...past, ...nowcast];
      setHost(data.host);
      setFrames(all);
      setFrameIdx(all.length - 1);
      setFetchedAt(new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", second: "2-digit", hour12: true }));
      setError(null);
    } catch (e) {
      setError(String(e instanceof Error ? e.message : e));
    }
  }, []);

  useEffect(() => {
    fetchFrames();
    const id = setInterval(fetchFrames, REFRESH_MS);
    return () => clearInterval(id);
  }, [fetchFrames]);

  useEffect(() => {
    if (!playing || frames.length === 0) return;
    const id = setInterval(() => {
      setFrameIdx(i => {
        const next = i + 1;
        if (next >= frames.length) { return 0; }
        return next;
      });
    }, FRAME_MS);
    return () => clearInterval(id);
  }, [playing, frames.length]);

  const currentFrame = frames[frameIdx];
  const radarUrl = currentFrame
    ? `${host}${currentFrame.path}/512/{z}/{x}/{y}/2/1_1.png`
    : null;

  const baseTile = isDark
    ? "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
    : "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png";

  const baseAttr = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/">CARTO</a>';
  const rvAttr   = 'Radar: <a href="https://rainviewer.com/">RainViewer</a>';

  return (
    <div className="flex flex-col h-full">
      {/* Controls bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1 pb-2">
        <div className="flex items-center gap-2 flex-wrap">
          {/* Play/Pause */}
          <button
            onClick={() => setPlaying(p => !p)}
            className="flex items-center gap-1.5 text-[12px] font-medium px-2.5 py-1 rounded-md transition-colors"
            style={{
              backgroundColor: playing ? "rgba(59,130,246,0.12)" : "rgba(100,116,139,0.10)",
              color: playing ? "#3b82f6" : "#64748b",
              border: `1px solid ${playing ? "rgba(59,130,246,0.25)" : "rgba(100,116,139,0.20)"}`,
            }}
          >
            {playing ? (
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
                <rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>
              </svg>
            ) : (
              <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="currentColor">
                <polygon points="5,3 19,12 5,21"/>
              </svg>
            )}
            {playing ? "Pause" : "Play"}
          </button>

          {/* Frame scrubber */}
          {frames.length > 1 && (
            <input
              type="range" min={0} max={frames.length - 1} value={frameIdx}
              onChange={e => { setPlaying(false); setFrameIdx(Number(e.target.value)); }}
              className="w-24 sm:w-36 accent-blue-500"
            />
          )}

          {/* Current frame time */}
          {currentFrame && (
            <span className="text-[12px] font-mono" style={{ color: "#3b82f6" }}>
              {formatTs(currentFrame.time)}
              {frameIdx === frames.length - 1 && <span className="ml-1 text-green-500 font-semibold">LIVE</span>}
            </span>
          )}
        </div>

        <div className="flex items-center gap-3">
          {/* Opacity slider */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] text-muted-foreground hidden sm:inline">Opacity</span>
            <input
              type="range" min={20} max={100} value={Math.round(opacity * 100)}
              onChange={e => setOpacity(Number(e.target.value) / 100)}
              className="w-16 accent-blue-500"
            />
          </div>

          {/* Refresh button */}
          <button
            onClick={fetchFrames}
            className="text-[11px] px-2 py-1 rounded transition-colors"
            style={{ color: "#64748b", backgroundColor: "rgba(100,116,139,0.08)" }}
            title="Fetch latest frames"
          >
            ↺ Refresh
          </button>

          {fetchedAt && (
            <span className="text-[11px] text-muted-foreground hidden md:inline">Updated {fetchedAt}</span>
          )}
        </div>
      </div>

      {/* Frame progress dots */}
      {frames.length > 1 && (
        <div className="flex items-center gap-0.5 px-1 pb-2">
          {frames.map((f, i) => (
            <button
              key={f.time}
              onClick={() => { setPlaying(false); setFrameIdx(i); }}
              className="rounded-full transition-all"
              style={{
                width: i === frameIdx ? 8 : 5,
                height: i === frameIdx ? 8 : 5,
                backgroundColor: i === frameIdx ? "#3b82f6"
                  : i === frames.length - 1 ? "#22c55e"
                  : (isDark ? "rgba(255,255,255,0.2)" : "rgba(0,0,0,0.15)"),
              }}
              title={formatTs(f.time)}
            />
          ))}
        </div>
      )}

      {error && (
        <div className="text-xs text-red-500 px-1 pb-2">Radar fetch error: {error}</div>
      )}

      {/* Map */}
      <div className="relative rounded-lg overflow-hidden flex-1" style={{ minHeight: 340 }}>
        <MapContainer
          center={COTTONWOOD}
          zoom={8}
          minZoom={5}
          maxZoom={13}
          scrollWheelZoom
          style={{ width: "100%", height: "100%", minHeight: 340 }}
          zoomControl
        >
          {/* Base map */}
          <TileLayer url={baseTile} attribution={baseAttr} />

          {/* Radar overlay */}
          {radarUrl && (
            <TileLayer
              key={radarUrl}
              url={radarUrl}
              attribution={rvAttr}
              opacity={opacity}
              zIndex={10}
            />
          )}

          {/* KEOX radar range ring — 230 km nominal range */}
          <Circle
            center={KEOX}
            radius={230_000}
            pathOptions={{ color: "#94a3b8", weight: 1, fill: false, dashArray: "6 4", opacity: 0.5 }}
          >
            <Popup>KEOX — Fort Rucker NEXRAD<br/>Range: 230 km</Popup>
          </Circle>

          {/* Cottonwood station dot */}
          <Circle
            center={COTTONWOOD}
            radius={4_000}
            pathOptions={{ color: "#f97316", weight: 2, fillColor: "#f97316", fillOpacity: 0.9 }}
          >
            <Popup>Cottonwood Station<br/>31.05°N 85.30°W</Popup>
          </Circle>
        </MapContainer>

        {/* Legend */}
        <div
          className="absolute bottom-6 right-2 z-[1000] rounded-md px-2 py-1.5 text-[10px] space-y-0.5 pointer-events-none"
          style={{ backgroundColor: isDark ? "rgba(15,23,42,0.85)" : "rgba(255,255,255,0.88)", backdropFilter: "blur(4px)" }}
        >
          <div className="font-semibold text-[11px] mb-1" style={{ color: isDark ? "#f1f5f9" : "#1e293b" }}>dBZ</div>
          {[
            { color: "#00d4ff", label: "5–20 Light" },
            { color: "#00c800", label: "20–35 Moderate" },
            { color: "#ffff00", label: "35–45 Heavy" },
            { color: "#ff8800", label: "45–55 Very Heavy" },
            { color: "#ff0000", label: "55–65 Extreme" },
            { color: "#cc00cc", label: ">65 Hail" },
          ].map(({ color, label }) => (
            <div key={label} className="flex items-center gap-1">
              <span className="inline-block w-3 h-2 rounded-sm shrink-0" style={{ backgroundColor: color }} />
              <span style={{ color: isDark ? "#94a3b8" : "#475569" }}>{label}</span>
            </div>
          ))}
        </div>

        {/* KEOX label */}
        <div
          className="absolute z-[1000] pointer-events-none text-[10px] font-bold rounded px-1"
          style={{
            bottom: 52, left: 8,
            color: "#94a3b8",
            backgroundColor: isDark ? "rgba(15,23,42,0.75)" : "rgba(255,255,255,0.80)",
          }}
        >
          KEOX 230km
        </div>
      </div>

      <p className="text-[10px] text-muted-foreground mt-1.5 px-1">
        Base reflectivity · RainViewer · KEOX NEXRAD · Auto-refresh every 2 min
      </p>
    </div>
  );
}
