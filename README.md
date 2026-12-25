# Kissa

Turn conversations with friends and loved ones into comics you can hear.

## Part 1 — Run locally

Open two terminals in this repository.

Frontend:
```powershell
cd frontend
npm ci
npm run dev
```

Backend:
```powershell
cd backend
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --port 8000
```

Visit http://127.0.0.1:5173. The Vite proxy connects the API to port 8000.
The homepage, bilingual navigation, recall templates, consent and private
draft library are working. Drafts persist in a local SQLite database with
an HttpOnly collection cookie. The Supabase schema is supplied for the next
deployment configuration; hosted storage and Sarvam calls are pending.
No API keys are needed for this local milestone.

Production build: `npm --prefix frontend run build`.

Current design: [UI context](ui-context.md).
Earlier design reference: [initial homepage mockup](kissa-approved-ui.png).
Build milestones: [progress tracker](progress-tracker.md).

## Creator

Raghav Bhardwaj, student and creator of Kissa for the Call Family More
track of the Sarvam AI Year-End Hackathon.

[GitHub](https://github.com/RAGHAV2405AR) ·
[LinkedIn](https://www.linkedin.com/in/raghav-bhardwaj-a89013318) ·
[X](https://x.com/RAGHAVB24)
