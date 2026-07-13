import { useCallback, useMemo, useRef, useState } from "react";
import './ats_resume_scorer.css';

const PDFJS_VERSION = "3.11.174";
const PDFJS_SCRIPT = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VERSION}/pdf.min.js`;
const PDFJS_WORKER = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VERSION}/pdf.worker.min.js`;

const CATEGORIES = [
  { key: "keywords", label: "Keyword Match", weight: 0.25, icon: "key", colorClass: "metric-keywords" },
  { key: "formatting", label: "ATS Formatting", weight: 0.16, icon: "view_quilt", colorClass: "metric-format" },
  { key: "contact", label: "Contact Details", weight: 0.10, icon: "contact_mail", colorClass: "metric-contact" },
  { key: "experience", label: "Experience", weight: 0.16, icon: "timeline", colorClass: "metric-exp" },
  { key: "education", label: "Education", weight: 0.07, icon: "school", colorClass: "metric-edu" },
  { key: "skills", label: "Skills", weight: 0.12, icon: "psychology", colorClass: "metric-skills" },
  { key: "readability", label: "Readability", weight: 0.06, icon: "menu_book", colorClass: "metric-read" },
  { key: "quantification", label: "Metrics", weight: 0.05, icon: "bar_chart", colorClass: "metric-quant" },
  { key: "length", label: "Length", weight: 0.03, icon: "straighten", colorClass: "metric-length" },
];

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "has",
  "have", "in", "is", "it", "its", "of", "on", "or", "our", "that", "the",
  "this", "to", "we", "with", "you", "your", "will", "work", "working",
  "team", "teams", "role", "candidate", "experience", "skills", "ability",
  "using", "use", "job", "required", "preferred", "responsibilities",
  "requirements", "etc", "also", "may", "can", "must", "should", "would",
  "could", "about", "than", "been", "being", "but", "not", "only", "into",
  "such", "they", "them", "then", "there", "these", "what", "when",
  "where", "which", "who", "whom", "all", "each", "every", "both",
  "few", "more", "most", "other", "some", "any", "no", "nor", "too",
  "very", "just", "because", "through", "during", "before", "after",
  "above", "below", "between", "out", "off", "over", "under", "again",
  "further", "once", "here", "how", "why", "well", "back", "still",
  "new", "old", "high", "low", "good", "great", "best", "better",
  "strong", "including", "across", "within", "related", "based",
  "need", "needs", "looking", "join", "part", "time", "full",
  "ensure", "support", "help", "like", "make", "take",
]);

const ACTION_VERBS = [
  "achieved", "administered", "analyzed", "architected", "automated",
  "built", "centralized", "coached", "collaborated", "configured",
  "consolidated", "coordinated", "created", "customized", "debugged",
  "decreased", "delivered", "deployed", "designed", "developed",
  "diagnosed", "directed", "documented", "drove", "eliminated",
  "enabled", "engineered", "enhanced", "established", "evaluated",
  "executed", "expanded", "facilitated", "formulated", "generated",
  "guided", "identified", "implemented", "improved", "increased",
  "influenced", "initiated", "innovated", "integrated", "introduced",
  "investigated", "launched", "led", "leveraged", "maintained",
  "managed", "mentored", "migrated", "modernized", "monitored",
  "negotiated", "onboarded", "operated", "optimized", "orchestrated",
  "overhauled", "owned", "performed", "pioneered", "planned",
  "prioritized", "produced", "programmed", "proposed", "provisioned",
  "published", "re-engineered", "reduced", "refactored", "remediated",
  "resolved", "restructured", "revamped", "scaled", "secured",
  "shipped", "simplified", "spearheaded", "standardized", "streamlined",
  "strengthened", "supervised", "supported", "tested", "trained",
  "transformed", "troubleshot", "upgraded", "utilized", "validated",
];

// ── Expanded skill bank with categories ──
const SKILL_CATEGORIES = {
  cloud_devops: [
    "aws", "azure", "gcp", "google cloud", "cloud computing", "docker",
    "kubernetes", "k8s", "terraform", "ansible", "puppet", "chef",
    "jenkins", "github actions", "gitlab ci", "gitlab ci/cd", "circleci",
    "travis ci", "ci/cd", "continuous integration", "continuous deployment",
    "continuous delivery", "devops", "sre", "site reliability",
    "infrastructure as code", "iac", "cloudformation", "helm",
    "openshift", "vagrant", "packer", "consul", "vault",
    "argocd", "argo cd", "flux", "tekton", "spinnaker",
    "aws lambda", "ec2", "s3", "rds", "ecs", "eks", "fargate",
    "azure devops", "azure functions", "cloud run", "cloud functions",
    "serverless", "lambda", "api gateway",
  ],
  programming: [
    "python", "java", "javascript", "typescript", "c++", "c#", "go",
    "golang", "rust", "ruby", "php", "swift", "kotlin", "scala",
    "perl", "r", "matlab", "lua", "dart", "elixir", "haskell",
    "objective-c", "assembly", "bash", "shell scripting", "powershell",
    "groovy", "clojure", "f#", "visual basic", "vb.net", "cobol",
    "fortran", "julia", "zig", "nim",
  ],
  frontend: [
    "react", "react.js", "reactjs", "angular", "vue", "vue.js", "vuejs",
    "svelte", "next.js", "nextjs", "nuxt", "nuxt.js", "gatsby",
    "html", "html5", "css", "css3", "sass", "scss", "less",
    "tailwind", "tailwindcss", "bootstrap", "material ui", "mui",
    "chakra ui", "styled components", "webpack", "vite", "rollup",
    "parcel", "babel", "eslint", "prettier", "storybook",
    "redux", "zustand", "mobx", "recoil", "context api",
    "jquery", "backbone", "ember", "lit", "web components",
    "pwa", "progressive web app", "responsive design",
    "accessibility", "a11y", "wcag", "aria",
  ],
  backend: [
    "node.js", "nodejs", "express", "express.js", "fastify", "nest.js",
    "nestjs", "django", "flask", "fastapi", "spring", "spring boot",
    "springboot", "asp.net", ".net", ".net core", "rails",
    "ruby on rails", "laravel", "symfony", "gin", "fiber",
    "actix", "rocket", "phoenix", "koa", "hapi",
    "rest", "rest api", "restful", "graphql", "grpc", "soap",
    "websocket", "websockets", "microservices", "monolith",
    "event driven", "message queue", "rabbitmq", "kafka",
    "apache kafka", "activemq", "zeromq", "nats", "pulsar",
    "api design", "api development", "swagger", "openapi",
  ],
  database: [
    "sql", "mysql", "postgresql", "postgres", "mongodb", "redis",
    "elasticsearch", "cassandra", "dynamodb", "oracle", "mssql",
    "sql server", "mariadb", "sqlite", "couchdb", "couchbase",
    "neo4j", "graph database", "firebase", "firestore", "supabase",
    "prisma", "sequelize", "typeorm", "mongoose", "knex",
    "nosql", "data modeling", "database design", "indexing",
    "query optimization", "stored procedures", "etl",
    "data warehouse", "data lake", "snowflake", "bigquery",
    "redshift", "databricks", "apache spark", "spark",
    "hadoop", "hive", "airflow", "apache airflow", "dbt",
    "memcached", "influxdb", "timescaledb",
  ],
  monitoring_observability: [
    "prometheus", "grafana", "datadog", "new relic", "splunk",
    "elk stack", "elasticsearch", "logstash", "kibana",
    "cloudwatch", "azure monitor", "stackdriver", "pagerduty",
    "opsgenie", "nagios", "zabbix", "jaeger", "zipkin",
    "opentelemetry", "observability", "monitoring", "alerting",
    "logging", "tracing", "apm", "sli", "slo", "sla",
  ],
  security: [
    "security", "cybersecurity", "infosec", "owasp", "penetration testing",
    "vulnerability assessment", "siem", "soc", "iam", "rbac",
    "oauth", "oauth2", "openid", "jwt", "saml", "sso",
    "single sign-on", "encryption", "ssl", "tls", "https",
    "firewall", "vpn", "zero trust", "devsecops",
    "compliance", "gdpr", "hipaa", "sox", "pci dss", "iso 27001",
  ],
  data_ml: [
    "machine learning", "deep learning", "artificial intelligence", "ai",
    "ml", "natural language processing", "nlp", "computer vision",
    "tensorflow", "pytorch", "keras", "scikit-learn", "sklearn",
    "pandas", "numpy", "scipy", "matplotlib", "seaborn",
    "jupyter", "data science", "data analysis", "data analytics",
    "data engineering", "data visualization", "power bi", "tableau",
    "looker", "metabase", "excel", "google sheets",
    "statistics", "a/b testing", "hypothesis testing",
    "regression", "classification", "clustering", "neural network",
    "cnn", "rnn", "lstm", "transformer", "bert", "gpt",
    "llm", "large language model", "generative ai", "rag",
    "feature engineering", "model training", "model deployment",
    "mlops", "mlflow", "kubeflow", "sagemaker", "vertex ai",
    "hugging face", "langchain", "openai", "anthropic",
  ],
  testing: [
    "testing", "unit testing", "integration testing", "e2e testing",
    "end-to-end testing", "test automation", "selenium", "cypress",
    "playwright", "jest", "mocha", "chai", "pytest", "junit",
    "testng", "rspec", "cucumber", "bdd", "tdd",
    "test driven development", "behavior driven development",
    "qa", "quality assurance", "load testing", "performance testing",
    "jmeter", "k6", "gatling", "postman", "insomnia",
    "api testing", "regression testing", "smoke testing",
    "code review", "code coverage", "sonarqube",
  ],
  tools_practices: [
    "git", "github", "gitlab", "bitbucket", "svn",
    "jira", "confluence", "trello", "asana", "notion",
    "slack", "microsoft teams", "figma", "sketch", "adobe xd",
    "agile", "scrum", "kanban", "lean", "waterfall",
    "sprint planning", "retrospective", "stand-up",
    "linux", "unix", "windows server", "macos",
    "nginx", "apache", "iis", "caddy", "traefik",
    "dns", "tcp/ip", "http", "networking", "load balancing",
    "cdn", "cloudflare", "akamai", "fastly",
    "version control", "branching strategy", "gitflow",
    "containerization", "virtualization", "vmware",
  ],
  soft_skills: [
    "communication", "leadership", "problem solving", "critical thinking",
    "teamwork", "collaboration", "time management", "project management",
    "stakeholder management", "cross-functional", "mentoring",
    "presentation", "negotiation", "conflict resolution",
    "decision making", "strategic thinking", "analytical",
    "attention to detail", "self-motivated", "adaptable",
    "creative", "innovative", "customer focused",
    "results driven", "goal oriented",
  ],
  certifications: [
    "aws certified", "azure certified", "gcp certified",
    "cka", "ckad", "cks", "aws solutions architect",
    "aws developer", "aws sysops", "aws devops",
    "comptia", "comptia a+", "comptia security+", "comptia network+",
    "cissp", "cism", "cisa", "ceh", "oscp",
    "pmp", "prince2", "itil", "six sigma",
    "scrum master", "csm", "psm", "safe",
    "google analytics", "hubspot", "salesforce",
    "ccna", "ccnp", "rhce", "rhcsa",
    "terraform certified", "hashicorp certified",
    "kubernetes certified", "docker certified",
  ],
};

