# DocModify Studio — Exact-Format AI Document Editor

![DocModify Studio Showcase](frontend/public/demos/studio-showcase.jpg)

An **iLovePDF-inspired document studio** paired with an **Antigravity IDE-style AI Assistant** for modifying **PDF, Scanned/Vector-Outlined PDF, Word (`.docx`), Excel (`.xlsx`), PowerPoint (`.pptx`), and Images (`.png`, `.jpg`, `.jpeg`, `.webp`)** while preserving exact **font family, point size, color, inline spacing, and layout**.

---

## Live Product Walkthrough & Video

![DocModify Studio Walkthrough](docs/media/docmodify-demo.gif)

- **1080p Launch Demo Video (Ready for LinkedIn / Social Publishing)**: [`docs/media/docmodify-studio-promo.mp4`](docs/media/docmodify-studio-promo.mp4)

### App Screenshots

| Homepage Hero (Coral-Rose & Mint Theme) | Interactive Before / After Showcase |
| :---: | :---: |
| ![Home Hero](docs/media/01-home-hero.png) | ![Home Showcase](docs/media/02-home-showcase.png) |

| Animated Mascot Login (Eye Tracking) | Password Privacy Mode (Eyes Covered) |
| :---: | :---: |
| ![Animated Login](docs/media/03-animated-login.png) | ![Privacy Mode](docs/media/04-animated-login-privacy.png) |

| Live Document Studio + AI Assistant | PDF Utilities Hub |
| :---: | :---: |
| ![Live Studio](docs/media/05-studio-editor.png) | ![PDF Tools](docs/media/06-pdf-tools.png) |

---

## Visual Showcase

| Vector PDF Exact Edit (Before -> After) | Mixed PDF + Image OCR Edit (Before -> After) |
| :---: | :---: |
| ![Vector Before](frontend/public/demos/vector-before.png) ![Vector After](frontend/public/demos/vector-after.png) | ![Mixed Before](frontend/public/demos/mixed-before.png) ![Mixed After](frontend/public/demos/mixed-after.png) |

| Embedded PDF Image Replacement (Before -> After) |
| :---: |
| ![Replace Before](frontend/public/demos/replace-before.png) ![Replace After](frontend/public/demos/replace-after.png) |

---

## Ready-to-Test Sample Files (`samples/`)

Try uploading any file from [`samples/`](samples/) right after starting the app:
- [`samples/Sample_Project_Synopsis.pdf`](samples/Sample_Project_Synopsis.pdf) — Multi-style capstone project report PDF
- [`samples/Sample_Lab_Report.docx`](samples/Sample_Lab_Report.docx) — Formatted academic lab report Word doc with tables & styled runs
- [`samples/Sample_Experiment_Data.xlsx`](samples/Sample_Experiment_Data.xlsx) — Styled Excel lab benchmarks workbook with `=AVERAGE()` formulas
- [`samples/Sample_Seminar_Deck.pptx`](samples/Sample_Seminar_Deck.pptx) — PowerPoint presentation deck with styled shapes
- [`samples/Sample_Campus_Notice.png`](samples/Sample_Campus_Notice.png) — High-contrast notice image for OCR editing

---

## Key Features

### 1. Exact "Same-to-Same" Format Preservation
- **PDF (`.pdf`)**:
  - Reuses the document's own embedded font subsets (`.ttf`, `.otf`, `.cff`, and Type1 `.pfa`/`.pfb` such as LaTeX `LMRoman`) whenever required glyphs exist in the file.
  - Falls back to **115+ bundled Google Fonts** (`.ttf`) in `backend/fonts/` or user-uploaded custom fonts (`backend/fonts/custom/`), matching serif, sans-serif, grotesque, and monospace metrics at the exact original point size and color.
  - Tracks exact typographic advance across multi-match inline replacements so adjacent text, numbers, slashes, and right-aligned columns never overlap.
  - **Scanned & Vector-Outlined PDFs**: 250 DPI OCR via RapidOCR + word-cluster sub-slice matching + selective vector redaction preserves surrounding scripts (including Devanagari/Hindi), logos, and QR codes cleanly.
  - **Mixed Pages & Embedded Images**: Detects text inside embedded raster images on PDF pages and lets you replace embedded images directly.
- **Word (`.docx`)**: XML run-level (`w:r` / `w:rPr`) cross-run matching and replacement preserving exact run formatting across paragraphs, tables, headers, and footers.
- **Excel (`.xlsx`)**: Preserves `cell.font`, `cell.fill`, `cell.border`, `cell.alignment`, `cell.number_format`, and formula integrity across worksheets.
- **PowerPoint (`.pptx`)**: Preserves `run.font` attributes across slide shapes and table cells.
- **Standalone Images (`.png`, `.jpg`, `.jpeg`, `.webp`)**: OCR-based sub-box text editing matching sampled foreground/background RGB and font sizing.

