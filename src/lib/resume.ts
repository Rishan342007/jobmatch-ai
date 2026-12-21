/** Browser port of jobmatch/resume_parser.py. Takes extracted PDF text, returns a profile. */
import ALIASES from "../data/skill_aliases.json";
import RULES from "../data/resume_rules.json";

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/;
const LINKEDIN_RE = /(?:https?:\/\/)?(?:www\.)?linkedin\.com\/[A-Za-z0-9\-_/%.]+/i;
const GITHUB_RE = /(?:https?:\/\/)?(?:www\.)?github\.com\/[A-Za-z0-9\-_/%.]+/i;
const CGPA_RE = /(?:cgpa|gpa|percentage|marks?)\s*[:\-–]?\s*([0-9]{1,2}(?:\.[0-9]{1,2})?)\s*(?:\/\s*10)?/i;

const SECTION_ALIASES: Record<string, string[]> = {
  summary: ["summary", "objective", "profile", "about me", "career objective"],
  education: ["education", "academic", "academics", "qualification", "educational qualification"],
  skills: ["skills", "technical skills", "key skills", "core competencies", "technologies", "tools and technologies", "skill set"],
  projects: ["projects", "academic projects", "personal projects", "major projects"],
  experience: ["experience", "work experience", "internship", "internships", "employment", "industrial training", "training", "work history"],
  achievements: ["achievements", "awards", "honors", "honours", "accomplishments", "extra curricular", "extracurricular", "activities", "certifications", "certification", "certificates"],
  languages: ["languages", "languages known"],
  personal: ["personal details", "declaration", "references"],
};

const LEVEL_RANK: Record<string, number> = { "10th": 1, "12th": 2, Diploma: 3, UG: 4, PG: 5, PhD: 6 };
const CONTINUATION = ["through", "and", "of", "to", "with", "for", "in", "the", "a", "on", "by", "at", "from", "or"];

export function findPhone(text: string): string {
  const patterns = [/(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}/g, /\(?0?\d{2,5}\)?[\s-]\d{3,4}[\s-]?\d{4}/g];
  for (const re of patterns) {
    for (const m of text.matchAll(re)) {
      const raw = (m[0] || "").replace(/^[\s.\-()]+|[\s.\-()]+$/g, "");
      const digits = raw.replace(/\D/g, "");
      if (digits.length >= 10 && digits.length <= 13) return raw;
    }
  }
  return "";
}

const cleanLines = (text: string): string[] => {
  const fixed = text.replace(/\(cid:\d+\)/g, "•");
  return fixed.split(/\r?\n/)
    .map((l) => l.replace(/[\u2022\uf0b7\x7f]/g, "•").replace(/\t/g, " ").replace(/ {2,}/g, "  ").trim())
    .filter(Boolean);
};

const matchHeading = (line: string): string | null => {
  const probe = line.toLowerCase().replace(/[^a-z& ]/g, "").trim();
  if (!probe || probe.length > 40 || line.split(/\s+/).length > 5) return null;
  for (const [canon, aliases] of Object.entries(SECTION_ALIASES)) {
    for (const alias of aliases) {
      if (probe === alias || probe.startsWith(alias + " ") || probe.endsWith(" " + alias)) return canon;
    }
  }
  return null;
};

export function splitSections(lines: string[]): Record<string, string[]> {
  const out: Record<string, string[]> = { header: [] };
  let current = "header";
  for (const line of lines) {
    const head = matchHeading(line);
    if (head) { current = head; out[current] = out[current] || []; continue; }
    (out[current] = out[current] || []).push(line);
  }
  return out;
}

export function findSkills(text: string): string[] {
  const low = text.toLowerCase();
  const found: Array<[number, string]> = [];
  for (const [alias, canon] of Object.entries(ALIASES as Record<string, string>)) {
    const esc = alias.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const m = low.match(new RegExp("(?<![a-z0-9+#.])" + esc + "(?![a-z0-9+#])"));
    if (m && m.index != null) found.push([m.index, canon]);
  }
  found.sort((a, b) => a[0] - b[0]);
  const seen = new Set<string>(); const ordered: string[] = [];
  for (const [, canon] of found) if (!seen.has(canon)) { seen.add(canon); ordered.push(canon); }
  return ordered;
}

const guessName = (lines: string[]): string => {
  for (const line of lines.slice(0, 6)) {
    let probe = line.trim();
    if (!probe) continue;
    probe = probe.replace(new RegExp(EMAIL_RE.source, "g"), "").replace(/(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}/g, "");
    probe = probe.replace(new RegExp(LINKEDIN_RE.source, "gi"), "");
    probe = probe.split(/[|•·]/)[0].split(",")[0].replace(/\s{2,}/g, " ").replace(/^[\s-]+|[\s-]+$/g, "");
    if (!probe || /\d/.test(probe)) continue;
    const words = probe.split(/\s+/);
    if (words.length > 1 && words.length <= 4 && probe.length <= 40) {
      if (probe === probe.toUpperCase()) return probe.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
      if (words.every((w) => /^[A-Z]/.test(w))) return probe;
    }
  }
  return "";
};