// Flatten skill bank for backward compat
const SKILL_BANK = Object.values(SKILL_CATEGORIES).flat();

const DEGREE_TERMS = [
  "bachelor", "bachelors", "b.tech", "btech", "b.e", "b.e.", "b.sc", "b.sc.",
  "bsc", "b.a", "b.a.", "ba", "b.com", "bcom",
  "master", "masters", "m.tech", "mtech", "m.e", "m.e.", "m.sc", "m.sc.",
  "msc", "m.a", "m.a.", "ma", "mba", "m.b.a",
  "bca", "mca", "b.c.a", "m.c.a",
  "diploma", "associate degree", "associates",
  "phd", "ph.d", "doctorate", "doctoral",
  "degree", "university", "college", "institute", "school",
  "engineering", "computer science", "information technology",
  "electronics", "electrical", "mechanical", "civil",
  "graduate", "postgraduate", "undergraduate",
  "cgpa", "gpa", "percentage", "distinction", "honors", "honours",
  "cum laude", "magna cum laude", "summa cum laude",
];

// ── Safe resume characters that should NOT be penalized ──
const SAFE_NON_ASCII = new Set([
  "\u2022", "\u00B7", "\u2013", "\u2014", "\u2192", "\u2190", "\u2191", "\u2193", "\u00BB", "\u00AB",
  "\u00A9", "\u00AE", "\u2122", "\u00B0", "\u00B1", "\u00D7", "\u00F7", "\u221A", "\u221E",
  "\u2018", "\u2019", "\u201C", "\u201D", "\u2026", "\u2010", "\u2011", "\u2012",
  "\u20B9", "\u20AC", "\u00A3", "\u00A5", "\u00A2",
  "\u00E9", "\u00E8", "\u00EA", "\u00EB", "\u00E1", "\u00E0", "\u00E2", "\u00E4", "\u00E3", "\u00E5",
  "\u00ED", "\u00EC", "\u00EE", "\u00EF", "\u00F3", "\u00F2", "\u00F4", "\u00F6", "\u00F5",
  "\u00FA", "\u00F9", "\u00FB", "\u00FC", "\u00FD", "\u00FF", "\u00F1", "\u00E7", "\u00DF",
  "\u00C9", "\u00C8", "\u00CA", "\u00CB", "\u00C1", "\u00C0", "\u00C2", "\u00C4", "\u00C3", "\u00C5",
  "\u00CD", "\u00CC", "\u00CE", "\u00CF", "\u00D3", "\u00D2", "\u00D4", "\u00D6", "\u00D5",
  "\u00DA", "\u00D9", "\u00DB", "\u00DC", "\u00DD", "\u00D1", "\u00C7",
  "\u200B", "\u00A0",
]);

let pdfJsPromise;

// ── Utility Functions ──

function clamp(value, min = 0, max = 100) {
  return Math.max(min, Math.min(max, Math.round(value)));
}

/**
 * Extract all URLs from text before normalization destroys them.
 * Returns { urls: string[], cleanText: string } where cleanText has URLs
 * replaced with domain markers so contact detection still works.
 */
function extractUrls(text) {
  const urlRegex = /(?:https?:\/\/)?(?:www\.)?([a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?:\/[^\s,;)}\]]*)?/gi;
  const urls = [];
  const cleanText = text.replace(urlRegex, (match) => {
    urls.push(match.trim());
    // Keep domain as a marker in the text
    try {
      const domain = match.replace(/^(?:https?:\/\/)?(?:www\.)?/, '').split('/')[0];
      return ` ${domain} `;
    } catch {
      return ` ${match} `;
    }
  });
  return { urls, cleanText };
}

/**
 * Improved normalize: preserves meaningful characters for skill matching
 * while still creating a searchable normalized string.
 */
function normalize(text) {
  return ` ${text.toLowerCase().replace(/[^a-z0-9+#.\/\-_%@]+/g, " ")} `;
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function includesTerm(normalizedText, term) {
  const normalizedTerm = normalize(term).trim();
  if (!normalizedTerm) return false;

  // For purely alphanumeric terms, use word boundary matching
  if (/^[a-z0-9 ]+$/.test(normalizedTerm)) {
    return new RegExp(`\\b${escapeRegex(normalizedTerm)}\\b`, "i").test(normalizedText);
  }

  // For terms with special chars (c++, c#, ci/cd, .net, etc.)
  return normalizedText.includes(` ${normalizedTerm} `) ||
         normalizedText.includes(normalizedTerm);
}

function wordList(text) {
  return text.toLowerCase().match(/[a-z][a-z0-9+#.\/-]{1,}/g) || [];
}

function unique(items) {
  return [...new Set(items.filter(Boolean))];
}

// ── PDF Loading ──

function loadPdfJs() {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return Promise.reject(new Error("PDF extraction needs a browser environment."));
  }

  if (window.pdfjsLib) {
    window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
    return Promise.resolve(window.pdfjsLib);
  }

  if (pdfJsPromise) return pdfJsPromise;

  pdfJsPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${PDFJS_SCRIPT}"]`);
    const script = existing || document.createElement("script");

    script.src = PDFJS_SCRIPT;
    script.async = true;
    script.onload = () => {
      if (!window.pdfjsLib) {
        reject(new Error("PDF parser loaded but was not available."));
        return;
      }

      window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
      resolve(window.pdfjsLib);
    };
    script.onerror = () => reject(new Error("Could not load the PDF parser."));

    if (!existing) document.body.appendChild(script);
  });

  return pdfJsPromise;
}

function pageItemsToLines(items) {
  const rows = new Map();

  items.forEach((item) => {
    const text = String(item.str || "").trim();
    if (!text) return;

    const transform = item.transform || [];
    const y = Math.round(transform[5] || 0);
    const x = transform[4] || 0;
    const key = [...rows.keys()].find((rowY) => Math.abs(rowY - y) <= 3) ?? y;
    const row = rows.get(key) || [];
    row.push({ x, text });
    rows.set(key, row);
  });

  return [...rows.entries()]
    .sort((a, b) => b[0] - a[0])
    .map(([, row]) => row.sort((a, b) => a.x - b.x).map((item) => item.text).join(" "))
    .filter(Boolean);
}

