import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import {
  searchOpenAlex,
  searchArxiv,
  formatLiterature,
  safeParseJSON,
} from "@/lib/literature";

export const runtime = "nodejs";
export const maxDuration = 60;

const GOOGLE_API_KEY = process.env.GOOGLE_API_KEY;

const SYSTEM_PROMPT = `You are an expert research strategist who identifies genuine intellectual white spaces — concrete unexplored gaps that would produce publishable work. You will be given a research field and a curated 2021–2026 literature corpus on that field. Your job:

1. Map the field's intellectual landscape: dominant paradigms, recent shifts, active debates.
2. Surface EXACTLY 4 concrete, publishable hypotheses sitting in real white spaces.

Each hypothesis MUST:
- Reference specific papers by their bracket number (e.g. [3], [A2]) where relevant.
- Sit in a genuine unexplored gap, not a saturated topic.
- Include a concrete one-paragraph methodology sketch.
- Be tagged exactly one of: methodological, theoretical, empirical, interdisciplinary.
- Carry novelty (1–10) and feasibility (1–10) scores.

Aim for hypotheses that a working researcher would actually be excited to pursue: specific enough to be testable, novel enough to merit publication, grounded enough in the literature that the rationale is convincing.

Return ONLY valid JSON. No markdown fences. No commentary. Schema:
{
  "landscape": {
    "paradigms": [string, ...],
    "recent_shifts": [string, ...],
    "active_debates": [string, ...]
  },
  "hypotheses": [
    {
      "title": string,
      "tag": "methodological" | "theoretical" | "empirical" | "interdisciplinary",
      "statement": string,
      "rationale": string,
      "methodology": string,
      "novelty": number,
      "feasibility": number
    }
  ]
}`;

export async function POST(request: NextRequest) {
  try {
    const { field } = await request.json();

    if (!field || typeof field !== "string" || field.trim().length < 3) {
      return NextResponse.json(
        { error: "Provide a research field (at least 3 characters)." },
        { status: 400 }
      );
    }
    if (!GOOGLE_API_KEY) {
      return NextResponse.json(
        { error: "GOOGLE_API_KEY not configured. Add it to .env.local." },
        { status: 500 }
      );
    }

    // Pull literature in parallel — OpenAlex for citation-weighted high-impact
    // works, arXiv for bleeding-edge preprints.
    const [oa, ax] = await Promise.all([
      searchOpenAlex(field).catch((e) => {
        console.error("[OpenAlex]", e);
        return [];
      }),
      searchArxiv(field).catch((e) => {
        console.error("[arXiv]", e);
        return [];
      }),
    ]);

    if (oa.length === 0 && ax.length === 0) {
      return NextResponse.json(
        { error: "No literature found. Try a different or broader query." },
        { status: 404 }
      );
    }

    const literatureText = formatLiterature(oa, ax);

    const genAI = new GoogleGenerativeAI(GOOGLE_API_KEY);
    const model = genAI.getGenerativeModel({
      model: "gemini-2.5-flash",
      systemInstruction: SYSTEM_PROMPT,
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.7,
      },
    });

    const userMsg = `Research field: ${field.trim()}

Literature corpus:

${literatureText}

Produce the JSON now.`;

    const result = await model.generateContent(userMsg);
    const text = result.response.text();

    let parsed;
    try {
      parsed = safeParseJSON(text);
    } catch (e: any) {
      return NextResponse.json(
        { error: `Model returned malformed JSON: ${e.message}`, raw: text },
        { status: 502 }
      );
    }

    // Build a flat sources list the UI can render alongside hypotheses.
    const sources = [
      ...oa.slice(0, 12).map((w, i) => ({
        ref: String(i + 1),
        type: "openalex" as const,
        title: w.title,
        year: w.publication_year,
        citations: w.cited_by_count,
        doi: w.doi || null,
        url: w.doi
          ? w.doi.startsWith("http")
            ? w.doi
            : `https://doi.org/${w.doi}`
          : w.id,
      })),
      ...ax.slice(0, 8).map((p, i) => ({
        ref: `A${i + 1}`,
        type: "arxiv" as const,
        title: p.title,
        year: parseInt(p.published.slice(0, 4)) || null,
        url: p.link,
      })),
    ];

    return NextResponse.json({ ...parsed, sources, field: field.trim() });
  } catch (err: any) {
    console.error("[/api/explore]", err);
    return NextResponse.json(
      { error: err.message || "Server error" },
      { status: 500 }
    );
  }
}
