import { useCallback, useMemo, useRef, useState } from "react";
import './ats_resume_scorer.css';

const PDFJS_VERSION = "3.11.174";
const PDFJS_SCRIPT = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VERSION}/pdf.min.js`;
const PDFJS_WORKER = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/${PDFJS_VERSION}/pdf.worker.min.js`;

const CATEGORIES = [
  { key: "keywords", label: "Keyword Match", weight: "25%" },
  { key: "formatting", label: "ATS Formatting", weight: "16%" },
  { key: "contact", label: "Contact Details", weight: "10%" },
  { key: "experience", label: "Experience", weight: "16%" },
  { key: "education", label: "Education", weight: "7%" },
  { key: "skills", label: "Skills", weight: "12%" },
  { key: "readability", label: "Readability", weight: "6%" },
  { key: "quantification", label: "Metrics", weight: "5%" },
  { key: "length", label: "Length", weight: "3%" },
];

const STOP_WORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "by", "for", "from", "has",
  "have", "in", "is", "it", "of", "on", "or", "our", "that", "the", "this",
  "to", "we", "with", "you", "your", "will", "work", "working", "team",
  "teams", "role", "candidate", "experience", "skills", "ability", "using",
  "use", "job", "required", "preferred", "responsibilities", "requirements",
]);

const ACTION_VERBS = [
  "achieved", "automated", "built", "collaborated", "created", "decreased",
  "delivered", "designed", "developed", "drove", "enhanced", "executed",
  "generated", "implemented", "improved", "increased", "launched", "led",
  "managed", "migrated", "optimized", "owned", "reduced", "resolved",
  "scaled", "shipped", "streamlined", "tested", "trained", "transformed",
];

const SKILL_BANK = [
  "aws", "azure", "gcp", "docker", "kubernetes", "terraform", "jenkins",
  "github actions", "gitlab ci", "ci/cd", "linux", "shell scripting",
  "python", "java", "javascript", "typescript", "react", "node.js",
  "spring boot", "sql", "mysql", "postgresql", "mongodb", "redis",
  "rest api", "graphql", "microservices", "devops", "sre", "monitoring",
  "prometheus", "grafana", "ansible", "nginx", "apache", "git", "jira",
  "agile", "scrum", "data analysis", "excel", "power bi", "tableau",
  "machine learning", "security", "networking", "communication",
  "leadership", "problem solving", "stakeholder management",
];

const DEGREE_TERMS = [
  "bachelor", "b.tech", "btech", "b.e", "master", "m.tech", "mba", "bca",
  "mca", "diploma", "phd", "degree", "university", "college", "institute",
];

let pdfJsPromise;

function clamp(value, min = 0, max = 100) {
  return Math.max(min, Math.min(max, Math.round(value)));
}

function normalize(text) {
  return ` ${text.toLowerCase().replace(/[^a-z0-9+#./%-]+/g, " ")} `;
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\\]\\\\]/g, "\\\\$&");
}

function includesTerm(normalizedText, term) {
  const normalizedTerm = normalize(term).trim();
  if (!normalizedTerm) return false;

  if (/^[a-z0-9 ]+$/.test(normalizedTerm)) {
    return new RegExp(`\\b${escapeRegex(normalizedTerm)}\\b`, "i").test(normalizedText);
  }

  return normalizedText.includes(` ${normalizedTerm} `) || normalizedText.includes(normalizedTerm);
}