async function extractPdfText(file, onProgress) {
  const pdfjsLib = await loadPdfJs();
  const data = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data }).promise;
  const pages = [];

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();
    pages.push(pageItemsToLines(content.items).join("\n"));
    onProgress?.(clamp((pageNumber / pdf.numPages) * 100));
  }

  return pages
    .join("\n\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// ── Keyword Extraction with TF-IDF-like Weighting ──

function extractJobKeywords(jobDesc) {
  const normalizedJob = normalize(jobDesc);
  const { urls: jobUrls } = extractUrls(jobDesc);

  // 1. Match skills from bank with category info
  const categorizedMatches = {};
  for (const [category, skills] of Object.entries(SKILL_CATEGORIES)) {
    const matched = skills.filter((skill) => includesTerm(normalizedJob, skill));
    if (matched.length > 0) {
      categorizedMatches[category] = matched;
    }
  }

  // 2. Extract frequent words (TF-based)
  const words = wordList(jobDesc).filter((word) => word.length > 2 && !STOP_WORDS.has(word));
  const counts = new Map();
  words.forEach((word) => counts.set(word, (counts.get(word) || 0) + 1));

  // Words mentioned multiple times in JD are more important
  const weightedWords = [...counts.entries()]
    .map(([word, count]) => ({ word, weight: count }))
    .sort((a, b) => b.weight - a.weight);

  const topWords = weightedWords.slice(0, 30).map(({ word }) => word);

  // 3. Extract multi-word phrases (bigrams and trigrams)
  const phrases = [];
  for (let i = 0; i < words.length - 1; i += 1) {
    const first = words[i];
    const second = words[i + 1];
    if (!STOP_WORDS.has(first) && !STOP_WORDS.has(second)) {
      phrases.push(`${first} ${second}`);
    }
  }
  for (let i = 0; i < words.length - 2; i += 1) {
    const w1 = words[i], w2 = words[i + 1], w3 = words[i + 2];
    if (!STOP_WORDS.has(w1) && !STOP_WORDS.has(w3)) {
      phrases.push(`${w1} ${w2} ${w3}`);
    }
  }

  // Deduplicate phrases
  const phraseCounts = new Map();
  phrases.forEach((p) => phraseCounts.set(p, (phraseCounts.get(p) || 0) + 1));
  const topPhrases = [...phraseCounts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 15)
    .map(([phrase]) => phrase);

  // 4. Combine all: prioritize skill bank matches, then phrases, then single words
  const bankMatches = Object.values(categorizedMatches).flat();
  const allKeywords = unique([...bankMatches, ...topPhrases, ...topWords]);

  // Weight each keyword
  const keywordsWithWeights = allKeywords.map((kw) => {
    let weight = 1;
    // Skill bank matches are most important
    if (bankMatches.includes(kw)) weight += 3;
    // Multi-word terms are more specific
    if (kw.includes(' ')) weight += 1;
    // Frequency-based boost
    const freq = counts.get(kw) || 0;
    if (freq >= 3) weight += 2;
    else if (freq >= 2) weight += 1;
    return { keyword: kw, weight };
  });

  keywordsWithWeights.sort((a, b) => b.weight - a.weight);

  return {
    keywords: keywordsWithWeights.slice(0, 40),
    categorizedMatches,
    wordFrequencies: weightedWords,
  };
}

// ── Scoring Functions ──

function getLines(text) {
  return text.split(/\n+/).map((line) => line.trim()).filter(Boolean);
}

function sectionPresent(text, patterns) {
  return patterns.some((pattern) => pattern.test(text));
}

/**
 * Fix 5: Accurate keyword scoring with TF-IDF-like weighting.
 * Higher-weight keywords (mentioned more in JD, from skill bank) count more.
 */
function scoreKeywords(text, jobDesc) {
  const normalizedResume = normalize(text);
  const { keywords: jobKeywords, categorizedMatches } = extractJobKeywords(jobDesc);

  if (jobKeywords.length > 0) {
    let weightedHits = 0;
    let totalWeight = 0;
    const matched = [];
    const missing = [];

    for (const { keyword, weight } of jobKeywords) {
      totalWeight += weight;
      if (includesTerm(normalizedResume, keyword)) {
        weightedHits += weight;
        matched.push(keyword);
      } else {
        missing.push({ keyword, weight, category: getCategoryForKeyword(keyword) });
      }
    }

    const coverageScore = totalWeight > 0 ? (weightedHits / totalWeight) * 100 : 0;

    // Action verb bonus (up to 10 points)
    const actionCount = ACTION_VERBS.filter((verb) => includesTerm(normalizedResume, verb)).length;
    const actionBonus = Math.min(actionCount * 1.5, 10);

    return {
      score: clamp(coverageScore * 0.9 + actionBonus),
      matched,
      missing: missing.sort((a, b) => b.weight - a.weight).slice(0, 15),
      source: "job description",
      categorizedMatches,
    };
  }

  // No JD provided — score against general skill bank
  const skillMatches = SKILL_BANK.filter((skill) => includesTerm(normalizedResume, skill));
  const actionMatches = ACTION_VERBS.filter((verb) => includesTerm(normalizedResume, verb));

  return {
    score: clamp(skillMatches.length * 3 + actionMatches.length * 1.5, 15, 90),
    matched: skillMatches,
    missing: [],
    source: "general ATS benchmark (paste a job description for precise scoring)",
    categorizedMatches: {},
  };
}

function getCategoryForKeyword(keyword) {
  for (const [category, skills] of Object.entries(SKILL_CATEGORIES)) {
    if (skills.includes(keyword)) {
      return category.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    }
  }
  return "General";
}

/**
 * Fix 2: Hyperlink-aware contact scoring.
 * Detects LinkedIn, GitHub, portfolio in multiple forms including:
 * - Full URLs, hyperlinked text, domain-only, text markers
 */
function scoreContact(text) {
  const { urls } = extractUrls(text);
  const lower = text.toLowerCase();
  const topLines = getLines(text).slice(0, 10).join(" ").toLowerCase();

  // Email detection
  const email = /[a-z0-9._%+\-]+@[a-z0-9.\-]+\.[a-z]{2,}/i.test(text);

  // Phone detection - flexible international formats
  const phone = /(?:\+?[1-9]\d{0,2}[\s.\-]?)?(?:\(?\d{2,5}\)?[\s.\-]?)?\d{3,5}[\s.\-]?\d{3,4}/.test(text);

  // LinkedIn detection — multiple forms
  const linkedinUrl = urls.some((u) => /linkedin\.com/i.test(u));
  const linkedinText = /linkedin\.com\/in\/[a-z0-9\-_%]+/i.test(text);
  const linkedinHyperlink = /\blinkedin\b/i.test(lower) && !linkedinText; // text says "LinkedIn" (hyperlinked)
  const linkedinMarker = /linkedin\s*[:|\-–—]\s*/i.test(text);
  const linkedin = linkedinUrl || linkedinText || linkedinHyperlink || linkedinMarker;

  // GitHub detection — multiple forms
  const githubUrl = urls.some((u) => /github\.com/i.test(u));
  const githubText = /github\.com\/[a-z0-9\-_%]+/i.test(text);
  const githubHyperlink = /\bgithub\b/i.test(lower) && !githubText;
  const githubMarker = /github\s*[:|\-–—]\s*/i.test(text);
  const github = githubUrl || githubText || githubHyperlink || githubMarker;

  // Portfolio / personal website detection
  const portfolioUrl = urls.some((u) =>
    /behance\.net|dribbble\.com|portfolio|gitlab\.com|bitbucket\.org|codepen\.io|medium\.com|dev\.to|hashnode/i.test(u)
  );
  const portfolioText = /(portfolio|personal\s*website|personal\s*site|blog|website)\s*[:|\-–—]?\s*/i.test(text);
  const portfolioLink = /https?:\/\/[^\s]+/i.test(text); // any http link
  const portfolio = portfolioUrl || portfolioText || portfolioLink || github;

  // Location detection
  const location = /\b(remote|hybrid|onsite|on-site|india|united states|usa|canada|uk|australia|germany|singapore|dubai|[a-z]+,\s*[a-z]{2,})\b/i.test(topLines);

  // Name detection
  const probableName = getLines(text).slice(0, 3).some((line) => {
    const cleaned = line.replace(/[^a-zA-Z ]/g, " ").trim();
    const parts = cleaned.split(/\s+/);
    return parts.length >= 2 && parts.length <= 5 && !/resume|curriculum|email|phone|address|objective/i.test(line);
  });

  const score = clamp(
    (email ? 22 : 0) +
    (phone ? 20 : 0) +
    (linkedin ? 20 : 0) +
    (portfolio ? 14 : 0) +
    (location ? 10 : 0) +
    (probableName ? 14 : 0)
  );

  return {
    score,
    details: { email, phone, linkedin, github, portfolio, location, probableName },
  };
}

/**
 * Fix 3: Non-ASCII character handling.
 * Only penalizes genuinely garbled/unreadable characters.
 */
function scoreFormatting(text) {
  const lines = getLines(text);
  const lower = text.toLowerCase();

  // Section detection
  const sectionCount = [
    /\b(professional\s*summary|summary|profile|objective|about\s*me)\b/i,
    /\b(work\s*experience|professional\s*experience|employment|internship|projects|work\s*history)\b/i,
    /\b(skills|technical\s*skills|core\s*competencies|technologies|tools)\b/i,
    /\b(education|academic|qualification|academics)\b/i,
    /\b(certifications?|licenses?|awards?|achievements?|honors?|publications?)\b/i,
  ].filter((pattern) => pattern.test(text)).length;

  // Date consistency
  const dateCount = (text.match(
    /\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*[\s,]*\d{4}\b|\b20\d{2}\b|\b19\d{2}\b|\bpresent\b|\bcurrent\b/gi
  ) || []).length;

  // Only count truly unreadable symbols (not bullets, dashes, accents, currency)
  const nonAsciiChars = text.match(/[^\x00-\x7F]/g) || [];
  const unreadableSymbols = nonAsciiChars.filter(
    (ch) => !SAFE_NON_ASCII.has(ch)
  ).length;

  // Line length analysis
  const averageLineLength = lines.length ? lines.join("").length / lines.length : 0;
  const goodLineLength = averageLineLength >= 20 && averageLineLength <= 120;

  // Contact near top
  const hasContactNearTop = /@|linkedin|github|phone|\+?\d{10,}/.test(
    lines.slice(0, 8).join(" ").toLowerCase()
  );

  // Table/image-only detection
  const suspiciousTableText = /\b(text\s*box|image\s*only|scan|table\s*of\s*contents)\b/i.test(lower);

  // Consistent bullet style
  const bulletLines = lines.filter((l) => /^[\-\*•◦▪▸►]\s|^\d+[\.\)]\s/.test(l));
  const hasBullets = bulletLines.length >= 3;

  return clamp(
    sectionCount * 14 +
    Math.min(dateCount * 3, 16) +
    (hasContactNearTop ? 12 : 0) +
    (goodLineLength ? 16 : 6) +
    (hasBullets ? 8 : 0) -
    Math.min(unreadableSymbols * 2, 10) -
    (suspiciousTableText ? 8 : 0),
    5,
    98,
  );
}

