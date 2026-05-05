/**
 * Shared helpers for academic literature search.
 * Used by both /api/explore and /api/proposal.
 */

const CONTACT_EMAIL = process.env.CONTACT_EMAIL || "researcher@example.com";
const OPENALEX_API_KEY = process.env.OPENALEX_API_KEY; // optional

export interface OpenAlexConcept {
  display_name: string;
  level: number;
  score: number;
}

export interface OpenAlexAuthorship {
  author: { display_name: string };
}

export interface OpenAlexWork {
  id: string;
  title: string;
  publication_year: number;
  cited_by_count: number;
  abstract_inverted_index?: Record<string, number[]>;
  authorships?: OpenAlexAuthorship[];
  concepts?: OpenAlexConcept[];
  primary_location?: { source?: { display_name?: string } };
  doi?: string;
}

export interface ArxivPaper {
  title: string;
  summary: string;
  authors: string[];
  published: string;
  link: string;
}

/**
 * OpenAlex returns abstracts as an inverted index (word -> [positions]).
 * Reconstruct the original abstract text.
 */
export function reconstructAbstract(idx?: Record<string, number[]>): string {
  if (!idx) return "";
  const positions: Array<[number, string]> = [];
  for (const [word, posList] of Object.entries(idx)) {
    for (const pos of posList) positions.push([pos, word]);
  }
  positions.sort((a, b) => a[0] - b[0]);
  return positions.map((p) => p[1]).join(" ");
}

/**
 * Search OpenAlex for recent (2021-2026) high-impact works on a topic.
 * No API key required for the polite pool — just include a contact email.
 * If you set OPENALEX_API_KEY, you get $1/day of premium credits (free signup).
 */
export async function searchOpenAlex(
  query: string,
  perPage = 15
): Promise<OpenAlexWork[]> {
  const params = new URLSearchParams({
    search: query,
    filter: "publication_year:2021-2026",
    sort: "relevance_score:desc",
    per_page: String(perPage),
    mailto: CONTACT_EMAIL,
  });
  if (OPENALEX_API_KEY) params.set("api_key", OPENALEX_API_KEY);

  const url = `https://api.openalex.org/works?${params.toString()}`;
  const res = await fetch(url, {
    headers: {
      "User-Agent": `WhiteSpaceExplorer/1.0 (mailto:${CONTACT_EMAIL})`,
    },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`OpenAlex ${res.status}: ${body.slice(0, 200)}`);
  }
  const data = await res.json();
  return data.results || [];
}

/**
 * Search arXiv for recent preprints. Atom feed parsed via regex
 * (the structure is stable enough that a real XML parser is overkill).
 */
export async function searchArxiv(
  query: string,
  maxResults = 10
): Promise<ArxivPaper[]> {
  const params = new URLSearchParams({
    search_query: `ti:"${query}" OR abs:"${query}"`,
    sortBy: "relevance",
    sortOrder: "descending",
    max_results: String(maxResults),
  });
  const url = `https://export.arxiv.org/api/query?${params.toString()}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`arXiv ${res.status}`);
  let xml = await res.text();

  // If the precise title/abstract phrase search returns nothing, fall back to
  // a broader unquoted all: search so we always return something.
  if (!xml.includes("<entry>")) {
    const fallback = new URLSearchParams({
      search_query: `all:${query}`,
      sortBy: "relevance",
      sortOrder: "descending",
      max_results: String(maxResults),
    });
    const fallbackRes = await fetch(
      `https://export.arxiv.org/api/query?${fallback.toString()}`
    );
    if (fallbackRes.ok) xml = await fallbackRes.text();
  }

  const entries: ArxivPaper[] = [];
  const entryRe = /<entry>([\s\S]*?)<\/entry>/g;
  let m: RegExpExecArray | null;
  while ((m = entryRe.exec(xml)) !== null) {
    const e = m[1];
    const title = (e.match(/<title>([\s\S]*?)<\/title>/)?.[1] || "")
      .replace(/\s+/g, " ")
      .trim();
    const summary = (e.match(/<summary>([\s\S]*?)<\/summary>/)?.[1] || "")
      .replace(/\s+/g, " ")
      .trim();
    const published = e.match(/<published>([\s\S]*?)<\/published>/)?.[1] || "";
    const link = e.match(/<id>([\s\S]*?)<\/id>/)?.[1] || "";
    const authors: string[] = [];
    const aRe = /<author>\s*<name>([\s\S]*?)<\/name>/g;
    let am: RegExpExecArray | null;
    while ((am = aRe.exec(e)) !== null) authors.push(am[1].trim());
    entries.push({ title, summary, authors, published, link });
  }
  return entries;
}

/**
 * Format pulled literature into a clean text block to feed the LLM.
 * Bracket numbers ([1], [A1]) let the model cite specific papers by reference.
 */
export function formatLiterature(
  oa: OpenAlexWork[],
  ax: ArxivPaper[],
  maxOA = 12,
  maxAX = 8
): string {
  const lines: string[] = [];

  if (oa.length) {
    lines.push(
      "=== Recent High-Impact Literature (OpenAlex, 2021-2026, ranked by citations) ===\n"
    );
    oa.slice(0, maxOA).forEach((w, i) => {
      const abs = reconstructAbstract(w.abstract_inverted_index).slice(0, 600);
      const authors = (w.authorships || [])
        .slice(0, 3)
        .map((a) => a.author?.display_name)
        .filter(Boolean)
        .join(", ");
      const concepts = (w.concepts || [])
        .filter((c) => c.level <= 2)
        .slice(0, 5)
        .map((c) => c.display_name)
        .join(", ");
      const venue = w.primary_location?.source?.display_name || "";
      lines.push(
        `[${i + 1}] ${w.title} (${w.publication_year}, ${w.cited_by_count} citations)`
      );
      if (authors) lines.push(`    Authors: ${authors}`);
      if (venue) lines.push(`    Venue: ${venue}`);
      if (concepts) lines.push(`    Concepts: ${concepts}`);
      if (abs) lines.push(`    Abstract: ${abs}`);
      lines.push("");
    });
  }

  if (ax.length) {
    lines.push("=== Recent arXiv Preprints (most recent first) ===\n");
    ax.slice(0, maxAX).forEach((p, i) => {
      const year = p.published.slice(0, 4);
      lines.push(`[A${i + 1}] ${p.title} (${year})`);
      if (p.authors.length)
        lines.push(`    Authors: ${p.authors.slice(0, 3).join(", ")}`);
      lines.push(`    Abstract: ${p.summary.slice(0, 500)}`);
      lines.push("");
    });
  }

  return lines.join("\n");
}

/**
 * Tolerant JSON parser for LLM output. Handles raw JSON, fenced JSON,
 * and JSON embedded in surrounding prose.
 */
export function safeParseJSON(text: string): any {
  try {
    return JSON.parse(text);
  } catch {}
  const cleaned = text
    .replace(/```(?:json)?\s*/g, "")
    .replace(/```\s*$/g, "")
    .trim();
  try {
    return JSON.parse(cleaned);
  } catch {}
  const match = cleaned.match(/\{[\s\S]*\}/);
  if (match) return JSON.parse(match[0]);
  throw new Error("Could not parse model output as JSON");
}
