# ForgeMIND

**Autonomous AI Bug Triage, Duplicate Detection & Hotfix Intelligence for Atlassian Forge & Jira Cloud**

Built for **Codegeist 2026 (Atlassian / Devpost)** — ForgeMIND eliminates manual bug-triage bottlenecks by analyzing incoming Jira bug reports, stack traces, and error screenshots to classify severity (`P0–P3`), detect semantic duplicates, route issues to the right engineer, generate TypeScript hotfix patches with regression tests, and provide a real-time streaming AI Copilot directly inside Jira.

**Live Demo:** [https://forgemind-sooty.vercel.app](https://forgemind-sooty.vercel.app)

---

## Key Capabilities

- **Autonomous Bug Triage (`gemini-4-hydrogen` + Fallback):** Classifies `P0 - Blocker` through `P3 - Minor`, assigns SLA targets, evaluates blast radius and security risk, estimates fix effort, and drafts ready-to-post Jira comments and Slack escalation alerts.
- **Multimodal Vision + Stack Trace Analysis:** Inspects attached UI crash or browser console screenshots alongside stack traces and environment metadata with selectable **Fast** or **Deep Reasoning** depth.
- **Semantic Duplicate Detection & Sprint Release Digest:** Compares new bugs against open sprint issues to flag duplicates with confidence scores and generates an executive Release Readiness Digest (`Blocked`, `At Risk`, `Nominal`).
- **Expertise & Capacity-Aware Engineer Routing:** Matches bugs to on-call engineers using subsystem ownership, technical skills, current bug load, and custom policy rules.
- **Hotfix Patch & Regression Test Generator:** Synthesizes target file diffs, deterministic Vitest/Jest regression tests, and production rollback plans on demand.
- **Streaming Engineering Copilot:** Real-time SSE chat embedded inside the simulated `jira:issuePanel` for root-cause walkthroughs, incident updates, and QA verification checklists.
- **Ready-to-Deploy Atlassian Forge + Rovo Bundle:** Inspect and download a complete Forge app package (`manifest.yml`, `rovo:agent`, `avi:jira:created:issue` trigger, Resolvers, and UI Kit 2 modules) from the **Forge Codebase** tab.

---

## Architecture

- **Frontend:** React 19, TypeScript, Tailwind CSS v4, Vite 8
- **Backend / Serverless:** Express (`server.ts`) for local/container hosting and Vercel Serverless Functions (`api/*.ts`) for cloud deployment
- **AI Engine:** `@google/genai` Interactions API (`ai.interactions.create`) with structured JSON schemas, SSE streaming, exponential backoff retries, and automatic model fallback
- **Atlassian Forge Package:** Declarative `manifest.yml` featuring `jira:issuePanel`, `jira:projectPage`, `rovo:agent`, `action`, and `avi:jira:created:issue` triggers

---

## Local Development

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure environment variables**
   Copy `.env.example` to `.env` and add your Gemini API key:
   ```env
   GEMINI_API_KEY="YOUR_GEMINI_API_KEY"
   ```

3. **Start the development server**
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

4. **Type-check and build**
   ```bash
   npm run lint
   npm run build
   ```

---

## Deploying the Atlassian Forge Plugin to Jira Cloud

1. Open the **Forge Codebase** tab in ForgeMIND and click **Download Forge Bundle (.sh)** (or copy individual files).
2. Extract and install dependencies inside the generated `forgemind-forge-app` directory:
   ```bash
   bash setup-forgemind-forge.sh
   cd forgemind-forge-app
   npm install
   ```
3. Register, configure your secret, deploy, and install onto your Jira Cloud developer site:
   ```bash
   npm install -g @forge/cli
   forge login
   forge register
   forge variables set GEMINI_API_KEY "<YOUR_GEMINI_API_KEY>"
   forge deploy
   forge install --product jira --site your-domain.atlassian.net
   ```

---

## License

Apache-2.0