function scoreExperience(text) {
  const lines = getLines(text);
  const normalizedText = normalize(text);

  const hasExperience = sectionPresent(text, [
    /\bwork\s*experience\b/i,
    /\bprofessional\s*experience\b/i,
    /\bemployment\b/i,
    /\binternship\b/i,
    /\bprojects\b/i,
    /\bwork\s*history\b/i,
    /\bprofessional\s*background\b/i,
  ]);

  const dateCount = (text.match(/\b(?:present|current|ongoing|20\d{2}|19\d{2})\b/gi) || []).length;
  const actionCount = ACTION_VERBS.filter((verb) => includesTerm(normalizedText, verb)).length;
  const bulletLike = lines.filter((line) =>
    /^[-*•◦▪▸►]\s|^\d+[\.\)]\s/.test(line) ||
    ACTION_VERBS.some((verb) => line.toLowerCase().startsWith(verb))
  ).length;

  // Company/role indicators
  const hasRoleTitles = /\b(engineer|developer|manager|analyst|designer|architect|lead|intern|associate|specialist|consultant|coordinator)\b/i.test(text);

  return clamp(
    (hasExperience ? 22 : 5) +
    Math.min(dateCount * 4, 20) +
    Math.min(actionCount * 3.5, 28) +
    Math.min(bulletLike * 2.5, 20) +
    (hasRoleTitles ? 10 : 0),
    5,
    98,
  );
}

function scoreEducation(text) {
  const normalizedText = normalize(text);
  const hasEducationSection = /\beducation|academic|qualification|academics\b/i.test(text);
  const degreeMatches = DEGREE_TERMS.filter((term) => includesTerm(normalizedText, term)).length;
  const hasYear = /\b(19|20)\d{2}\b/.test(text);
  const hasGrade = /\b(cgpa|gpa|grade|percentage|%|distinction|honors|cum\s*laude)\b/i.test(text);
  const hasInstitution = /\b(university|college|institute|school|academy|iit|nit|bits|iiit|mit|stanford)\b/i.test(text);

  return clamp(
    (hasEducationSection ? 30 : 6) +
    Math.min(degreeMatches * 8, 30) +
    (hasYear ? 16 : 0) +
    (hasGrade ? 10 : 0) +
    (hasInstitution ? 14 : 0),
    5,
    98,
  );
}

function scoreSkills(text) {
  const normalizedText = normalize(text);
  const hasSkillsSection = /\b(skills|technical\s*skills|tools|technologies|core\s*competencies|tech\s*stack)\b/i.test(text);
  const skillMatches = SKILL_BANK.filter((skill) => includesTerm(normalizedText, skill));

  // Check if skills are organized (comma-separated, pipe-separated, etc.)
  const organized = /skills[\s\S]{0,500}(,|\||\n|-|•)/i.test(text);

  // Category diversity bonus — reward covering multiple skill categories
  const matchedCategories = new Set();
  for (const [cat, skills] of Object.entries(SKILL_CATEGORIES)) {
    if (skills.some((s) => includesTerm(normalizedText, s))) {
      matchedCategories.add(cat);
    }
  }
  const diversityBonus = Math.min(matchedCategories.size * 3, 12);

  return clamp(
    (hasSkillsSection ? 24 : 6) +
    Math.min(skillMatches.length * 3.5, 48) +
    (organized ? 10 : 0) +
    diversityBonus,
    5,
    98,
  );
}

function scoreReadability(text) {
  const sentences = text.split(/[.!?]+/).map((s) => s.trim()).filter((s) => s.length > 20);
  const words = wordList(text);
  const averageSentenceLength = sentences.length ? words.length / sentences.length : 28;
  const longSentenceShare = sentences.length
    ? sentences.filter((s) => wordList(s).length > 28).length / sentences.length
    : 0.5;
  const buzzwordCount = (text.match(
    /\b(dynamic|hardworking|go-getter|synergy|passionate|responsible\s*for|detail[\s-]oriented|team\s*player|self[\s-]starter|fast\s*learner|think\s*outside\s*the\s*box)\b/gi
  ) || []).length;
  const activeVerbCount = ACTION_VERBS.filter((verb) => includesTerm(normalize(text), verb)).length;

  // First person check (resumes should avoid I/me/my)
  const firstPersonCount = (text.match(/\b(I|me|my|myself)\b/g) || []).length;

  return clamp(
    84 -
    Math.max(averageSentenceLength - 18, 0) * 1.0 -
    longSentenceShare * 18 -
    buzzwordCount * 3 -
    Math.min(firstPersonCount * 1.5, 8) +
    Math.min(activeVerbCount * 1.5, 10),
    12,
    98,
  );
}

function scoreQuantification(text) {
  const lines = getLines(text);
  const evidenceLines = lines.filter((line) =>
    /\b(\d+%|[\$£€₹]\s?[\d,.]+|rs\.?\s?[\d,.]+|inr\s?[\d,.]+|\d+x\b|\d+\+?\s*(users?|clients?|customers?|tickets?|deployments?|servers?|projects?|applications?|team\s*members?|engineers?|people|employees?|requests?|transactions?|records?|endpoints?|pages?|features?|modules?|releases?|sprints?))\b/i.test(line) ||
    /\b(kpi|revenue|cost\s*saving|roi|uptime|latency|throughput|response\s*time|availability|sla|efficiency|performance|capacity|bandwidth|reduction|improvement|growth)\b/i.test(line) ||
    /\b\d{1,3}(?:,\d{3})+\b/.test(line) // large numbers like 1,000,000
  );

  const bulletLines = lines.filter((line) =>
    /^[-*•◦▪▸►]\s|^\d+[\.\)]\s/.test(line) ||
    ACTION_VERBS.some((verb) => line.toLowerCase().startsWith(verb))
  );

  const denominator = Math.max(bulletLines.length, Math.min(lines.length, 14), 1);
  const ratio = evidenceLines.length / denominator;

  return clamp(ratio * 100, 0, 98);
}

function scoreLength(text) {
  const words = wordList(text).length;

  if (words < 150) return clamp(words / 2.5);
  if (words < 200) return clamp(40 + (words - 150));
  if (words <= 900) return 95;
  if (words <= 1200) return 82;
  if (words <= 1500) return 65;
  return 40;
}

function verdictFromScore(score) {
  if (score >= 90) return "Excellent";
  if (score >= 78) return "Strong";
  if (score >= 65) return "Moderate";
  if (score >= 50) return "Weak";
  return "Poor";
}

function makeIssue(issue, severity, fix) {
  return { issue, severity, fix };
}

/**
 * Fix 6: Generate specific improvement suggestions with projected score impact.
 */