### 2. AI Composer, Click-on-Page & Batch Editing
- **Smart Local Engine (Zero API Key Needed)**: Deterministic natural-language parser handling multi-clause prompts, fuzzy typo resolution, shorthand updates (`track -> Final Submission`), cell updates (`set cell B4 to 98.2`), insertions, and deletions.
- **Gemini 2.5 Flash & OpenAI Support**: Built-in `GEMINI_API_KEY` backend support plus optional user-provided `OpenAI` key (`gpt-4o-mini` / `gpt-4o`) inside the dark assistant sidebar.
- **Direct Click-on-Document Editing**: Click any line directly on the live page preview to replace text immediately, with full multi-version **Undo / Redo** history.
- **Batch Rules & Placeholder Templates**: Detect `{{placeholders}}` and generate customized PDFs in bulk.

### 3. PDF Utilities, Vault, Auth & Owner Analytics
- **PDF Utility Suite (`/tools`)**: Merge PDFs, Split PDFs, Compress PDFs, PDF ↔ Word, Organize Pages, Digital Stamp / Signature, and Export Pages as PNG/JPG ZIP.
- **Auth & SQLite Document Vault (`/dashboard`, `/login`, `/register`)**: Email/Password registration + **Google OAuth 2.0**, user-isolated upload history, activity logs, and version tracking stored in SQLite (`app.db`).
- **Owner Admin Registry (`/admin`)**: Restricted admin dashboard (configured via `DOCMODIFY_ADMIN_EMAILS`) displaying registered Gmail/local user records, login counts, edit activity, role management, and CSV export.

---

## Project Structure

```text
.
├── backend/
│   ├── app/
│   │   ├── main.py                  # FastAPI entrypoint, CORS, auth/doc/tool/admin routes
│   │   ├── models.py                # Pydantic request & response schemas
│   │   └── services/
│   │       ├── ai_planner.py        # Smart Local Engine + Gemini / OpenAI edit planner
│   │       ├── auth_service.py      # SQLite users/docs/activity store, JWT & Google OAuth
│   │       ├── font_manager.py      # Embedded, custom, library (115+ TTF) & OS font matcher
│   │       ├── pdf_editor.py        # Exact-format PDF engine (embedded subsets + redaction)
│   │       ├── ocr_editor.py        # 250 DPI RapidOCR selective vector & image editor
│   │       ├── docx_editor.py       # Run-level Word (.docx) modifier
│   │       ├── xlsx_editor.py       # Style-preserving Excel (.xlsx) modifier
│   │       ├── pptx_editor.py       # Slide shape/table PowerPoint (.pptx) modifier
│   │       ├── advanced_pdf.py      # Page organizer, stamps, image replacement, ZIP export
│   │       └── pdf_tools.py         # Merge, Split, Compress, PDF <-> Word
│   ├── fonts/                       # 115+ bundled Google Fonts (.ttf)
│   ├── tests/test_editors.py        # Backend pytest unit & integration suite
│   ├── Dockerfile                   # Production Docker container for Render / Railway / Fly.io
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   ├── src/
│   │   ├── app/                     # Next.js App Router pages (/, /studio, /tools, /fonts, /dashboard, /admin, /login, /register)
│   │   ├── components/              # Interactive Studio, AI Composer, Before/After showcase, Navbar
│   │   ├── lib/api.ts               # Typed API client with Bearer token auth
│   │   └── types/doc.ts
│   ├── vercel.json                  # Vercel Next.js project configuration
│   ├── package.json
│   └── .env.example
├── samples/                         # Ready-to-test sample PDF, DOCX, XLSX, PPTX & PNG files
├── render.yaml                      # Render Blueprint for Dockerized FastAPI backend
├── .gitignore
└── README.md
```

---

## Local Development

### Prerequisites
- **Python 3.11+** (tested with Python 3.12 / 3.14)
- **Node.js 20+** and `npm`

### 1. Backend Setup (`http://127.0.0.1:8000`)

#### Windows (PowerShell)
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
Copy-Item .env.example .env
.\.venv\Scripts\uvicorn.exe app.main:app --reload --host 127.0.0.1 --port 8000
```

#### macOS / Linux
```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cp .env.example .env
.venv/bin/uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

### 2. Frontend Setup (`http://localhost:3000`)

#### Windows (PowerShell)
```powershell
cd frontend
npm.cmd install
Copy-Item .env.example .env.local
npm.cmd run dev
```

#### macOS / Linux
```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev
```

---

## Environment Variables

