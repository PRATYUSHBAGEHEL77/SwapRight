# Right Battery, Right Driver
Backend: `cd backend && pip install -r requirements.txt && uvicorn main:app --reload`
Frontend (second terminal): `cd frontend && npm install && npm run dev`, then open http://localhost:5173

## Rules
- required = round(P90 x 1.2); eligible if estimate >= required x 1.1
- estimate = rated x SOC x SOH x max(0.7, 1 - cycles/2500) x vehicle factor
- Pick the lowest-SOH eligible battery, then fewest cycles remaining
- Cycle life of 1500, vehicle factors, stations and batteries are made-up demo values
- Metrics come from a seeded simulation, not field data

## Deploy
- Render/Railway: root `backend`, start `uvicorn main:app --host 0.0.0.0 --port $PORT`, set `CORS_ORIGINS` to the Vercel URL
- Vercel: root `frontend`, preset Vite, set `VITE_API_URL` to the backend URL