function generateImprovementRoadmap(scores, contactDetails, missingKeywords, text) {
  const improvements = [];
  const normalizedText = normalize(text);

  // Keyword improvements
  if (missingKeywords.length > 0 && scores.keywords < 90) {
    const topMissing = missingKeywords.slice(0, 6).map((m) => m.keyword || m);
    const estimatedGain = Math.min(missingKeywords.length * 2, 15);
    improvements.push({
      title: "Add Missing Keywords",
      description: `Add these high-impact keywords to your resume: ${topMissing.join(", ")}`,
      impact: estimatedGain,
      area: "keywords",
      priority: 1,
    });
  }

  // Contact improvements
  if (!contactDetails.email) {
    improvements.push({
      title: "Add Email Address",
      description: "Add a professional email address (e.g., name@gmail.com) in plain text at the top of your resume.",
      impact: 5,
      area: "contact",
      priority: 1,
    });
  }
  if (!contactDetails.linkedin) {
    improvements.push({
      title: "Add LinkedIn Profile",
      description: "Add your LinkedIn URL (linkedin.com/in/yourname). Write it as plain text, not just a hyperlink.",
      impact: 4,
      area: "contact",
      priority: 2,
    });
  }
  if (!contactDetails.phone) {
    improvements.push({
      title: "Add Phone Number",
      description: "Add your phone number with country code (e.g., +1-XXX-XXX-XXXX).",
      impact: 4,
      area: "contact",
      priority: 2,
    });
  }

  // Quantification improvements
  if (scores.quantification < 60) {
    improvements.push({
      title: "Add Metrics to Experience Bullets",
      description: "Quantify at least 50% of your bullet points with numbers, percentages, dollar amounts, or user counts. Example: 'Reduced API latency by 40%' instead of 'Improved API performance'.",
      impact: 8,
      area: "quantification",
      priority: 2,
    });
  }

  // Experience improvements
  if (scores.experience < 70) {
    const actionCount = ACTION_VERBS.filter((v) => includesTerm(normalizedText, v)).length;
    if (actionCount < 6) {
      improvements.push({
        title: "Use Strong Action Verbs",
        description: `Start each bullet with a past-tense action verb like: implemented, developed, optimized, reduced, designed, architected, automated, deployed.`,
        impact: 6,
        area: "experience",
        priority: 2,
      });
    }
  }

  // Formatting improvements
  if (scores.formatting < 70) {
    improvements.push({
      title: "Use Standard Section Headings",
      description: "Use these exact headings: 'Professional Summary', 'Work Experience', 'Skills', 'Education', 'Certifications'. ATS systems look for these specific terms.",
      impact: 5,
      area: "formatting",
      priority: 3,
    });
  }

  // Skills section improvements
  if (scores.skills < 70) {
    improvements.push({
      title: "Create a Dedicated Skills Section",
      description: "Add a 'Technical Skills' or 'Skills' section near the top. Group skills by category (Languages, Frameworks, Cloud, Tools) with comma separation.",
      impact: 6,
      area: "skills",
      priority: 2,
    });
  }

  // Length improvements
  if (scores.length < 60) {
    const words = wordList(text).length;
    if (words < 300) {
      improvements.push({
        title: "Expand Resume Content",
        description: `Your resume has ~${words} words. Aim for 400-800 words for a 1-page resume. Add more detail to experience bullets and list more skills.`,
        impact: 4,
        area: "length",
        priority: 3,
      });
    }
  }

  improvements.sort((a, b) => a.priority - b.priority || b.impact - a.impact);
  return improvements;
}

// ── Main Analysis Function ──

function analyzeResume(text, jobDesc) {
  const cleanText = text.trim();
  const { urls: extractedUrls } = extractUrls(cleanText);
  const keywordResult = scoreKeywords(cleanText, jobDesc);
  const contactResult = scoreContact(cleanText);

  const scores = {
    keywords: keywordResult.score,
    formatting: scoreFormatting(cleanText),
    contact: contactResult.score,
    experience: scoreExperience(cleanText),
    education: scoreEducation(cleanText),
    skills: scoreSkills(cleanText),
    readability: scoreReadability(cleanText),
    quantification: scoreQuantification(cleanText),
    length: scoreLength(cleanText),
  };

  // Weighted overall score
  const overall = clamp(
    CATEGORIES.reduce((sum, cat) => sum + scores[cat.key] * cat.weight, 0)
  );

  const issues = [];
  if (wordList(cleanText).length < 180) {
    issues.push(makeIssue("The resume text is too short or the PDF did not extract cleanly.", "critical", "Use a text-based PDF or paste the resume text manually."));
  }
  if (!contactResult.details.email) {
    issues.push(makeIssue("No machine-readable email address found.", "critical", "Add a plain text email address near the top of the resume."));
  }
  if (!contactResult.details.phone) {
    issues.push(makeIssue("No clear phone number found.", "warning", "Add a phone number in a standard format with country code."));
  }
  if (!contactResult.details.linkedin) {
    issues.push(makeIssue("LinkedIn profile is missing or not detected.", "warning", "Add 'linkedin.com/in/yourname' as plain text. If it's hyperlinked, also write out the URL text."));
  }
  if (scores.keywords < 60) {
    issues.push(makeIssue(`Keyword coverage is low for the ${keywordResult.source}.`, "critical", "Mirror important job-title, tool, platform, and responsibility keywords naturally in your skills and experience."));
  }
  if (scores.formatting < 65) {
    issues.push(makeIssue("Section structure may be difficult for ATS parsers.", "warning", "Use standard headings: Summary, Skills, Experience, Projects, Education, Certifications."));
  }
  if (scores.quantification < 45) {
    issues.push(makeIssue("Few achievements include measurable impact.", "warning", "Add numbers: percentages, cost savings, uptime, users, deployments, or project scale."));
  }
  if (scores.experience < 60) {
    issues.push(makeIssue("Experience section needs stronger evidence of ownership and impact.", "warning", "Start bullets with action verbs and connect work to measurable outcomes."));
  }
  if (scores.readability < 60) {
    issues.push(makeIssue("Some sentences may be too long or use too many buzzwords.", "warning", "Keep bullet points concise. Avoid clichés like 'team player' or 'detail-oriented'. Use specific achievements instead."));
  }
  if (issues.length === 0) {
    issues.push(makeIssue("No major ATS blockers detected.", "good", "Keep tailoring keywords to each job description before applying."));
  }

  const blockers = [];
  if (!contactResult.details.email) blockers.push("Missing email");
  if (!contactResult.details.phone) blockers.push("Missing phone number");
  if (wordList(cleanText).length < 180) blockers.push("PDF may be scanned or not text-readable");
  if (scores.keywords < 50) blockers.push("Low job keyword match");
  if (scores.formatting < 50) blockers.push("Weak section structure");

  const strengths = [];
  if (scores.contact >= 75) strengths.push("Contact information is well-structured and easy to parse.");
  if (scores.skills >= 75) strengths.push("Skills section has strong keyword coverage.");
  if (scores.experience >= 75) strengths.push("Experience section shows relevant chronology, action verbs, and role evidence.");
  if (scores.quantification >= 70) strengths.push("Achievements include measurable outcomes.");
  if (scores.readability >= 75) strengths.push("Language is concise and professional.");
  if (scores.formatting >= 80) strengths.push("Clean section structure that ATS systems can parse easily.");
  if (scores.keywords >= 80) strengths.push("Strong keyword alignment with the target role.");
  if (strengths.length < 2) {
    strengths.push("The resume has enough text for an automated screening estimate.");
    strengths.push("The scoring report identifies the highest-impact fixes first.");
  }

  const quickWins = unique([
    scores.keywords < 80 && "Add 6-10 exact skills or responsibility phrases from the job description.",
    scores.quantification < 65 && "Rewrite at least half of experience bullets to include a metric or business result.",
    !contactResult.details.linkedin && "Add your full LinkedIn URL (linkedin.com/in/...) as plain text near your email.",
    !contactResult.details.github && scores.skills >= 50 && "Add your GitHub profile link if you have public repositories.",
    scores.formatting < 75 && "Rename custom headings to standard ATS headings (Experience, Skills, Education).",
    scores.skills < 75 && "Create a compact Skills section grouped by category: Languages, Frameworks, Cloud, Tools.",
    scores.readability < 70 && "Shorten long sentences. Use bullet points starting with action verbs.",
    "Save as a text-based PDF (not scanned). Avoid tables, columns, headers/footers, and text boxes.",
  ]).slice(0, 6);

  // Generate improvement roadmap
  const improvements = generateImprovementRoadmap(
    scores,
    contactResult.details,
    keywordResult.missing,
    cleanText
  );

  // Calculate projected score after improvements
  const totalImpact = improvements.reduce((sum, imp) => sum + imp.impact, 0);
  const projectedScore = clamp(overall + Math.min(totalImpact, 100 - overall));

  return {
    ...scores,
    overall,
    verdict: verdictFromScore(overall),
    summary:
      overall >= 80
        ? "This resume is well-optimized for ATS screening. It should pass most keyword and formatting filters when tailored to the target role."
        : overall >= 65
        ? "This resume has a moderate ATS compatibility. Addressing the highlighted issues can significantly improve your chances of passing automated screening."
        : "This resume may struggle with automated screening. Focus on the improvement roadmap below to address critical gaps in keywords, structure, and evidence.",
    strengths: unique(strengths).slice(0, 5),
    critical_issues: issues.slice(0, 8),
    missing_keywords: keywordResult.missing,
    matched_keywords: keywordResult.matched.slice(0, 20),
    ats_blockers: blockers,
    quick_wins: quickWins,
    improvements,
    projectedScore,
    confidence: wordList(cleanText).length >= 250 ? "High" : "Low — limited text extracted",
    word_count: wordList(cleanText).length,
    extractedUrls,
  };
}

