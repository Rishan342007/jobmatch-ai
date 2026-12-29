# Deploying JobMatch AI to Streamlit Community Cloud

This guide takes the project from a folder on your laptop to a public link you can
put in your report. It uses only free services: GitHub (code) and Streamlit
Community Cloud (hosting). No card, no server, no paid plan.

Time needed: about 20 minutes the first time.

---

## 0. What you need first

- A GitHub account (free): https://github.com/join
- A Streamlit Community Cloud account (free): https://share.streamlit.io
  Sign in with "Continue with GitHub" - that links the two accounts.
- The project zip: `jobmatch-ai-source.zip`

---

## 1. Check the project runs on your machine

Do this once before pushing, so any error is easy to see.

```bash
# unzip the project
unzip jobmatch-ai-source.zip
cd jobmatch-ai

# optional but recommended: a virtual environment
python -m venv .venv
# Windows:
.venv\Scripts\activate
# macOS / Linux:
source .venv/bin/activate

# install and run
pip install -r requirements.txt
streamlit run app.py
```

A browser opens at http://localhost:8501. Sign up with any email and password you
like (it stays on your machine), or press "Continue as guest".

If that works, the same code will work on the cloud.

---

## 2. Create an empty GitHub repository

1. Go to https://github.com/new
2. Repository name: `jobmatch-ai`
3. Visibility: **Public** (Streamlit Community Cloud's free tier needs a public repo)
4. Do **not** tick "Add a README" - you already have one
5. Click **Create repository**

GitHub then shows a page with commands. Keep it open.

---

## 3. Push the code

Run these in the project folder (the one with `app.py`):

```bash
git init
git add .
git commit -m "JobMatch AI Agent - initial commit"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/jobmatch-ai.git
git push -u origin main
```

Replace `YOUR-USERNAME` with your GitHub username.

If git asks for a password, it wants a **personal access token**, not your account
password: GitHub → Settings → Developer settings → Personal access tokens →
Tokens (classic) → Generate new token → tick `repo` → copy it and paste it as the
password. (GitHub removed password login for git in 2021.)

What must be in the repo (all of it already is):

```
app.py                 requirements.txt      .streamlit/config.toml
jobmatch/              samples/              docs/           README.md
```

What must NOT be in the repo: the `.jobmatch/` folder. It holds local accounts,
profiles and the tracker database. It is created automatically on first run and is
already ignored.

---

## 4. Deploy on Streamlit Community Cloud

1. Go to https://share.streamlit.io and click **Create app** (top right)
2. Choose **Deploy a public app from GitHub**
3. Fill in:
   - Repository: `YOUR-USERNAME/jobmatch-ai`
   - Branch: `main`
   - Main file path: `app.py`
   - App URL: pick something like `jobmatch-ai-yourname`
4. Open **Advanced settings** only if you want the optional AI key (step 5).
5. Click **Deploy**

First build takes 2-4 minutes. When it finishes you get a public URL such as
`https://jobmatch-ai-yourname.streamlit.app` - that is the link for your report.

The app works with no secrets at all: matching, ATS scoring, the tracker, the
chat assistant, the PDF exports and all five languages are computed locally.

---

## 5. Optional: add the AI key (JOBMATCH_LLM_KEY)

Without a key the chat uses the built-in rule-based planner and says so
("Planner: local rules"). With a key it uses an LLM planner instead. Everything
else behaves the same.

1. In Streamlit Cloud open your app → **⋮** menu → **Settings** → **Secrets**
2. Paste:

```toml
JOBMATCH_LLM_KEY = "your-key-here"
```

3. Click **Save**. The app restarts by itself.

The code reads the key with `st.secrets.get("JOBMATCH_LLM_KEY")` and falls back to
the local planner when it is missing, so a wrong or expired key never breaks the app.

For local development put the same line in `.streamlit/secrets.toml`. That file is
git-ignored; never commit it.

---

## 6. Updating the deployed app

```bash
git add .
git commit -m "describe the change"
git push
```

Streamlit Cloud watches the branch and redeploys automatically in about a minute.
You can also press **Reboot** in the app menu.

---

## 7. Common errors and what they mean

| What you see | Why | Fix |
| --- | --- | --- |
| `ModuleNotFoundError: No module named 'streamlit'` | requirements file not found at the repo root | `requirements.txt` must sit next to `app.py` |
| `ModuleNotFoundError: No module named 'jobmatch'` | the `jobmatch/` folder was not pushed (check `.gitignore`) | `git add jobmatch && git commit -m "add package" && git push` |
| `Error: Your app is having trouble loading` / `Oh no` | the script crashed on the first run | open **Manage app** → logs, the traceback names the line |
| App sleeps after a while | free tier sleeps idle apps | open the URL to wake it (about 30 seconds) |
| `StreamlitAPIException: st.set_page_config` | `st.set_page_config` is not the first Streamlit call | it must stay the first call in `app.py` |
| Chat says "Planner: local rules" | no `JOBMATCH_LLM_KEY` secret | add the secret (step 5) or ignore it - local rules are a supported mode |
| Login does not stick after a refresh | the session token is kept in the URL (`?s=...`) | use the same URL the app gives you; do not strip the query string |
| "That email already has an account" | you signed up before on this deployment | log in instead, or use another email |
| Charts look empty on the tracker | no applications saved yet | add one from a job page → "Save to tracker" |
| PDF download does nothing | pop-up blocked | allow pop-ups for the app domain |

---

## 8. Where the data lives on the cloud

Streamlit Community Cloud gives each app a temporary filesystem. Files the app
writes (accounts, profiles, tracker, memory) survive while the app is running and
across normal restarts, but a **reboot of the container can clear them**. That is
fine for a college demo: the demo data reseeds from `samples/` and the bundled
42-posting dataset.

For a version that keeps accounts forever you would point the same code at a
managed Postgres database (Streamlit Cloud offers one in app settings). That is
outside the scope of this project; the code keeps all storage behind
`jobmatch/store.py`, so it is the only file that would change.

---

## 9. Deploy checklist

- [ ] `pip install -r requirements.txt && streamlit run app.py` works locally
- [ ] repo is public and contains `app.py`, `requirements.txt`, `jobmatch/`
- [ ] `.jobmatch/` is not committed
- [ ] app deploys and shows the sign-in screen
- [ ] sign up, log in, log out, guest mode all work on the public URL
- [ ] the public URL is pasted into the report and the README
