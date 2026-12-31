# Battery Smart — Right Battery. Right Driver.

A station-side swap decision console built for Battery Smart Hackathon, Track 1. The frontend is React + Vite + Tailwind CSS + Framer Motion; the backend is FastAPI.

## What works

- Live inventory is served by `GET /api/inventory` (10 seeded batteries).
- `POST /api/recommend` calculates range, eligibility, ranking, candidate score breakdown, backend latency, explanation, and fallback options.
- `POST /api/confirm-swap` logs confirmed handovers in memory.
- `POST /api/ops-alert` logs range-gap alerts in memory.
- Short, normal, and long-trip demo presets; the long-trip preset triggers fallback against the seeded inventory.
- Client-measured request round-trip latency is displayed in the decision console.
- Dark/light theme preference persists in browser local storage.
- Responsive layout, reveal-on-scroll, candidate score expansion, and fallback alert confirmation.

> This is a hackathon prototype with seeded demo inventory and in-memory event logs. Restarting the backend resets handovers and operations alerts. Station availability and impact figures are illustrative, not live Battery Smart operational data.

## Project structure

```text
battery-smart-console/
├── backend/
│   ├── main.py
│   └── requirements.txt
├── frontend/
│   ├── .env.example
│   ├── index.html
│   ├── package.json
│   ├── postcss.config.js
│   ├── tailwind.config.js
│   ├── vite.config.js
│   └── src/
│       ├── App.jsx
│       ├── index.css
│       └── main.jsx
└── README.md
```

## Run locally

Use two terminals.

### 1. Backend

```bash
cd backend
python -m venv .venv
# Windows PowerShell:
.venv\\Scripts\\Activate.ps1
# macOS / Linux:
# source .venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --reload
```

API: `http://127.0.0.1:8000`  
Interactive API docs: `http://127.0.0.1:8000/docs`

### 2. Frontend

```bash
cd frontend
npm install
# Optional: copy .env.example to .env and set VITE_API_BASE_URL
npm run dev
```

Open the Vite URL shown in the terminal (normally `http://localhost:5173`).

## Demo flow

1. Choose **NORMAL** and click **Get Recommendation**. The API uses 40 km P90 × 1.2 = 48 km required range and returns a ranked eligible pack.
2. Expand candidate rows to inspect the score components and rejection reasons.
3. Click **Confirm Swap**. The handover is logged by the backend and the live session counter increments.
4. Click **Simulate Fallback Scenario**. The 75 km P90 trip needs 90 km; the seeded local inventory cannot clear the additional 10% eligibility reserve, so the three fallback actions appear.
5. Click **Alert Ops** to log the range-gap event.

## Decision logic

For each battery:

```text
age_factor = max(0.7, 1 - cycles / 2500)
estimated_range_km = rated_range_km * (soc/100) * (soh/100) * age_factor
required_range_km = round(P90_trip_km * 1.2)
eligible = estimated_range_km >= required_range_km * 1.1
```

For short trips (P90 ≤ 25 km), the engine deliberately assigns the weakest eligible pack first to preserve high-health packs for longer routes. For normal/long eligible trips, packs are ranked by **SOH descending**, then **cycles remaining ascending**. The score shown in candidate detail is a transparent supporting score; the selection order is returned by the API.

## Deploy

- **Backend (Render/Railway):** deploy the `backend` directory as a Python web service. Build command: `pip install -r requirements.txt`. Start command: `uvicorn main:app --host 0.0.0.0 --port $PORT`.
- **Frontend (Vercel):** deploy the `frontend` directory. Build command: `npm run build`. Output directory: `dist`. Set `VITE_API_BASE_URL` to the deployed backend origin.
- For production, replace permissive CORS with your exact frontend origin and replace in-memory data with persistent storage.