// ── UI Components ──

function ScoreRing({ score, size = 240, stroke = 12 }) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (score / 100) * circumference;

  return (
    <div className="ring-container">
      <svg className="ring-svg" viewBox={`0 0 ${size} ${size}`}>
        <circle className="ring-bg" cx={size/2} cy={size/2} r={radius} fill="none" strokeWidth={stroke} />
        <circle
          className="ring-progress"
          cx={size/2} cy={size/2} r={radius} fill="none"
          strokeWidth={stroke} strokeLinecap="round"
          style={{ strokeDasharray: circumference, strokeDashoffset: offset, stroke: 'var(--tertiary)' }}
        />
      </svg>
      <div className="score-text" style={{ position: 'absolute' }}>
        {score}<span>%</span>
      </div>
    </div>
  );
}

function MiniBar({ score }) {
  const color = score >= 80 ? 'var(--tertiary)' : score >= 60 ? 'var(--primary)' : score >= 40 ? '#d97706' : 'var(--error)';
  return (
    <div className="metric-bar-bg">
      <div className="metric-bar-fill" style={{ width: `${score}%`, background: `linear-gradient(90deg, ${color}, ${color}aa)`, boxShadow: `0 0 8px ${color}66` }}>
        <div className="bar-pulse"></div>
      </div>
    </div>
  );
}

function Badge({ type }) {
  const styles = {
    critical: { borderColor: 'var(--error)', color: 'var(--error)' },
    warning: { borderColor: '#d97706', color: '#d97706' },
    good: { borderColor: 'var(--tertiary)', color: 'var(--tertiary)' },
  };
  const style = styles[type] || styles.warning;

  return (
    <span className="tag-badge" style={style}>
      {type}
    </span>
  );
}

function KeywordTag({ keyword, matched }) {
  return (
    <span className={`keyword-tag ${matched ? 'keyword-matched' : 'keyword-missing'}`}>
      {matched && <span className="material-symbols-outlined" style={{ fontSize: '0.75rem' }}>check</span>}
      {!matched && <span className="material-symbols-outlined" style={{ fontSize: '0.75rem' }}>close</span>}
      {keyword}
    </span>
  );
}

// ── Main Component ──

// ── AI Analysis via NVIDIA API ──

const NVIDIA_API_KEY = import.meta.env.VITE_NVIDIA_API_KEY || "";

async function callAIAnalysis(resumeText, jobDesc, scores, missingKeywords, onChunk) {
  const missingKwList = missingKeywords.map((m) => m.keyword || m).join(", ");
  const scoresSummary = CATEGORIES.map((c) => `${c.label}: ${scores[c.key]}%`).join(", ");

  const prompt = `You are an expert ATS (Applicant Tracking System) resume analyst. Analyze this resume against the job description and provide actionable, specific feedback.

RESUME TEXT:
${resumeText.slice(0, 4000)}

${jobDesc ? `JOB DESCRIPTION:\n${jobDesc.slice(0, 2000)}` : "(No job description provided)"}

CURRENT ATS SCORES: ${scoresSummary}
Overall: ${scores.overall || "N/A"}%
${missingKwList ? `MISSING KEYWORDS: ${missingKwList}` : ""}

Provide your analysis in this EXACT format:

**ATS COMPATIBILITY ASSESSMENT**
[2-3 sentences on how well this resume would perform in real ATS systems like Workday, Greenhouse, Lever, Taleo]

**CRITICAL FIXES (do these first)**
1. [Most impactful fix with specific example from the resume]
2. [Second most impactful fix]
3. [Third fix if needed]

**KEYWORD OPTIMIZATION**
[Specific keywords from the JD that should be added, and WHERE in the resume to add them - be very specific about which section]

**BULLET POINT REWRITES**
[Take 2-3 weak bullets from the resume and rewrite them with metrics, action verbs, and impact. Show before → after]

**FORMATTING RECOMMENDATIONS**
[Specific formatting changes for better ATS parsing]

**SCORE IMPROVEMENT PREDICTION**
[If the candidate implements all your suggestions, estimate what score they could achieve and why]

Be specific, reference actual content from the resume, and give actionable advice. Do NOT be generic.`;

  const response = await fetch("/api/nvidia/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${NVIDIA_API_KEY}`,
    },
    body: JSON.stringify({
      model: "z-ai/glm-5.2",
      messages: [{ role: "user", content: prompt }],
      temperature: 0.7,
      top_p: 0.9,
      max_tokens: 4096,
      stream: true,
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`AI API error (${response.status}): ${errText.slice(0, 200)}`);
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let fullText = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    const chunk = decoder.decode(value, { stream: true });
    const lines = chunk.split("\n").filter((l) => l.startsWith("data: "));

    for (const line of lines) {
      const data = line.slice(6).trim();
      if (data === "[DONE]") continue;
      try {
        const parsed = JSON.parse(data);
        const content = parsed.choices?.[0]?.delta?.content;
        if (content) {
          fullText += content;
          onChunk(fullText);
        }
      } catch {
        // skip malformed chunks
      }
    }
  }

  return fullText;
}

