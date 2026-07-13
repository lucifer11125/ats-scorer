# Lumina ATS — Elite Resume Intelligence

An advanced ATS (Applicant Tracking System) resume scorer that analyzes your resume against a job description and provides detailed, accurate scoring with actionable improvement suggestions.

## Features

- **Accurate ATS Scoring** — 9-category scoring system with weighted analysis
- **Hyperlink-Aware** — Correctly detects LinkedIn, GitHub, portfolio links even when hyperlinked in PDFs
- **Smart Keyword Matching** — TF-IDF-like keyword extraction with 400+ skills across 12 categories
- **AI-Powered Deep Analysis** — Optional NVIDIA GLM AI integration for expert-level resume feedback
- **Score Improvement Roadmap** — Specific, prioritized suggestions with projected score impact
- **Missing Keywords Panel** — Copy-paste ready list of missing keywords grouped by importance
- **All 9 Metrics Displayed** — Keywords, Formatting, Contact, Experience, Education, Skills, Readability, Metrics, Length

## Setup

```bash
npm install
```

### AI Analysis (Optional)

To enable AI-powered deep analysis, create a `.env` file:

```bash
cp .env.example .env
# Edit .env and add your NVIDIA API key from https://build.nvidia.com/
```

## Development

```bash
npm run dev
```

## Build

```bash
npm run build
```

## Tech Stack

- React 19 + Vite 8
- PDF.js for resume text extraction
- NVIDIA GLM 5.2 AI (optional) for deep analysis
- Glassmorphism dark mode UI