### Backend (`backend/.env`)
| Variable | Required | Description |
| --- | --- | --- |
| `DOCMODIFY_AUTH_SECRET` | Yes (Prod) | Random secret string used to sign session tokens |
| `DOCMODIFY_ADMIN_EMAILS` | Optional | Comma-separated owner emails allowed to access `/admin` |
| `GOOGLE_CLIENT_ID` | Optional | Google Cloud OAuth 2.0 Web Client ID for "Continue with Google" |
| `GEMINI_API_KEY` | Optional | Google Gemini API key for Gemini planning |
| `OPENAI_API_KEY` | Optional | Server-wide OpenAI key (users can also rely on Smart Local Engine) |
| `DOCMODIFY_STORAGE_DIR` | Optional | Custom writable path for uploads & `app.db` (e.g., `/app/storage`) |
| `ALLOWED_ORIGINS` | Optional | Comma-separated CORS origins in prod (e.g., `https://your-app.vercel.app`) |

### Frontend (`frontend/.env.local`)
| Variable | Required | Description |
| --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | Yes | Public URL of FastAPI backend (default `http://127.0.0.1:8000`) |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Optional | Same Google OAuth 2.0 Web Client ID as backend `GOOGLE_CLIENT_ID` |

---

## Running Verification Tests

### Backend Tests (`pytest`)
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

### Frontend Typecheck & Production Build
```powershell
cd frontend
npx.cmd tsc --noEmit
npm.cmd run build
```

---

## Hosting on GitHub

> Note: Keep secrets and uploaded user files out of Git. `.gitignore` already excludes `backend/.env`, `frontend/.env.local`, `backend/storage/`, `backend/fonts/custom/`, `backend/.venv/`, `frontend/node_modules/`, and `frontend/.next/`.

```powershell
# Run from the project root directory
git status
git add .
git commit -m "Initial release: DocModify Studio ready for GitHub and cloud hosting"
git branch -M main
git remote add origin https://github.com/<your-username>/<your-repo>.git
git push -u origin main
```

---

## Hosting on Vercel + Cloud Backend

### Why Separate Frontend & Backend?
- **Frontend (`frontend/`)** is a standard **Next.js 16** app and deploys natively on **Vercel**.
- **Backend (`backend/`)** bundles `PyMuPDF`, `RapidOCR`, `ONNX Runtime`, `Pillow`, and 115+ `.ttf` font files (~44 MB), which exceeds Vercel's 250 MB serverless function bundle limit. Deploying the provided `backend/Dockerfile` on **Render**, **Railway**, or **Fly.io** gives full support for PDF rendering, 250 DPI OCR, and persistent file storage.

### Step 1: Deploy Backend (Render / Railway / Docker)
1. **Render (Recommended via Blueprint)**:
   - In Render, click **New + -> Blueprint** and connect your GitHub repository (`render.yaml` is automatically detected).
   - Set secret env vars in Render dashboard:
     - `DOCMODIFY_AUTH_SECRET`: auto-generated or strong secret
     - `ALLOWED_ORIGINS`: set after Step 2 to your Vercel URL (e.g. `https://your-app.vercel.app`)
     - Optional: `GOOGLE_CLIENT_ID`, `GEMINI_API_KEY`, `DOCMODIFY_ADMIN_EMAILS`
   - Optional: Attach a Render Persistent Disk mounted at `/app/storage` (`DOCMODIFY_STORAGE_DIR=/app/storage`) so user uploads and `app.db` survive restarts.
   - Wait until health check `/api/health` returns `200 OK`, and copy your backend URL (e.g., `https://docmodify-backend.onrender.com`).

### Step 2: Deploy Frontend on Vercel
1. Go to [vercel.com/new](https://vercel.com/new) and import your GitHub repository.
2. Under **Configure Project -> Root Directory**, click **Edit** and select **`frontend`**.
3. Framework Preset will auto-detect **Next.js** (also specified in `frontend/vercel.json`).
4. Add Environment Variables:
   - `NEXT_PUBLIC_API_URL` = `https://docmodify-backend.onrender.com` *(no trailing slash)*
   - `NEXT_PUBLIC_GOOGLE_CLIENT_ID` = `<your-google-client-id>.apps.googleusercontent.com` *(optional)*
5. Click **Deploy**.

### Step 3: Post-Deploy Checklist
1. Update **`ALLOWED_ORIGINS`** on your backend (Render/Railway) from `*` to your deployed Vercel origin: `https://your-app.vercel.app`.
2. If using **Google Sign-In**, open Google Cloud Console -> Credentials -> OAuth 2.0 Web Client and add `https://your-app.vercel.app` under **Authorized JavaScript origins**.