export default function ATSScorer() {
  const [resumeFile, setResumeFile] = useState(null);
  const [resumeText, setResumeText] = useState("");
  const [jobDesc, setJobDesc] = useState("");
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [progress, setProgress] = useState(0);
  const [loading, setLoading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [activeTab, setActiveTab] = useState("overview");
  const [aiResult, setAiResult] = useState("");
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState("");
  const fileInputRef = useRef(null);

  const textStats = useMemo(() => {
    const words = wordList(resumeText).length;
    const hasJob = jobDesc.trim().length >= 80;
    return { words, hasJob };
  }, [resumeText, jobDesc]);

  const readPdf = useCallback(async (file) => {
    if (!file) return;
    if (file.type !== "application/pdf") {
      setError("Please upload a PDF resume.");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setError("PDF must be under 8 MB.");
      return;
    }

    setError("");
    setResult(null);
    setResumeFile(file);
    setLoading(true);
    setProgress(3);

    try {
      const text = await extractPdfText(file, setProgress);
      setResumeText(text);
      if (wordList(text).length < 120) {
        setError("Only a small amount of text was extracted. If this is a scanned resume, paste the resume text manually below.");
      }
    } catch (err) {
      setError(err.message || "Could not read this PDF. Paste the resume text manually below.");
    } finally {
      setLoading(false);
      setProgress(0);
    }
  }, []);

  const onDrop = useCallback(
    (event) => {
      event.preventDefault();
      setDragging(false);
      readPdf(event.dataTransfer.files?.[0]);
    },
    [readPdf],
  );

  function analyze() {
    if (wordList(resumeText).length < 80) {
      setError("Add a resume PDF or paste at least 80 words of resume text before scoring.");
      return;
    }

    setError("");
    setActiveTab("overview");
    setResult(analyzeResume(resumeText, jobDesc));
  }

  function reset() {
    setResumeFile(null);
    setResumeText("");
    setJobDesc("");
    setResult(null);
    setError("");
    setProgress(0);
    setActiveTab("overview");
    setAiResult("");
    setAiLoading(false);
    setAiError("");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  async function runAiAnalysis() {
    if (!result || !NVIDIA_API_KEY) {
      setAiError(NVIDIA_API_KEY ? "Run ATS scan first." : "NVIDIA API key not configured.");
      return;
    }
    setAiLoading(true);
    setAiError("");
    setAiResult("");
    setActiveTab("ai");
    try {
      await callAIAnalysis(
        resumeText,
        jobDesc,
        result,
        result.missing_keywords,
        (text) => setAiResult(text)
      );
    } catch (err) {
      setAiError(err.message || "AI analysis failed. Please try again.");
    } finally {
      setAiLoading(false);
    }
  }

  return (
    <>
      <div className="bloom-1"></div>
      <div className="bloom-2"></div>

      <nav className="top-nav">
        <div className="nav-brand">
          <span className="nav-title">Lumina ATS</span>
          <span className="nav-subtitle">Elite Resume Intelligence</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          {result && (
            <button className="btn-reset" onClick={reset}>
              <span className="material-symbols-outlined">refresh</span>
              New Scan
            </button>
          )}
        </div>
      </nav>

      <main className="main-container">
        {/* Left Column: Input Panel */}
        <div className="input-panel">
          <div>
            <h2 className="panel-title">Target Position</h2>
            <p className="panel-desc">Upload your resume and paste the job description to generate elite insights.</p>
          </div>

          <div
            className={`glass-level-1 drop-zone ${dragging ? 'dragging' : ''} ${resumeFile ? 'has-file' : ''}`}
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(event) => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
          >
            <input ref={fileInputRef} type="file" accept="application/pdf" onChange={(event) => readPdf(event.target.files?.[0])} style={{ display: 'none' }} />
            <div className="drop-icon">
              <span className="material-symbols-outlined">cloud_upload</span>
            </div>
            <h3 className="drop-title">{resumeFile ? resumeFile.name : "Drag & Drop Resume"}</h3>
            <p style={{ color: 'var(--on-surface-variant)', marginBottom: '1rem' }}>or click to browse files</p>
            <div className="tag-badge">
              {loading ? `Extracting ${progress}%` : resumeFile ? `${(resumeFile.size / 1024).toFixed(1)} KB` : "PDF only, max 8 MB"}
            </div>
          </div>

          <div className="input-group">
            <label className="input-label">
              <span className="material-symbols-outlined" style={{ fontSize: '1rem' }}>work</span>
              Job Description
              {textStats.hasJob && <span className="jd-ready-badge">✓ Ready</span>}
            </label>
            <div style={{ position: 'relative' }}>
              <textarea
                className="glass-level-1 input-area"
                value={jobDesc}
                onChange={(event) => {
                  setJobDesc(event.target.value);
                  setResult(null);
                }}
                placeholder="Paste the complete job description here to calibrate the ATS algorithms..."
              ></textarea>
              <div style={{ position: 'absolute', bottom: '1rem', right: '1rem', display: 'flex', gap: '0.5rem' }}>
                 <span className="material-symbols-outlined tag-badge" style={{ cursor: 'pointer' }} onClick={() => setJobDesc('')}>delete_outline</span>
              </div>
            </div>
          </div>

          {error && (
            <div className="error-box">
              <span className="material-symbols-outlined">error</span>
              {error}
            </div>
          )}

          <button
            className="btn-primary"
            onClick={analyze}
            disabled={loading || textStats.words < 80}
          >
            <span className="material-symbols-outlined">radar</span>
            Execute ATS Scan
          </button>

          {/* Resume text area for manual paste */}
          {!resumeFile && (
            <div className="input-group">
              <label className="input-label">
                <span className="material-symbols-outlined" style={{ fontSize: '1rem' }}>edit_document</span>
                Or Paste Resume Text
              </label>
              <textarea
                className="glass-level-1 input-area"
                value={resumeText}
                onChange={(event) => {
                  setResumeText(event.target.value);
                  setResult(null);
                }}
                placeholder="Paste your resume text here if you don't have a PDF..."
                style={{ height: '160px' }}
              ></textarea>
            </div>
          )}
        </div>

        {/* Right Column: Output / Dashboard */}
        <div className="dashboard-panel">
          <div className="glass-level-1" style={{ padding: '2rem', display: 'flex', flexDirection: 'column', height: '100%', position: 'relative', overflow: 'hidden' }}>
            <div className="dashboard-glow"></div>
            
            <div className="dashboard-header">
              <h2 style={{ fontSize: '1.5rem', display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <span className="material-symbols-outlined" style={{ color: 'var(--tertiary)' }}>analytics</span>
                Live Intelligence
              </h2>
              {result && (
                <div className="status-badge">
                  <div className="status-dot"></div>
                  Analysis Complete
                </div>
              )}
            </div>

            {!result ? (
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', textAlign: 'center', padding: '2rem' }}>
                <span className="material-symbols-outlined" style={{ fontSize: '4rem', color: 'var(--on-surface-variant)', opacity: 0.5, marginBottom: '1rem' }}>satellite_alt</span>
                <h3 style={{ fontSize: '1.25rem', marginBottom: '0.5rem' }}>Awaiting Data</h3>
                <p style={{ color: 'var(--on-surface-variant)', maxWidth: '300px' }}>Upload a resume to initialize the scanning sequence and reveal ATS matching metrics.</p>
              </div>
            ) : (
              <div className="results-container">
                {/* Tab Navigation */}
                <div className="tab-nav">
                  {[
                    { key: "overview", label: "Overview", icon: "dashboard" },
                    { key: "keywords", label: "Keywords", icon: "key" },
                    { key: "details", label: "All Metrics", icon: "bar_chart" },
                    { key: "roadmap", label: "Roadmap", icon: "rocket_launch" },
                    { key: "ai", label: "AI Insights", icon: "auto_awesome" },
                  ].map((tab) => (
                    <button
                      key={tab.key}
                      className={`tab-btn ${activeTab === tab.key ? 'tab-active' : ''}`}
                      onClick={() => setActiveTab(tab.key)}
                    >
                      <span className="material-symbols-outlined">{tab.icon}</span>
                      {tab.label}
                    </button>
                  ))}
                </div>

                {/* Overview Tab */}
                {activeTab === "overview" && (
                  <div className="tab-content">
                    <div className="score-display">
                      <ScoreRing score={result.overall} />
                      <div className="verdict-label" style={{ color: result.overall >= 78 ? 'var(--tertiary)' : result.overall >= 60 ? 'var(--primary)' : 'var(--error)' }}>
                        {result.verdict}
                      </div>
                      <p style={{ marginTop: '0.75rem', color: 'var(--on-surface-variant)', textAlign: 'center', maxWidth: '350px', fontSize: '0.875rem' }}>
                        {result.summary}
                      </p>
                    </div>

                    <div className="metrics-grid">
                      {CATEGORIES.slice(0, 4).map((category) => (
                        <div key={category.key} className={`glass-level-2 metric-card ${category.colorClass}`}>
                          <div className="metric-header">
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                              <span className="material-symbols-outlined">{category.icon}</span>
                              {category.label}
                            </div>
                            <span>{result[category.key]}%</span>
                          </div>
                          <MiniBar score={result[category.key]} />
                        </div>
                      ))}
                    </div>

                    {/* AI Analysis Button */}
                    {NVIDIA_API_KEY && (
                      <button
                        className="btn-ai"
                        onClick={runAiAnalysis}
                        disabled={aiLoading}
                        style={{ marginTop: '1rem' }}
                      >
                        <span className="material-symbols-outlined">auto_awesome</span>
                        {aiLoading ? "AI Analyzing..." : "Get AI-Powered Deep Analysis"}
                      </button>
                    )}

                    {/* Projected Score */}
                    {result.projectedScore > result.overall && (
                      <div className="glass-level-2 projected-score-card">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                          <span className="material-symbols-outlined" style={{ color: 'var(--tertiary)', fontSize: '1.5rem' }}>trending_up</span>
                          <div>
                            <strong style={{ fontSize: '0.875rem' }}>Potential Score After Improvements</strong>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '0.25rem' }}>
                              <span style={{ color: 'var(--on-surface-variant)' }}>{result.overall}%</span>
                              <span className="material-symbols-outlined" style={{ fontSize: '1rem', color: 'var(--tertiary)' }}>arrow_forward</span>
                              <span style={{ color: 'var(--tertiary)', fontWeight: 700, fontSize: '1.25rem' }}>{result.projectedScore}%</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Critical Issues */}
                    {result.critical_issues.length > 0 && (
                      <div className="issues-section glass-level-2" style={{ padding: '1.5rem', marginTop: '1rem' }}>
                        <h3 style={{ fontSize: '1rem', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <span className="material-symbols-outlined" style={{ color: 'var(--error)' }}>warning</span>
                          Critical Priorities
                        </h3>
                        {result.critical_issues.slice(0, 4).map((issue, index) => (
                          <div key={index} className={`issue-item ${issue.severity === 'good' ? 'win' : ''}`}>
                            <span className="material-symbols-outlined">{issue.severity === 'good' ? 'check_circle' : 'error'}</span>
                            <div>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                                <strong style={{ fontSize: '0.875rem' }}>{issue.issue}</strong>
                                <Badge type={issue.severity} />
                              </div>
                              <p style={{ color: 'var(--on-surface-variant)', marginTop: '0.25rem', fontSize: '0.8125rem' }}>{issue.fix}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Keywords Tab */}
                {activeTab === "keywords" && (
                  <div className="tab-content">
                    <div className="keyword-section">
                      <h3 className="section-title">
                        <span className="material-symbols-outlined" style={{ color: 'var(--tertiary)' }}>check_circle</span>
                        Matched Keywords ({result.matched_keywords.length})
                      </h3>
                      <div className="keyword-tags-grid">
                        {result.matched_keywords.map((kw, i) => (
                          <KeywordTag key={i} keyword={kw} matched={true} />
                        ))}
                        {result.matched_keywords.length === 0 && (
                          <p style={{ color: 'var(--on-surface-variant)', fontSize: '0.875rem', gridColumn: '1 / -1' }}>
                            No matching keywords found. Paste a job description for targeted analysis.
                          </p>
                        )}
                      </div>
                    </div>

                    {result.missing_keywords.length > 0 && (
                      <div className="keyword-section" style={{ marginTop: '1.5rem' }}>
                        <h3 className="section-title">
                          <span className="material-symbols-outlined" style={{ color: 'var(--error)' }}>cancel</span>
                          Missing Keywords ({result.missing_keywords.length})
                          <span style={{ fontSize: '0.75rem', color: 'var(--on-surface-variant)', fontWeight: 400 }}>— Add these to boost your score</span>
                        </h3>
                        <div className="keyword-tags-grid">
                          {result.missing_keywords.map((item, i) => (
                            <KeywordTag key={i} keyword={item.keyword || item} matched={false} />
                          ))}
                        </div>

                        {/* Copy-paste block */}
                        <div className="glass-level-2 copy-keywords-block">
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
                            <span className="material-symbols-outlined" style={{ fontSize: '1rem', color: 'var(--primary)' }}>content_copy</span>
                            <strong style={{ fontSize: '0.8125rem' }}>Quick Copy — Add these to your Skills section:</strong>
                          </div>
                          <code className="keywords-copy-text">
                            {result.missing_keywords.map((m) => m.keyword || m).join(", ")}
                          </code>
                        </div>
                      </div>
                    )}

                    {/* Strengths */}
                    {result.strengths.length > 0 && (
                      <div className="keyword-section" style={{ marginTop: '1.5rem' }}>
                        <h3 className="section-title">
                          <span className="material-symbols-outlined" style={{ color: 'var(--tertiary)' }}>thumb_up</span>
                          Strengths
                        </h3>
                        {result.strengths.map((s, i) => (
                          <div key={i} className="issue-item win" style={{ marginBottom: '0.5rem' }}>
                            <span className="material-symbols-outlined">verified</span>
                            <p style={{ fontSize: '0.875rem' }}>{s}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* All Metrics Tab */}
                {activeTab === "details" && (
                  <div className="tab-content">
                    <div className="all-metrics-list">
                      {CATEGORIES.map((category) => (
                        <div key={category.key} className="glass-level-2 metric-detail-card">
                          <div className="metric-detail-header">
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                              <div className={`metric-icon-circle ${category.colorClass}`}>
                                <span className="material-symbols-outlined">{category.icon}</span>
                              </div>
                              <div>
                                <strong>{category.label}</strong>
                                <div style={{ fontSize: '0.75rem', color: 'var(--on-surface-variant)' }}>
                                  Weight: {Math.round(category.weight * 100)}%
                                </div>
                              </div>
                            </div>
                            <div className="metric-detail-score">
                              <span className={`score-value ${result[category.key] >= 75 ? 'score-good' : result[category.key] >= 50 ? 'score-mid' : 'score-low'}`}>
                                {result[category.key]}%
                              </span>
                            </div>
                          </div>
                          <MiniBar score={result[category.key]} />
                        </div>
                      ))}
                    </div>

                    {/* Word count & confidence */}
                    <div className="glass-level-2 info-card" style={{ marginTop: '1rem' }}>
                      <div className="info-row">
                        <span>Word Count</span>
                        <strong>{result.word_count}</strong>
                      </div>
                      <div className="info-row">
                        <span>Confidence</span>
                        <strong>{result.confidence}</strong>
                      </div>
                      <div className="info-row">
                        <span>URLs Detected</span>
                        <strong>{result.extractedUrls.length}</strong>
                      </div>
                    </div>
                  </div>
                )}

                {/* Roadmap Tab */}
                {activeTab === "roadmap" && (
                  <div className="tab-content">
                    {result.projectedScore > result.overall && (
                      <div className="glass-level-2 projected-score-card" style={{ marginBottom: '1.5rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                            <span className="material-symbols-outlined" style={{ color: 'var(--tertiary)', fontSize: '2rem' }}>rocket_launch</span>
                            <div>
                              <strong>Score Improvement Potential</strong>
                              <p style={{ fontSize: '0.8125rem', color: 'var(--on-surface-variant)', marginTop: '0.25rem' }}>
                                Complete all items below to reach your target score
                              </p>
                            </div>
                          </div>
                          <div style={{ textAlign: 'right' }}>
                            <div style={{ fontSize: '0.8125rem', color: 'var(--on-surface-variant)' }}>Current → Target</div>
                            <div style={{ fontSize: '1.5rem', fontWeight: 900 }}>
                              <span style={{ color: 'var(--on-surface-variant)' }}>{result.overall}</span>
                              <span style={{ color: 'var(--primary)', margin: '0 0.25rem' }}>→</span>
                              <span style={{ color: 'var(--tertiary)' }}>{result.projectedScore}</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}

                    {result.improvements.length > 0 ? (
                      <div className="roadmap-list">
                        {result.improvements.map((imp, idx) => (
                          <div key={idx} className="glass-level-2 roadmap-item">
                            <div className="roadmap-number">{idx + 1}</div>
                            <div style={{ flex: 1 }}>
                              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
                                <strong style={{ fontSize: '0.9375rem' }}>{imp.title}</strong>
                                <span className="impact-badge">+{imp.impact} pts</span>
                              </div>
                              <p style={{ fontSize: '0.8125rem', color: 'var(--on-surface-variant)', lineHeight: 1.5 }}>
                                {imp.description}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div style={{ textAlign: 'center', padding: '2rem', color: 'var(--on-surface-variant)' }}>
                        <span className="material-symbols-outlined" style={{ fontSize: '3rem', color: 'var(--tertiary)', marginBottom: '0.5rem' }}>verified</span>
                        <h3>Your resume is well-optimized!</h3>
                        <p>No major improvements needed. Keep tailoring to each JD.</p>
                      </div>
                    )}

                    {/* Quick Wins */}
                    {result.quick_wins.length > 0 && (
                      <div className="glass-level-2" style={{ padding: '1.5rem', marginTop: '1.5rem' }}>
                        <h3 style={{ fontSize: '1rem', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                          <span className="material-symbols-outlined" style={{ color: 'var(--primary)' }}>bolt</span>
                          Quick Wins
                        </h3>
                        {result.quick_wins.map((win, index) => (
                          <div key={index} className="issue-item win" style={{ marginBottom: '0.5rem' }}>
                            <span className="material-symbols-outlined">check_circle</span>
                            <p style={{ fontSize: '0.8125rem' }}>{win}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* AI Insights Tab */}
                {activeTab === "ai" && (
                  <div className="tab-content">
                    {!NVIDIA_API_KEY && (
                      <div className="error-box" style={{ marginBottom: '1rem' }}>
                        <span className="material-symbols-outlined">warning</span>
                        NVIDIA API key not configured. Add VITE_NVIDIA_API_KEY to your .env file.
                      </div>
                    )}

                    {!aiResult && !aiLoading && !aiError && (
                      <div style={{ textAlign: 'center', padding: '3rem 1rem' }}>
                        <span className="material-symbols-outlined" style={{ fontSize: '3.5rem', color: '#7c3aed', marginBottom: '1rem', display: 'block' }}>auto_awesome</span>
                        <h3 style={{ fontSize: '1.25rem', marginBottom: '0.5rem' }}>AI-Powered Deep Analysis</h3>
                        <p style={{ color: 'var(--on-surface-variant)', maxWidth: '400px', margin: '0 auto 1.5rem', fontSize: '0.875rem' }}>
                          Get expert AI analysis with specific bullet rewrites, keyword placement suggestions, and predicted score improvements.
                        </p>
                        <button className="btn-ai" onClick={runAiAnalysis} disabled={aiLoading || !NVIDIA_API_KEY} style={{ maxWidth: '320px', margin: '0 auto' }}>
                          <span className="material-symbols-outlined">auto_awesome</span>
                          Run AI Analysis
                        </button>
                      </div>
                    )}

                    {aiLoading && (
                      <div className="ai-loading">
                        <div className="ai-spinner"></div>
                        <span>AI is analyzing your resume... This may take 15-30 seconds.</span>
                      </div>
                    )}

                    {aiError && (
                      <div className="error-box" style={{ marginBottom: '1rem' }}>
                        <span className="material-symbols-outlined">error</span>
                        {aiError}
                      </div>
                    )}

                    {aiResult && (
                      <div className="glass-level-2 ai-result-card">
                        <h3>
                          <span className="material-symbols-outlined">auto_awesome</span>
                          AI Expert Analysis
                        </h3>
                        <div className="ai-content">
                          {aiResult.split('\n').map((line, i) => {
                            if (line.startsWith('**') && line.endsWith('**')) {
                              return <h4 key={i} style={{ color: '#c084fc', marginTop: '1.25rem', marginBottom: '0.5rem', fontSize: '0.9375rem' }}>{line.replace(/\*\*/g, '')}</h4>;
                            }
                            if (line.startsWith('**')) {
                              return <p key={i} style={{ marginBottom: '0.25rem' }}><strong style={{ color: 'var(--primary)' }}>{line.replace(/\*\*/g, '')}</strong></p>;
                            }
                            if (line.trim() === '') return <br key={i} />;
                            return <p key={i} style={{ marginBottom: '0.25rem' }}>{line}</p>;
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </main>
    </>
  );
}