function wordList(text) {
  return text.toLowerCase().match(/[a-z][a-z0-9+#./-]{1,}/g) || [];
}

function unique(items) {
  return [...new Set(items.filter(Boolean))];
}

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

function extractJobKeywords(jobDesc) {
  const normalizedJob = normalize(jobDesc);
  const bankMatches = SKILL_BANK.filter((skill) => includesTerm(normalizedJob, skill));
  const words = wordList(jobDesc).filter((word) => word.length > 2 && !STOP_WORDS.has(word));
  const counts = new Map();

  words.forEach((word) => counts.set(word, (counts.get(word) || 0) + 1));

  const frequentWords = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 24)
    .map(([word]) => word);

  const phrases = [];
  for (let index = 0; index < words.length - 1; index += 1) {
    const first = words[index];
    const second = words[index + 1];
    if (!STOP_WORDS.has(first) && !STOP_WORDS.has(second)) {
      phrases.push(`${first} ${second}`);
    }
  }

  return unique([...bankMatches, ...phrases.slice(0, 12), ...frequentWords]).slice(0, 35);
}

function getLines(text) {
  return text.split(/\n+/).map((line) => line.trim()).filter(Boolean);
}

function sectionPresent(text, patterns) {
  return patterns.some((pattern) => pattern.test(text));
}

function scoreKeywords(text, jobDesc) {
  const normalizedResume = normalize(text);
  const jobKeywords = extractJobKeywords(jobDesc);

  if (jobKeywords.length > 0) {
    const matched = jobKeywords.filter((keyword) => includesTerm(normalizedResume, keyword));
    const missing = jobKeywords.filter((keyword) => !includesTerm(normalizedResume, keyword)).slice(0, 12);
    const coverageScore = (matched.length / jobKeywords.length) * 100;
    const actionScore = ACTION_VERBS.filter((verb) => includesTerm(normalizedResume, verb)).length * 4;

    return {
      score: clamp(coverageScore * 0.86 + Math.min(actionScore, 14)),
      matched,
      missing,
      source: "job description",
    };
  }

  const skillMatches = SKILL_BANK.filter((skill) => includesTerm(normalizedResume, skill));
  const actionMatches = ACTION_VERBS.filter((verb) => includesTerm(normalizedResume, verb));

  return {
    score: clamp(skillMatches.length * 5 + actionMatches.length * 2.5, 20, 92),
    matched: skillMatches,
    missing: SKILL_BANK.filter((skill) => !includesTerm(normalizedResume, skill)).slice(0, 8),
    source: "general ATS benchmark",
  };
}

function scoreContact(text) {
  const top = getLines(text).slice(0, 8).join(" ");
  const email = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i.test(text);
  const phone = /(?:\+?\d{1,3}[-.\s]?)?(?:\(?\d{3,5}\)?[-.\s]?)?\d{3,5}[-.\s]?\d{4}/.test(text);
  const linkedin = /linkedin\.com\/in\/[a-z0-9-_%]+/i.test(text);
  const portfolio = /(github\.com|gitlab\.com|behance\.net|portfolio|personal website|https?:\/\/)/i.test(text);
  const location = /\b(remote|india|united states|usa|canada|uk|[a-z]+,\s*[a-z]{2,})\b/i.test(top);
  const probableName = getLines(text).slice(0, 3).some((line) => {
    const cleaned = line.replace(/[^a-zA-Z ]/g, " ").trim();
    const parts = cleaned.split(/\s+/);
    return parts.length >= 2 && parts.length <= 4 && !/resume|curriculum|email|phone/i.test(line);
  });

  return {
    score: clamp((email ? 24 : 0) + (phone ? 22 : 0) + (linkedin ? 18 : 0) + (portfolio ? 12 : 0) + (location ? 10 : 0) + (probableName ? 14 : 0)),
    details: { email, phone, linkedin, portfolio, location, probableName },
  };
}

function scoreFormatting(text) {
  const lines = getLines(text);
  const lower = text.toLowerCase();
  const sectionCount = [
    /\b(professional summary|summary|profile|objective)\b/i,
    /\b(work experience|professional experience|employment|internship|projects)\b/i,
    /\b(skills|technical skills|core competencies)\b/i,
    /\b(education|academic)\b/i,
    /\b(certifications|licenses|awards)\b/i,
  ].filter((pattern) => pattern.test(text)).length;
  const dateCount = (text.match(/\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+\d{4}\b|\b20\d{2}\b|\b19\d{2}\b/gi) || []).length;
  const unreadableSymbols = (text.match(/[^\x00-\x7F]/g) || []).length;
  const averageLineLength = lines.length ? lines.join("").length / lines.length : 0;
  const hasContactNearTop = /@|linkedin|github|\+?\d/.test(lines.slice(0, 8).join(" ").toLowerCase());
  const suspiciousTableText = /\b(table|text box|image only|scan)\b/i.test(lower);

  return clamp(
    sectionCount * 13 +
      Math.min(dateCount * 3, 18) +
      (hasContactNearTop ? 14 : 0) +
      (averageLineLength >= 22 && averageLineLength <= 115 ? 18 : 8) -
      Math.min(unreadableSymbols * 1.5, 12) -
      (suspiciousTableText ? 8 : 0),
    8,
    96,
  );
}

function scoreExperience(text) {
  const lines = getLines(text);
  const normalizedText = normalize(text);
  const hasExperience = sectionPresent(text, [
    /\bwork experience\b/i,
    /\bprofessional experience\b/i,
    /\bemployment\b/i,
    /\binternship\b/i,
    /\bprojects\b/i,
  ]);
  const dateCount = (text.match(/\b(?:present|current|20\d{2}|19\d{2})\b/gi) || []).length;
  const actionCount = ACTION_VERBS.filter((verb) => includesTerm(normalizedText, verb)).length;
  const bulletLike = lines.filter((line) => /^[-*\u2022]|^\d+\./.test(line) || ACTION_VERBS.some((verb) => line.toLowerCase().startsWith(verb))).length;

  return clamp(
    (hasExperience ? 25 : 5) +
      Math.min(dateCount * 4, 22) +
      Math.min(actionCount * 4, 28) +
      Math.min(bulletLike * 3, 25),
    5,
    98,
  );
}

function scoreEducation(text) {
  const normalizedText = normalize(text);
  const hasEducationSection = /\beducation|academic|qualification\b/i.test(text);
  const degreeMatches = DEGREE_TERMS.filter((term) => includesTerm(normalizedText, term)).length;
  const hasYear = /\b(19|20)\d{2}\b/.test(text);
  const hasGrade = /\b(cgpa|gpa|grade|percentage|%)\b/i.test(text);

  return clamp((hasEducationSection ? 36 : 8) + Math.min(degreeMatches * 12, 36) + (hasYear ? 16 : 0) + (hasGrade ? 12 : 0), 6, 96);
}

function scoreSkills(text) {
  const normalizedText = normalize(text);
  const hasSkillsSection = /\b(skills|technical skills|tools|technologies|core competencies)\b/i.test(text);
  const skillMatches = SKILL_BANK.filter((skill) => includesTerm(normalizedText, skill));
  const organized = /skills[\s\S]{0,500}(,|\||\n|-)/i.test(text);

  return clamp((hasSkillsSection ? 28 : 8) + Math.min(skillMatches.length * 5, 54) + (organized ? 14 : 0), 5, 98);
}

function scoreReadability(text) {
  const sentences = text.split(/[.!?]+/).map((sentence) => sentence.trim()).filter((sentence) => sentence.length > 20);
  const words = wordList(text);
  const averageSentenceLength = sentences.length ? words.length / sentences.length : 28;
  const longSentenceShare = sentences.length ? sentences.filter((sentence) => wordList(sentence).length > 28).length / sentences.length : 0.5;
  const buzzwordCount = (text.match(/\b(dynamic|hardworking|go-getter|synergy|passionate|responsible for)\b/gi) || []).length;
  const activeVerbCount = ACTION_VERBS.filter((verb) => includesTerm(normalize(text), verb)).length;

  return clamp(
    82 -
      Math.max(averageSentenceLength - 18, 0) * 1.2 -
      longSentenceShare * 22 -
      buzzwordCount * 3 +
      Math.min(activeVerbCount * 2, 12),
    15,
    96,
  );
}

function scoreQuantification(text) {
  const lines = getLines(text);
  const evidenceLines = lines.filter((line) => /\b(\d+%?|\$[\d,.]+|rs\.?\s?[\d,.]+|inr\s?[\d,.]+|[0-9]+x|kpi|revenue|cost|users|tickets|deployments|uptime|latency|hours|days)\b/i.test(line));
  const bulletLines = lines.filter((line) => /^[-*\u2022]|^\d+\./.test(line) || ACTION_VERBS.some((verb) => line.toLowerCase().startsWith(verb)));
  const denominator = Math.max(bulletLines.length, Math.min(lines.length, 12), 1);

  return clamp((evidenceLines.length / denominator) * 100, 0, 96);
}

function scoreLength(text) {
  const words = wordList(text).length;

  if (words < 180) return clamp(words / 2.4);
  if (words <= 850) return 94;
  if (words <= 1150) return 84;
  if (words <= 1450) return 68;
  return 45;
}

function verdictFromScore(score) {
  if (score >= 85) return "Excellent";
  if (score >= 74) return "Strong";
  if (score >= 60) return "Moderate";
  if (score >= 45) return "Weak";
  return "Poor";
}

function makeIssue(issue, severity, fix) {
  return { issue, severity, fix };
}

function analyzeResume(text, jobDesc) {
  const cleanText = text.trim();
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

  const overall = clamp(
    scores.keywords * 0.25 +
      scores.formatting * 0.16 +
      scores.contact * 0.10 +
      scores.experience * 0.16 +
      scores.education * 0.07 +
      scores.skills * 0.12 +
      scores.readability * 0.06 +
      scores.quantification * 0.05 +
      scores.length * 0.03,
  );

  const issues = [];
  if (wordList(cleanText).length < 180) issues.push(makeIssue("The resume text is too short or the PDF did not extract cleanly.", "critical", "Use a text-based PDF or paste the resume text manually."));
  if (!contactResult.details.email) issues.push(makeIssue("No machine-readable email address found.", "critical", "Add a plain text email address near the top of the resume."));
  if (!contactResult.details.phone) issues.push(makeIssue("No clear phone number found.", "warning", "Add a phone number in a standard format with country code if applicable."));
  if (!contactResult.details.linkedin) issues.push(makeIssue("LinkedIn profile is missing or not written as a full URL.", "warning", "Add a full linkedin.com/in/... profile URL."));
  if (scores.keywords < 60) issues.push(makeIssue(`Keyword coverage is low for the ${keywordResult.source}.`, "critical", "Mirror important job-title, tool, platform, and responsibility keywords naturally in skills and experience bullets."));
  if (scores.formatting < 65) issues.push(makeIssue("Section structure may be difficult for ATS parsers.", "warning", "Use standard headings such as Summary, Skills, Experience, Projects, Education, and Certifications."));
  if (scores.quantification < 45) issues.push(makeIssue("Few achievements include measurable impact.", "warning", "Add numbers such as percentages, cost savings, uptime, users, tickets, deployments, or project scale."));
  if (scores.experience < 60) issues.push(makeIssue("Experience bullets need stronger evidence of ownership and impact.", "warning", "Start bullets with action verbs and connect work to outcomes."));
  if (issues.length === 0) issues.push(makeIssue("No major ATS blockers detected from extracted text.", "good", "Keep tailoring keywords to each job description before applying."));

  const blockers = [];
  if (!contactResult.details.email) blockers.push("Missing email");
  if (!contactResult.details.phone) blockers.push("Missing phone number");
  if (wordList(cleanText).length < 180) blockers.push("PDF may be scanned or not text-readable");
  if (scores.keywords < 50) blockers.push("Low job keyword match");
  if (scores.formatting < 50) blockers.push("Weak section structure");

  const strengths = [];
  if (scores.contact >= 75) strengths.push("Contact information is easy for screening systems to parse.");
  if (scores.skills >= 75) strengths.push("Skills and tools are visible enough for keyword-based filters.");
  if (scores.experience >= 75) strengths.push("Experience section shows relevant chronology, action verbs, and role evidence.");
  if (scores.quantification >= 70) strengths.push("Achievements include measurable outcomes.");
  if (scores.readability >= 75) strengths.push("Language is concise and readable.");
  if (strengths.length < 3) {
    strengths.push("The resume has enough text for an automated screening estimate.");
    strengths.push("The scoring report identifies the highest-impact fixes first.");
  }

  const quickWins = unique([
    scores.keywords < 75 && "Add 6-10 exact skills or responsibility phrases from the job description.",
    scores.quantification < 65 && "Rewrite at least half of experience bullets to include a metric or business result.",
    !contactResult.details.linkedin && "Add a full LinkedIn URL near your email and phone.",
    scores.formatting < 75 && "Rename custom headings to standard ATS headings.",
    scores.skills < 75 && "Create a compact Skills section grouped by tools, languages, platforms, and methods.",
    "Save as a text-based PDF, not a scanned image.",
  ]).slice(0, 5);

  return {
    ...scores,
    overall,
    verdict: verdictFromScore(overall),
    summary:
      overall >= 75
        ? "This resume is likely to pass many keyword and formatting screens when tailored to the target role. Final ranking still depends on the employer's exact ATS rules, recruiter filters, and applicant pool."
        : "This resume may struggle in automated screening unless the missing keywords, structure, and evidence gaps are fixed. Focus first on contact parsing, job-description keywords, and quantified experience bullets.",
    strengths: unique(strengths).slice(0, 4),
    critical_issues: issues.slice(0, 7),
    missing_keywords: keywordResult.missing,
    matched_keywords: keywordResult.matched.slice(0, 16),
    ats_blockers: blockers,
    quick_wins: quickWins,
    confidence: wordList(cleanText).length >= 250 ? "High for text-based ATS checks" : "Low because little text was extracted",
    word_count: wordList(cleanText).length,
  };
}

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
  return (
    <div className="metric-bar-bg">
      <div className="metric-bar-fill" style={{ width: `${score}%` }}>
        <div className="bar-pulse"></div>
      </div>
    </div>
  );
}

