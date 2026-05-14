import { useCallback, useMemo, useRef, useState } from "react";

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
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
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

  return pages.join("\n\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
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

function ScoreRing({ score, size = 132, stroke = 12 }) {
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (score / 100) * circumference;
  const color = score >= 80 ? "#16a34a" : score >= 60 ? "#d97706" : "#dc2626";

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ flex: "0 0 auto" }}>
      <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="#e5e7eb" strokeWidth={stroke} />
      <circle
        cx={size / 2}
        cy={size / 2}
        r={radius}
        fill="none"
        stroke={color}
        strokeWidth={stroke}
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        strokeLinecap="round"
        style={{ transform: "rotate(-90deg)", transformOrigin: "50% 50%", transition: "stroke-dashoffset 700ms ease" }}
      />
      <text x="50%" y="48%" textAnchor="middle" dominantBaseline="central" style={{ fill: color, fontSize: 30, fontWeight: 800 }}>
        {score}
      </text>
      <text x="50%" y="68%" textAnchor="middle" dominantBaseline="central" style={{ fill: "#64748b", fontSize: 12, fontWeight: 700 }}>
        /100
      </text>
    </svg>
  );
}

function MiniBar({ score }) {
  const color = score >= 80 ? "#16a34a" : score >= 60 ? "#d97706" : "#dc2626";

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <div style={{ flex: 1, height: 7, background: "#e5e7eb", borderRadius: 999, overflow: "hidden" }}>
        <div style={{ width: `${score}%`, height: "100%", background: color, borderRadius: 999 }} />
      </div>
      <strong style={{ width: 34, textAlign: "right", color, fontVariantNumeric: "tabular-nums", fontSize: 13 }}>{score}</strong>
    </div>
  );
}

