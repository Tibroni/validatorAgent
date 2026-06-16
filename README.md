# validatorAgent: Autonomous Multi-Agent Startup Validator

An open-source, production-ready pipeline utilizing cooperative agent nodes to perform VC-grade startup research and market validation. This validator automates early-stage due diligence by scraping live competitors, modeling TAM/SAM/SOM market sizes, auditing customer sentiment, and drafting technical Product Requirements Documents (PRDs).

---

## 🌟 Core Features

- **Standalone Homepage & Dedicated Dashboard**: A clean, distraction-free project homepage (`index.html`) linking directly to the full-featured, macOS-inspired multi-agent validation interface (`dashboard.html`).
- **Cooperative Agent Network**: Five specialized LLM-based agent nodes execute sequentially to complete focused research steps, logging sub-steps in an Xcode-style live console.
- **Competitor Comparison Matrix**: Spans a wide-layout table outlining competitor latency, POS integration, target audience, and brand voice style, automatically crawled from live webpages.
- **Market Sizing Model**: Concentric ring visualizer charting Total Addressable Market (TAM), Serviceable Addressable Market (SAM), and Serviceable Obtainable Market (SOM) with demographic descriptions.
- **Customer Reviews & Sentiment Audits**: Sentiment polarity percentages along with positive/negative quote extractions from forums, boards, and reviews.
- **Technical PRD & Roadmap**: Outlines architectural requirements, success criteria, and a phased MVP development milestone timeline.
- **SQLite Database Persistence**: Relies on a persistent backend relational SQLite database to store and manage historical validation items, logs, metrics, and markdown reports.
- **High-Fidelity Exporters**: Download the final VC-grade consolidated validation report in plain text (`.txt`) format or as a print-optimized, custom-styled PDF document.

---

## ⚙️ Architecture & Multi-Agent Network

The validation process runs in a sequential multi-agent execution pipeline:

```mermaid
graph TD
    User([Startup Idea Input]) --> Orchestrator
    Orchestrator --> Research[1. Research Agent]
    Research -->|Search & Scrape Competitors| Market[2. Market Agent]
    Market -->|Calculate TAM/SAM/SOM| Sentiment[3. Sentiment Agent]
    Sentiment -->|Extract Review Polarity| Product[4. Product Agent]
    Product -->|Draft PRD & Milestone Roadmap| Editor[5. Orchestrator Editor]
    Editor -->|Consolidate Markdown Report| UserOutput([Final Report & Dashboard Visuals])

    subgraph Integrated Tools
        webSearch[DuckDuckGo HTML Search]
        fetchWebPage[JSDOM Live HTML Scraper]
    end

    Research -.-> webSearch
    Research -.-> fetchWebPage
    Sentiment -.-> webSearch
```

### Specialized Agent Roles

1. **Orchestrator Agent**: Manages the pipeline state, coordinates downstream requests, and compiles/edits the final consolidated long-form report.
2. **Research Agent**: Queries live search indexes using DuckDuckGo, crawls competitor web pages to parse specifications, and formats the Competitor Comparison Matrix.
3. **Market Agent**: Collects regional market sizing data and estimates TAM, SAM, and SOM using demographic models.
4. **Sentiment Agent**: Audits brand reviews and social forums to measure customer pain points and brand polarity.
5. **Product Agent**: Synthesizes competitors, market sizes, and sentiment indicators to construct the core PRD architecture specs and a three-phase MVP roadmap.

---

## 🛠️ Technology Stack & Tools Used

- **Frontend**:
  - **Vanilla HTML5 & CSS3**: Rendered entirely without bulky frontend frameworks like React. Leverages CSS grid, flex layouts, custom design system tokens, and transparent glassmorphic panels for native macOS-level speed.
  - **Vanilla JavaScript UI Engine**: Handles DOM event routing, slide-out mobile drawer toggles, and PDF/TXT export blob creation.
  - **marked.js**: High-fidelity client-side Markdown-to-HTML compilation.
- **Backend**:
  - **Node.js & Express**: Powers static asset delivery, validation REST APIs, and the multi-agent proxy workflow loop.
  - **SQLite Relational Database**: Exposes SQL endpoints (`GET`, `POST`, `DELETE`) with the Node `sqlite3` library to persist validation concepts, JSON-serialized metric objects, and reports.
  - **OpenAI Agent Tools API**: Executes Chat Completions with OpenAI tool/function calling constraints to run DuckDuckGo scraper searches and extract webpage contents.

---

## 🚀 Installation & Setup

Follow these simple steps to run the Startup Validator locally:

### Prerequisites

- [Node.js](https://nodejs.org/) (v18 or higher recommended)
- An [OpenAI API Key](https://platform.openai.com/)

### 1. Clone & Install

```bash
git clone https://github.com/your-username/startup-validator.git
cd startup-validator
npm install
```

### 2. Run the Server

```bash
npm start
```

By default, the server runs on **[http://localhost:8000](http://localhost:8000)**.

### 3. Configure API Settings

1. Open [http://localhost:8000](http://localhost:8000) in your web browser.
2. Click the **Settings (Gear Icon)** in the top right.
3. Enter your OpenAI API Key (sk-...) and select your target model (`gpt-4o-mini` is recommended for speed).
4. Click **Save Settings** (API keys are stored locally and securely in your browser's `localStorage`).

---

## 📂 Project Structure

```text
├── public/                  # Static frontend files
│   ├── index.html           # Standalone product presentation homepage
│   ├── dashboard.html       # Operational multi-agent validator dashboard
│   ├── index.css            # Custom HIG styles, mobile drawers, & media queries
│   └── app.js               # State handling, exporter blobs, and database fetches
├── server.js                # Express API router & agent tool-calling loop
├── validator.db             # SQLite relational database file
├── package.json             # NPM package dependencies (sqlite3, express, cors)
├── .gitignore               # Excludes dependencies, database files, and local logs
└── README.md                # Project documentation
```

---

## 📄 License

This project is licensed under the MIT License. See the [LICENSE](LICENSE) file for details.
