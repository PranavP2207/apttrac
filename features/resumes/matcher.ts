export const MATCH_ALGORITHM_VERSION = "1.0";

export type MatchDetails = {
  algorithmVersion: string;
  requiredKeywords: string[];
  matchedKeywords: string[];
  missingKeywords: string[];
  reason?: "NO_KEYWORDS" | "NO_RESUME_TEXT";
};

export type MatchResult = {
  matchScore: number | null;
  matchDetails: MatchDetails;
};

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function collapseWhitespace(value: string): string {
  return value.replace(/\s+/g, " ").trim();
}

export function normalizeKeywords(keywords: string[]): string[] {
  const seen = new Map<string, string>();
  for (const raw of keywords) {
    const cleaned = collapseWhitespace(raw);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (!seen.has(key)) seen.set(key, cleaned);
  }
  return [...seen.values()];
}

function keywordPattern(keyword: string): RegExp {
  const parts = keyword.split(/\s+/).map(escapeRegex).join("\\s+");
  return new RegExp(`(?<![a-z0-9])${parts}(?![a-z0-9])`, "i");
}

export function calculateKeywordMatch(
  extractedText: string | null,
  requiredKeywords: string[],
): MatchResult {
  const uniqueRequired = normalizeKeywords(requiredKeywords);

  if (uniqueRequired.length === 0) {
    return {
      matchScore: null,
      matchDetails: {
        algorithmVersion: MATCH_ALGORITHM_VERSION,
        requiredKeywords: [],
        matchedKeywords: [],
        missingKeywords: [],
        reason: "NO_KEYWORDS",
      },
    };
  }

  const normalizedText = extractedText ? collapseWhitespace(extractedText) : "";
  if (!normalizedText) {
    return {
      matchScore: null,
      matchDetails: {
        algorithmVersion: MATCH_ALGORITHM_VERSION,
        requiredKeywords: uniqueRequired,
        matchedKeywords: [],
        missingKeywords: uniqueRequired,
        reason: "NO_RESUME_TEXT",
      },
    };
  }

  const matchedKeywords: string[] = [];
  const missingKeywords: string[] = [];

  for (const keyword of uniqueRequired) {
    if (keywordPattern(keyword).test(normalizedText)) {
      matchedKeywords.push(keyword);
    } else {
      missingKeywords.push(keyword);
    }
  }

  return {
    matchScore: Math.round(
      (100 * matchedKeywords.length) / uniqueRequired.length,
    ),
    matchDetails: {
      algorithmVersion: MATCH_ALGORITHM_VERSION,
      requiredKeywords: uniqueRequired,
      matchedKeywords,
      missingKeywords,
    },
  };
}

export function isMatchStale(
  app: {
    matchCalculatedAt: Date | string | null;
    matchJobVersion: number | null;
    matchResumeId: string | null;
  },
  jobRequirementsVersion: number,
  effectiveResumeId: string | null,
): boolean {
  if (!app.matchCalculatedAt) {
    return Boolean(effectiveResumeId);
  }
  return (
    app.matchJobVersion !== jobRequirementsVersion ||
    app.matchResumeId !== effectiveResumeId
  );
}

const KNOWN_TERMS = [
  "TypeScript",
  "JavaScript",
  "React",
  "Next.js",
  "Node.js",
  "Vue",
  "Angular",
  "Svelte",
  "HTML",
  "CSS",
  "Tailwind CSS",
  "Python",
  "Java",
  "Go",
  "Rust",
  "Ruby",
  "PHP",
  "C++",
  "C#",
  ".NET",
  "SQL",
  "PostgreSQL",
  "MySQL",
  "SQLite",
  "MongoDB",
  "Redis",
  "Prisma",
  "GraphQL",
  "REST API",
  "REST",
  "gRPC",
  "Docker",
  "Kubernetes",
  "AWS",
  "Azure",
  "GCP",
  "Terraform",
  "Linux",
  "Git",
  "CI/CD",
  "GitHub Actions",
  "Kafka",
  "RabbitMQ",
  "Microservices",
  "Playwright",
  "Cypress",
  "Jest",
  "Vitest",
  "Testing",
  "Accessibility",
  "WCAG",
  "Figma",
  "Design Systems",
  "Prototyping",
  "User Research",
  "UI/UX",
  "Pandas",
  "NumPy",
  "Airflow",
  "dbt",
  "Spark",
  "Snowflake",
  "BigQuery",
  "ETL",
  "Power BI",
  "Tableau",
  "Excel",
  "Machine Learning",
  "Data Modeling",
  "Analytics",
  "Sourcing",
  "Recruiting",
  "ATS",
  "Onboarding",
  "HRIS",
  "Employer Branding",
  "Stakeholder Management",
  "Agile",
  "Scrum",
  "Security",
  "OAuth",
  "Performance",
];

export function suggestKeywordsFromRequirements(
  requirements: string,
): string[] {
  const normalized = collapseWhitespace(requirements);
  if (!normalized) return [];

  const found: string[] = [];
  const seen = new Set<string>();

  const add = (term: string) => {
    const cleaned = collapseWhitespace(term);
    if (!cleaned || cleaned.length > 80) return;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    found.push(cleaned);
  };

  for (const term of KNOWN_TERMS) {
    if (keywordPattern(term).test(normalized)) {
      add(term);
    }
  }

  // Also capture explicit tech tokens (e.g. "Next.js", "C++", "F#", "AWS", "RBAC")
  // that may not be in the curated list.
  const tokenRegex =
    /(?:^|[\s,;/()•-])(\.?[A-Za-z][A-Za-z0-9]*(?:[+#]+|\.[A-Za-z0-9]+|\/[A-Za-z0-9]+)*)(?=$|[\s,;/()•.!?-])/g;
  const acronymStopwords = new Set([
    "THE",
    "AND",
    "FOR",
    "WITH",
    "NOT",
    "YOU",
    "OUR",
    "ALL",
    "CAN",
    "HAS",
    "ARE",
    "BUT",
    "YES",
    "MIN",
    "MAX",
    "USD",
    "INR",
    "EUR",
    "GBP",
    "JOB",
    "REQ",
  ]);
  let match: RegExpExecArray | null;
  while ((match = tokenRegex.exec(normalized)) !== null) {
    const token = match[1];
    if (!token) continue;
    const isSpecialTech =
      /[+#.]/.test(token) && token.length >= 2 && token.length <= 24;
    const isAcronym =
      /^[A-Z]{2,6}$/.test(token) && !acronymStopwords.has(token);
    if (isSpecialTech || isAcronym) {
      add(token);
    }
    if (found.length >= 20) break;
  }

  return found.slice(0, 20);
}