function Badge({ type }) {
  const styles = {
    critical: { background: "#fee2e2", color: "#b91c1c", label: "Critical" },
    warning: { background: "#fef3c7", color: "#92400e", label: "Improve" },
    good: { background: "#dcfce7", color: "#166534", label: "Good" },
  };
  const style = styles[type] || styles.warning;

  return (
    <span style={{ ...style, borderRadius: 5, padding: "3px 8px", fontSize: 11, fontWeight: 800, textTransform: "uppercase", letterSpacing: "0.04em" }}>
      {style.label}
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
    <div style={{ minHeight: "100vh", background: "#f8fafc", color: "#0f172a", fontFamily: "Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, Segoe UI, sans-serif" }}>
      <div style={{ borderBottom: "1px solid #e2e8f0", background: "#ffffff" }}>
        <div style={{ maxWidth: 1120, margin: "0 auto", padding: "18px 24px", display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
          <div style={{ width: 42, height: 42, borderRadius: 8, background: "#0f172a", color: "#fff", display: "grid", placeItems: "center", fontWeight: 900 }}>ATS</div>
          <div>
            <h1 style={{ margin: 0, fontSize: 21, lineHeight: 1.2 }}>ATS Resume Scorer</h1>
            <p style={{ margin: "3px 0 0", color: "#64748b", fontSize: 13 }}>Local PDF text extraction plus explainable screening checks</p>
          </div>
          <div style={{ marginLeft: "auto", color: "#475569", fontSize: 12, maxWidth: 360 }}>
            No scorer can guarantee 100% accuracy across every employer ATS. This gives a strong estimate based on parseability, keyword coverage, and resume quality signals.
          </div>
        </div>
      </div>

      <main style={{ maxWidth: 1120, margin: "0 auto", padding: "28px 24px 42px" }}>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(280px, 430px) minmax(0, 1fr)", gap: 18, alignItems: "start" }}>
          <section style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, overflow: "hidden" }}>
            <div style={{ padding: 18, borderBottom: "1px solid #e2e8f0" }}>
              <h2 style={{ margin: 0, fontSize: 15 }}>Resume Input</h2>
              <p style={{ margin: "5px 0 0", color: "#64748b", fontSize: 12 }}>Upload a text-based PDF or paste resume text.</p>
            </div>

            <div style={{ padding: 18 }}>
              <div
                onClick={() => fileInputRef.current?.click()}
                onDragOver={(event) => {
                  event.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={onDrop}
                role="button"
                tabIndex={0}
                style={{
                  border: `2px dashed ${dragging ? "#2563eb" : resumeFile ? "#16a34a" : "#cbd5e1"}`,
                  borderRadius: 8,
                  padding: "26px 18px",
                  textAlign: "center",
                  background: dragging ? "#eff6ff" : resumeFile ? "#f0fdf4" : "#f8fafc",
                  cursor: "pointer",
                }}
              >
                <input ref={fileInputRef} type="file" accept="application/pdf" onChange={(event) => readPdf(event.target.files?.[0])} style={{ display: "none" }} />
                <strong style={{ display: "block", fontSize: 14 }}>{resumeFile ? resumeFile.name : "Drop PDF here or click to browse"}</strong>
                <span style={{ display: "block", marginTop: 6, color: "#64748b", fontSize: 12 }}>
                  {loading ? `Extracting text ${progress}%` : resumeFile ? `${(resumeFile.size / 1024).toFixed(1)} KB loaded` : "PDF only, max 8 MB"}
                </span>
              </div>

              <label style={{ display: "block", marginTop: 16 }}>
                <span style={{ display: "flex", justifyContent: "space-between", gap: 12, color: "#334155", fontSize: 12, fontWeight: 700 }}>
                  <span>Extracted or Pasted Resume Text</span>
                  <span>{textStats.words} words</span>
                </span>
                <textarea
                  value={resumeText}
                  onChange={(event) => {
                    setResumeText(event.target.value);
                    setResult(null);
                  }}
                  placeholder="Paste resume text here if PDF extraction is incomplete..."
                  style={{
                    width: "100%",
                    minHeight: 190,
                    marginTop: 8,
                    border: "1px solid #cbd5e1",
                    borderRadius: 8,
                    padding: 12,
                    resize: "vertical",
                    color: "#0f172a",
                    lineHeight: 1.5,
                    fontSize: 13,
                  }}
                />
              </label>

              <label style={{ display: "block", marginTop: 16 }}>
                <span style={{ display: "flex", justifyContent: "space-between", gap: 12, color: "#334155", fontSize: 12, fontWeight: 700 }}>
                  <span>Target Job Description</span>
                  <span>{textStats.hasJob ? "Targeted scoring" : "General scoring"}</span>
                </span>
                <textarea
                  value={jobDesc}
                  onChange={(event) => {
                    setJobDesc(event.target.value);
                    setResult(null);
                  }}
                  placeholder="Paste the job description for accurate keyword matching..."
                  style={{
                    width: "100%",
                    minHeight: 150,
                    marginTop: 8,
                    border: "1px solid #cbd5e1",
                    borderRadius: 8,
                    padding: 12,
                    resize: "vertical",
                    color: "#0f172a",
                    lineHeight: 1.5,
                    fontSize: 13,
                  }}
                />
              </label>

              {error && (
                <div style={{ marginTop: 14, padding: "10px 12px", border: "1px solid #fecaca", background: "#fef2f2", color: "#991b1b", borderRadius: 8, fontSize: 13 }}>
                  {error}
                </div>
              )}

              <div style={{ display: "flex", gap: 10, marginTop: 16 }}>
                <button
                  type="button"
                  onClick={analyze}
                  disabled={loading || textStats.words < 80}
                  style={{
                    flex: 1,
                    border: 0,
                    borderRadius: 8,
                    background: loading || textStats.words < 80 ? "#cbd5e1" : "#2563eb",
                    color: "#fff",
                    padding: "12px 16px",
                    fontWeight: 800,
                    cursor: loading || textStats.words < 80 ? "not-allowed" : "pointer",
                  }}
                >
                  Score Resume
                </button>
                <button type="button" onClick={reset} style={{ border: "1px solid #cbd5e1", borderRadius: 8, background: "#fff", color: "#334155", padding: "12px 16px", fontWeight: 800, cursor: "pointer" }}>
                  Reset
                </button>
              </div>
            </div>
          </section>

          <section>
            {!result ? (
              <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, padding: 24, minHeight: 360 }}>
                <h2 style={{ margin: 0, fontSize: 18 }}>Ready To Score</h2>
                <p style={{ margin: "8px 0 18px", color: "#64748b", lineHeight: 1.6, fontSize: 14 }}>
                  Add a resume and, ideally, the job description. The result will show a weighted score, missing keywords, parsing blockers, and the fastest fixes.
                </p>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 10 }}>
                  {CATEGORIES.map((category) => (
                    <div key={category.key} style={{ border: "1px solid #e2e8f0", borderRadius: 8, padding: 14, background: "#f8fafc" }}>
                      <strong style={{ display: "block", fontSize: 13 }}>{category.label}</strong>
                      <span style={{ display: "block", marginTop: 6, color: "#64748b", fontSize: 12 }}>Weight {category.weight}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div style={{ display: "grid", gap: 14 }}>
                <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, padding: 22, display: "flex", gap: 22, alignItems: "center", flexWrap: "wrap" }}>
                  <ScoreRing score={result.overall} />
                  <div style={{ flex: 1, minWidth: 240 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                      <h2 style={{ margin: 0, fontSize: 23 }}>{result.overall >= 75 ? "Likely ATS Friendly" : result.overall >= 60 ? "Needs Targeting" : "High Rejection Risk"}</h2>
                      <span style={{ color: verdictColor[result.verdict], background: `${verdictColor[result.verdict]}18`, borderRadius: 6, padding: "4px 10px", fontWeight: 800, fontSize: 12 }}>
                        {result.verdict}
                      </span>
                    </div>
                    <p style={{ margin: "10px 0 0", color: "#475569", lineHeight: 1.6, fontSize: 14 }}>{result.summary}</p>
                    <p style={{ margin: "10px 0 0", color: "#64748b", fontSize: 12 }}>
                      Confidence: {result.confidence} | Resume text: {result.word_count} words
                    </p>
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 10 }}>
                  {CATEGORIES.map((category) => (
                    <div key={category.key} style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, padding: 14 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 12, marginBottom: 10 }}>
                        <strong style={{ fontSize: 13 }}>{category.label}</strong>
                        <span style={{ color: "#64748b", fontSize: 12 }}>{category.weight}</span>
                      </div>
                      <MiniBar score={result[category.key]} />
                    </div>
                  ))}
                </div>

                {result.ats_blockers.length > 0 && (
                  <div style={{ background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 8, padding: 16 }}>
                    <h3 style={{ margin: "0 0 10px", color: "#991b1b", fontSize: 14 }}>ATS Blockers</h3>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                      {result.ats_blockers.map((blocker) => (
                        <span key={blocker} style={{ background: "#fee2e2", color: "#991b1b", borderRadius: 6, padding: "5px 9px", fontSize: 12, fontWeight: 700 }}>
                          {blocker}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 10 }}>
                  <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, padding: 16 }}>
                    <h3 style={{ margin: "0 0 12px", fontSize: 14 }}>What Works</h3>
                    {result.strengths.map((item) => (
                      <p key={item} style={{ margin: "0 0 8px", color: "#475569", fontSize: 13, lineHeight: 1.5 }}>
                        - {item}
                      </p>
                    ))}
                  </div>

                  <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, padding: 16 }}>
                    <h3 style={{ margin: "0 0 12px", fontSize: 14 }}>Quick Wins</h3>
                    {result.quick_wins.map((item) => (
                      <p key={item} style={{ margin: "0 0 8px", color: "#475569", fontSize: 13, lineHeight: 1.5 }}>
                        - {item}
                      </p>
                    ))}
                  </div>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 10 }}>
                  <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, padding: 16 }}>
                    <h3 style={{ margin: "0 0 12px", fontSize: 14 }}>Missing Keywords</h3>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
                      {result.missing_keywords.length ? (
                        result.missing_keywords.map((keyword) => (
                          <span key={keyword} style={{ border: "1px solid #bfdbfe", background: "#eff6ff", color: "#1d4ed8", borderRadius: 6, padding: "5px 9px", fontSize: 12, fontWeight: 700 }}>
                            {keyword}
                          </span>
                        ))
                      ) : (
                        <span style={{ color: "#64748b", fontSize: 13 }}>No major keyword gaps found.</span>
                      )}
                    </div>
                  </div>

                  <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, padding: 16 }}>
                    <h3 style={{ margin: "0 0 12px", fontSize: 14 }}>Matched Keywords</h3>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
                      {result.matched_keywords.length ? (
                        result.matched_keywords.map((keyword) => (
                          <span key={keyword} style={{ border: "1px solid #bbf7d0", background: "#f0fdf4", color: "#166534", borderRadius: 6, padding: "5px 9px", fontSize: 12, fontWeight: 700 }}>
                            {keyword}
                          </span>
                        ))
                      ) : (
                        <span style={{ color: "#64748b", fontSize: 13 }}>No strong keyword matches detected.</span>
                      )}
                    </div>
                  </div>
                </div>

                <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 8, overflow: "hidden" }}>
                  <div style={{ padding: "14px 16px", borderBottom: "1px solid #e2e8f0" }}>
                    <h3 style={{ margin: 0, fontSize: 14 }}>Detailed Issues</h3>
                  </div>
                  {result.critical_issues.map((issue, index) => (
                    <div key={`${issue.issue}-${index}`} style={{ display: "flex", gap: 12, alignItems: "flex-start", padding: "14px 16px", borderBottom: index < result.critical_issues.length - 1 ? "1px solid #e2e8f0" : 0 }}>
                      <Badge type={issue.severity} />
                      <div>
                        <strong style={{ display: "block", fontSize: 13 }}>{issue.issue}</strong>
                        <p style={{ margin: "4px 0 0", color: "#64748b", fontSize: 12, lineHeight: 1.5 }}>Fix: {issue.fix}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>
        </div>
      </main>

      <style>{`
        @media (max-width: 860px) {
          main > div {
            grid-template-columns: 1fr !important;
          }
        }
        textarea:focus {
          outline: 2px solid #bfdbfe;
          border-color: #2563eb !important;
        }
        button:focus-visible, [role="button"]:focus-visible {
          outline: 3px solid #bfdbfe;
          outline-offset: 2px;
        }
      `}</style>
    </div>
  );
}