const guessBranch = (text: string): string | null => {
  const low = text.toLowerCase();
  for (const [branch, keys] of Object.entries((RULES as any).branches as Record<string, string[]>)) {
    if (keys.some((k) => low.includes(k))) return branch;
  }
  return null;
};

const guessLevel = (text: string): string | null => {
  const low = text.toLowerCase();
  let best: string | null = null;
  for (const [pattern, level] of (RULES as any).degrees as Array<[string, string]>) {
    if (new RegExp(pattern, "i").test(low)) {
      if (!best || (LEVEL_RANK[level] ?? 0) > (LEVEL_RANK[best] ?? 0)) best = level;
    }
  }
  return best;
};

const guessCollege = (lines: string[]): string => {
  for (const line of lines) {
    const low = line.toLowerCase();
    if (["college", "institute", "university", "polytechnic"].some((k) => low.includes(k))) {
      for (const chunk of line.split(/\s[-–|]\s|,/)) {
        if (["college", "institute", "university", "polytechnic"].some((k) => chunk.toLowerCase().includes(k)))
          return chunk.replace(/^[\s,|-]+|[\s,|.-]+$/g, "").trim();
      }
    }
  }
  return "";
};

const bullets = (lines: string[], limit = 8): string[] => {
  const out: string[] = [];
  for (const line of lines) {
    const probe = line.replace(/^[•\-*·–\s\x7f\uf0b7]+/, "").trim();
    if (probe.length <= 3) continue;
    if (out.length) {
      const prev = out[out.length - 1];
      const wrapped = !/[.!?]$/.test(prev) &&
        (/^[a-z0-9]/.test(probe) || CONTINUATION.some((c) => prev.trimEnd().endsWith(c)));
      if (wrapped) { out[out.length - 1] = prev.trimEnd() + " " + probe; continue; }
    }
    out.push(probe);
  }
  return out.slice(0, limit);
};

const guessYears = (text: string): number => {
  const m = text.match(/(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)\s+(?:of\s+)?experience/i);
  if (m) return parseFloat(m[1]);
  const months = [...text.matchAll(/(\d+)\s*(?:months?|month\b)/gi)].map((x) => parseInt(x[1], 10));
  if (months.length) return Math.round((months.reduce((a, b) => a + b, 0) / 12) * 10) / 10;
  if (/intern/i.test(text)) return 0.3;
  return 0;
};

export interface ParsedProfile extends Record<string, any> {}

export function parseResumeText(text: string, filename = "resume.pdf"): ParsedProfile {
  const warnings: string[] = [];
  if (text.trim().length < 80) {
    warnings.push("No readable text layer found - this PDF looks like a scan. Upload a text-based PDF or fill the fields by hand.");
    return { name: "", email: "", phone: "", links: {}, summary: "", education: [], skills: [],
      projects: [], achievements: [], experience: [], level: null, branch: null, cgpa: null,
      college: "", years_experience: 0, raw_text: "", engine: "pdf.js", filename, warnings };
  }
  const lines = cleanLines(text);
  const sections = splitSections(lines);
  const headerText = (sections.header || []).slice(0, 12).join("\n");
  const emailMatch = text.match(EMAIL_RE);
  const email = emailMatch ? emailMatch[0] : "";
  const phone = findPhone(headerText + "\n" + text);
  const links: Record<string, string> = {};
  const li = text.match(LINKEDIN_RE); const gh = text.match(GITHUB_RE);
  if (li) links.linkedin = li[0].startsWith("http") ? li[0] : "https://" + li[0];
  if (gh) links.github = gh[0].startsWith("http") ? gh[0] : "https://" + gh[0];
  const cg = text.match(CGPA_RE);
  let cgpa: number | null = null;
  if (cg) { const v = parseFloat(cg[1]); cgpa = v <= 10 ? v : Math.round((v / 10) * 100) / 100; }
  let eduLines = sections.education || [];
  if (!eduLines.length) eduLines = lines.filter((l) => /b\.?tech|b\.?e\.|cgpa|college|12th|10th/i.test(l)).slice(0, 6);
  const profile: ParsedProfile = {
    name: guessName(lines), email, phone, links,
    summary: (sections.summary || []).join(" ").slice(0, 600),
    education: bullets(eduLines, 6),
    skills: findSkills(text),
    projects: bullets(sections.projects || [], 10),
    achievements: bullets(sections.achievements || [], 10),
    experience: bullets(sections.experience || [], 8),
    level: guessLevel(text), branch: guessBranch(text), cgpa,
    college: guessCollege(eduLines.length ? eduLines : lines),
    years_experience: guessYears(text), raw_text: text, engine: "pdf.js", filename, warnings,
  };
  if (!profile.skills.length) warnings.push("No known skills matched - add skills to the resume or edit them by hand.");
  if (!profile.name) warnings.push("Name not detected - set it in the profile form.");
  if (!profile.level) warnings.push("Education level not detected - set it in the profile form.");
  return profile;
}

export function completeness(p: ParsedProfile): number {
  const checks = [p.name, p.email, p.phone, p.skills?.length >= 5, p.education?.length,
    p.projects?.length, p.college, p.level, p.branch, p.cgpa != null];
  return Math.round((checks.filter(Boolean).length / checks.length) * 100);
}
