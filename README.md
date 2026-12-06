# MedSupply

Medicine supply planning for a four-facility network: stock-out forecasts, expiry risk,
transfer proposals and purchase planning. All data is simulated and every action needs approval.

## Run (Windows PowerShell)
    cd medsupply-ai
    python -m venv .venv
    .venv\Scripts\activate
    pip install -r requirements.txt
    python -m uvicorn backend.main:app --port 8000
Open http://127.0.0.1:8000  (or just double-click start.bat)

macOS/Linux: `source .venv/bin/activate` instead of the activate line above.

## What is in the box
- `backend/` FastAPI + SQLite + numpy (auto-seeded on first start).
- `frontend/` the **prebuilt** site (landing page at `/`, dashboard at `/#/app`). No Node needed to run it.
- `web/` React + Vite source. To edit the UI: `cd web && npm install && npm run build` (outputs to `frontend/`), or `npm run dev` with the backend running.

## Resources used
- React Bits (reactbits.dev, source: github.com/DavidHDev/react-bits): CountUp, BlurText, ShinyText and Aurora, copied into `web/src/rb/`.
- MotionSites (motionsites.ai): its landing-page pattern (floating pill nav, animated full-bleed hero, live stat strip) guides the landing page. Its templates are paid prompts, so none were copied.
- Unsloth (github.com/unslothai/unsloth): serve a local model with Unsloth Studio/Desktop, then set `UNSLOTH_MODEL` (and `UNSLOTH_BASE_URL`, default `http://127.0.0.1:8888/v1`) so explanations are worded by your own model. Check Unsloth's API docs for your port and model name.

## How it works
- Forecast: daily use = 50% last-7-day average + 50% projected 30-day linear trend.
- Days left = stock / daily use. Critical <= 4, Warning <= 7.
- Reorder point = use x lead time + 1.65 x std-dev x sqrt(lead time).
- Wastage per batch (earliest expiry first) = batch qty - use before expiry.
- Transfers: deficit lines (<= 7 days) are matched to facilities with > 14 days cover or
  expiring stock, within 55 km, using only batches that outlast the trip by 5+ days.
- Optional wording refinement: set OPENAI_API_KEY or GEMINI_API_KEY. Without a key the
  built-in rules engine writes the explanations, fully offline.
- "Advance one day" plays a day of consumption, delivers due purchase orders and discards expired
  batches. "Demand surge" lifts the selected medicine by 60% across the network. "Reset data" reseeds.
