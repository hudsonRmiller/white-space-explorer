# White Space Explorer

Map a research field's intellectual landscape and surface concrete unexplored
gaps as publishable hypotheses. Each hypothesis can be expanded into a full
research proposal with target journals, key papers to engage, and anticipated
results.

Built fully on free-tier services:

- **Gemini 2.5 Flash** (Google AI Studio free tier) — reasoning + JSON output
- **OpenAlex** (no key required) — citation-weighted academic literature
- **arXiv** (no key required) — recent preprints

No paid API calls. No credit card. Your only obligation is signing up for a
free Gemini key.

---

## Local setup (3 minutes)

### 1. Install

```bash
npm install
```

### 2. Get a Gemini API key

Go to https://aistudio.google.com/apikey, sign in with any Google account, and
click "Create API Key." No credit card required. The free tier includes
Gemini 2.5 Flash, which is what this app uses.

### 3. Configure environment

```bash
cp .env.example .env.local
```

Edit `.env.local`:

```
GOOGLE_API_KEY=your_key_from_step_2
CONTACT_EMAIL=your_real_email@example.com
```

The email is for OpenAlex's "polite pool" (faster, more reliable responses).
No verification — just include any valid address.

### 4. Run

```bash
npm run dev
```

Open http://localhost:3000.

---

## How it works

When you submit a field:

1. **Literature pull** — `/api/explore` queries OpenAlex (citation-ranked,
   2021–2026) and arXiv (most recent) in parallel for the field.
2. **Landscape mapping** — Gemini receives the structured corpus (titles,
   abstracts, citation counts, topic concepts, venues) and produces a
   landscape map: paradigms, recent shifts, active debates.
3. **Hypothesis generation** — same call returns 4 hypotheses tagged as
   methodological / theoretical / empirical / interdisciplinary, each with
   novelty and feasibility scores and a methodology sketch.

When you click "Develop into a full proposal":

4. **Proposal draft** — `/api/proposal` re-queries OpenAlex with a refined
   query (field + hypothesis title), then asks Gemini to draft a full
   proposal: background, research questions, methodology, anticipated
   results, target journals with fit rationales, key papers to engage,
   and risks/alternatives.

---

## Deploy to Vercel

```bash
npx vercel
```

Then add environment variables:

```bash
vercel env add GOOGLE_API_KEY        # paste, select all environments
vercel env add CONTACT_EMAIL          # paste, select all environments
vercel --prod                         # redeploy with the env
```

Or use the Vercel dashboard: Project → Settings → Environment Variables.

---

## File structure

```
.
├── app/
│   ├── api/
│   │   ├── explore/route.ts     # main endpoint: landscape + hypotheses
│   │   └── proposal/route.ts    # expands a hypothesis into a full proposal
│   ├── globals.css              # dark academic theme
│   ├── layout.tsx               # fonts (Inter + Crimson Pro)
│   └── page.tsx                 # all UI: form, results, proposal expansion
├── lib/
│   └── literature.ts            # OpenAlex + arXiv search helpers
├── .env.example
├── package.json
├── tsconfig.json
└── next.config.js
```

---

## Free-tier limits to know

**Gemini 2.5 Flash:** ~10–15 requests/minute on the free tier, with daily
caps that reset midnight Pacific. Each "explore" is one request; each
"develop into proposal" is another. For personal use this is plenty.

**OpenAlex polite pool (no key):** ~100K requests/day with the `mailto`
parameter. You will not approach this. If you do, sign up for a free key
at openalex.org/users/me ($1/day of premium credits) and add
`OPENALEX_API_KEY` to `.env.local`.

**arXiv:** no formal limits, but be polite (this app makes one request per
explore, well within their rate guidance).

---

## Adapting

- **Different model:** edit `model: "gemini-2.5-flash"` in
  `app/api/explore/route.ts` and `app/api/proposal/route.ts`. `gemini-2.5-pro`
  gives stronger reasoning but tighter rate limits.
- **Different search source:** add to `lib/literature.ts`. Crossref,
  Semantic Scholar, and Europe PMC all have similar free APIs.
- **Different prompt:** the system prompts are at the top of each route
  file. They're verbose by design; trimming them costs quality.