function Badge({ type }) {
  const styles = {
    critical: { borderColor: 'var(--error)', color: 'var(--error)' },
    warning: { borderColor: 'var(--primary)', color: 'var(--primary)' },
    good: { borderColor: 'var(--tertiary)', color: 'var(--tertiary)' },
  };
  const style = styles[type] || styles.warning;

  return (
    <span className="tag-badge" style={style}>
      {type}
    </span>
  );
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
  const [darkMode, setDarkMode] = useState(false);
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
    setResult(analyzeResume(resumeText, jobDesc));
  }

  function reset() {
    setResumeFile(null);
    setResumeText("");
    setJobDesc("");
    setResult(null);
    setError("");
    setProgress(0);
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  const verdictColor = {
    Excellent: "#16a34a",
    Strong: "#22c55e",
    Moderate: "#d97706",
    Weak: "#ea580c",
    Poor: "#dc2626",
  };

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
          <span className="material-symbols-outlined" style={{ color: 'var(--primary)', cursor: 'pointer' }}>notifications</span>
          <span className="material-symbols-outlined" style={{ color: 'var(--primary)', cursor: 'pointer' }}>account_circle</span>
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
              <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
                <div className="score-display">
                  <ScoreRing score={result.overall} />
                  <p style={{ marginTop: '1.5rem', color: 'var(--on-surface-variant)', textAlign: 'center', maxWidth: '300px' }}>
                    {result.summary}
                  </p>
                </div>

                <div className="metrics-grid">
                  {CATEGORIES.slice(0,4).map((category, idx) => {
                    const colorClasses = ['metric-keywords', 'metric-format', 'metric-exp', 'metric-keywords'];
                    const icons = ['key', 'view_quilt', 'timeline', 'psychology'];
                    return (
                      <div key={category.key} className={`glass-level-2 metric-card ${colorClasses[idx]}`}>
                        <div className="metric-header">
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                            <span className="material-symbols-outlined">{icons[idx]}</span>
                            {category.label}
                          </div>
                          <span>{result[category.key]}%</span>
                        </div>
                        <MiniBar score={result[category.key]} />
                      </div>
                    );
                  })}
                </div>

                {result.critical_issues.length > 0 && (
                  <div className="issues-section glass-level-2" style={{ padding: '1.5rem', marginTop: '1.5rem' }}>
                    <h3 style={{ fontSize: '1.125rem', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <span className="material-symbols-outlined" style={{ color: 'var(--error)' }}>warning</span>
                      Critical Priorities
                    </h3>
                    {result.critical_issues.slice(0, 3).map((issue, index) => (
                      <div key={index} className="issue-item">
                        <span className="material-symbols-outlined">error</span>
                        <div>
                          <strong>{issue.issue}</strong>
                          <p style={{ color: 'var(--on-surface-variant)', marginTop: '0.25rem' }}>{issue.fix}</p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                
                {result.quick_wins.length > 0 && (
                  <div className="issues-section glass-level-2" style={{ padding: '1.5rem', marginTop: '1.5rem' }}>
                    <h3 style={{ fontSize: '1.125rem', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <span className="material-symbols-outlined" style={{ color: 'var(--tertiary)' }}>verified</span>
                      Quick Wins
                    </h3>
                    {result.quick_wins.slice(0, 3).map((win, index) => (
                      <div key={index} className="issue-item win">
                        <span className="material-symbols-outlined">check_circle</span>
                        <div>
                          <strong>Optimization Path</strong>
                          <p style={{ color: 'var(--on-surface-variant)', marginTop: '0.25rem' }}>{win}</p>
                        </div>
                      </div>
                    ))}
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
