# Cottonwood Station Dashboard

  Live meteorological dashboard for Cottonwood Station, Cottonwood, Alabama (31.05°N 85.30°W).

  ## Features
  - Live Google Sheets CSV telemetry feed (21k+ readings)
  - Atmospheric sounding parameters from Open-Meteo GFS model (CAPE, CIN, dew point, shear, SRH)
  - Storm risk scoring (0–5 scale: None → Extreme)
  - Storm event log with confidence tiers
  - Live animated NEXRAD radar panel (KEOX Fort Rucker, via RainViewer)
  - Wind rose, anomaly/alert panel, KPI cards, trend charts
  - Imperial/metric unit toggle, dark mode, mobile-friendly
  - pnpm monorepo: Express API server + React/Vite dashboard

  ## Stack
  - **Frontend**: React 18 + Vite + Tailwind CSS + shadcn/ui + Recharts + React-Leaflet
  - **Backend**: Express (TypeScript) + esbuild
  - **Data**: Google Sheets CSV, Open-Meteo GFS, RainViewer radar tiles
  - **Monorepo**: pnpm workspaces

  ## Quick Start
  ```bash
  pnpm install
  # Terminal 1 — API server (port 8080)
  pnpm --filter @workspace/api-server run dev
  # Terminal 2 — Dashboard (Vite dev server)
  pnpm --filter @workspace/weather-dashboard run dev
  ```

  ## Environment Variables
  | Variable | Required | Description |
  |----------|----------|-------------|
  | `PORT` | Yes (API server) | Port for the Express server (set by Replit automatically) |
  | `LOG_LEVEL` | No | Pino log level (default: `info`) |

  All other external services (Open-Meteo, RainViewer, Google Sheets CSV) are **public APIs — no API keys required**.

  ## External APIs
  | Service | URL | Auth | Purpose |
  |---------|-----|------|---------|
  | Open-Meteo GFS | `historical-forecast-api.open-meteo.com` | None | Atmospheric sounding (CAPE, CIN, shear, SRH, dew point) |
  | Google Sheets CSV | `docs.google.com/spreadsheets/.../export?format=csv` | None (public sheet) | Live station telemetry |
  | RainViewer | `api.rainviewer.com/public/weather-maps.json` | None | NEXRAD radar frame URLs |
  | CartoDB Basemap | `basemaps.cartocdn.com` | None | Map tiles (light + dark) |

  ## Deployment (Replit)
  Click **Publish** in the Replit workspace. The platform builds both artifacts and serves them via autoscale deployment.
  