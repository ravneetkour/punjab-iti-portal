# Punjab ITI Student Registration & Classification Portal

Official portal for collecting student details across Punjab ITIs (all 23 districts) with instant multi-dimensional classification, 2D Cross-Tab Matrix, interactive 23-district Punjab map, A4 PDF slips, Excel/CSV export, and full Admin control.

## Quick Local Run (Python + SQLite)
```bash
python server.py
```
Open `http://127.0.0.1:8080/`

## Deploying Publicly via GitHub

### Option 1: Full-Stack Public Link (GitHub + Render Free Tier)
1. Push this repository to GitHub (`main` branch).
2. Create a Web Service on [Render](https://render.com) connected to your GitHub repo (`render.yaml` is included).
3. Share your public Render URL (`https://your-app.onrender.com`) so students can register from anywhere and the Admin sees all submissions centrally.

### Option 2: GitHub Pages + Google Sheets Shared Backend
1. Push this repository to GitHub (`main` branch) and enable **Settings → Pages → Source: GitHub Actions** (`.github/workflows/pages.yml` is included).
2. To store registrations from all devices centrally, deploy `google_apps_script.gs` as a Google Apps Script Web App and save its URL in `DEFAULT_CLOUD_API_URL` in `script.js` (or via **Admin Settings**).

## Admin Access
- Click **🔐 Admin** in the top navigation bar.
- Initial default credentials: `admin` / `PunjabITI@2026` (change immediately in **⚙️ Admin Settings → Update Admin Login & Password**).
