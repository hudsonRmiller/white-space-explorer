import { NextRequest, NextResponse } from "next/server";
import { GoogleGenerativeAI } from "@google/generative-ai";
import {
  searchOpenAlex,
  reconstructAbstract,
  safeParseJSON,
} from "@/lib/literature";

export const runtime = "nodejs";
export const maxDuration = 60;

const GOOGLE_API_KEY = process.env.GOOGLE_API_KEY;

const PROPOSAL_PROMPT = `You are a senior researcher drafting a focused, publishable research proposal. Given a hypothesis (with rationale and methodology sketch) and a small set of relevant papers, draft a complete, realistic proposal.

Be specific. Avoid academic boilerplate. Where you reference papers, use their bracket number ([1], [2], ...). Target journals should be real, plausible venues for the field of the hypothesis. Anticipated results should be concrete enough that a reader can imagine the figures.

Return ONLY valid JSON. No markdown fences. Schema:
{
  "title": string,
  "abstract": string,
  "background": string,
  "research_questions": [string, ...],
  "methodology": string,
  "anticipated_results": string,
  "key_papers_to_engage": [
    { "title": string, "why": string }
  ],
  "target_journals": [
    { "name": string, "fit_rationale": string }
  ],
  "risks_and_alternatives": string
}`;

export async function POST(request: NextRequest) {
  try {
    const { field, hypothesis } = await request.json();

    if (!hypothesis || typeof hypothesis !== "object" || !hypothesis.title) {
      return NextResponse.json(
        { error: "Missing hypothesis object with at least a title." },
        { status: 400 }
      );
    }
    if (!GOOGLE_API_KEY) {
      return NextResponse.json(
        { error: "GOOGLE_API_KEY not configured." },
        { status: 500 }
      );
    }

    // Refine the literature search to the specific hypothesis, not the
    // whole field — we want papers most relevant to this proposal.
    const refinedQuery = `${field || ""} ${hypothesis.title}`.trim();
    const oa = await searchOpenAlex(refinedQuery, 10).catch(() => []);

    const litText = oa
      .slice(0, 8)
      .map((w, i) => {
        const abs = reconstructAbstract(w.abstract_inverted_index).slice(
          0,
          400
        );
        return `[${i + 1}] ${w.title} (${w.publication_year}, ${w.cited_by_count} citations)\n    ${abs}`;
      })
      .join("\n\n");

    const genAI = new GoogleGenerativeAI(GOOGLE_API_KEY);
    const model = genAI.getGenerativeModel({
      model: "gemini-2.5-flash",
      systemInstruction: PROPOSAL_PROMPT,
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.5,
      },
    });

    const prompt = `Field: ${field || "(unspecified)"}

Hypothesis to develop:
- Title: ${hypothesis.title}
- Tag: ${hypothesis.tag || "(unspecified)"}
- Statement: ${hypothesis.statement || ""}
- Rationale: ${hypothesis.rationale || ""}
- Methodology sketch: ${hypothesis.methodology || ""}

Relevant literature for grounding:

${litText || "(no additional literature retrieved — work from the hypothesis itself)"}

Draft the full proposal as JSON.`;

    const result = await model.generateContent(prompt);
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

    return NextResponse.json(parsed);
  } catch (err: any) {
    console.error("[/api/proposal]", err);
    return NextResponse.json(
      { error: err.message || "Server error" },
      { status: 500 }
    );
  }
}
