"use client";

import { useEffect, useState } from "react";

type Tag =
  | "methodological"
  | "theoretical"
  | "empirical"
  | "interdisciplinary";

interface Hypothesis {
  title: string;
  tag: Tag;
  statement: string;
  rationale: string;
  methodology: string;
  novelty: number;
  feasibility: number;
}

interface Source {
  ref: string;
  type: "openalex" | "arxiv";
  title: string;
  year: number | null;
  citations?: number;
  doi?: string | null;
  url: string;
}

interface ExploreResponse {
  field: string;
  landscape: {
    paradigms: string[];
    recent_shifts: string[];
    active_debates: string[];
  };
  hypotheses: Hypothesis[];
  sources: Source[];
}

interface KeyPaper {
  title: string;
  why: string;
}

interface TargetJournal {
  name: string;
  fit_rationale: string;
}

interface Proposal {
  title: string;
  abstract: string;
  background: string;
  research_questions: string[];
  methodology: string;
  anticipated_results: string;
  key_papers_to_engage: KeyPaper[];
  target_journals: TargetJournal[];
  risks_and_alternatives: string;
}

const LOADING_STAGES = [
  "Querying OpenAlex…",
  "Pulling arXiv preprints…",
  "Mapping the field…",
  "Surfacing white spaces…",
];

export default function Page() {
  const [field, setField] = useState("");
  const [loading, setLoading] = useState(false);
  const [stageIdx, setStageIdx] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [data, setData] = useState<ExploreResponse | null>(null);

  // proposals are loaded per-hypothesis by index
  const [proposals, setProposals] = useState<Record<number, Proposal>>({});
  const [proposalLoading, setProposalLoading] = useState<Record<number, boolean>>(
    {}
  );
  const [proposalError, setProposalError] = useState<Record<number, string>>(
    {}
  );

  // cycle the loading stage label
  useEffect(() => {
    if (!loading) return;
    setStageIdx(0);
    const id = setInterval(
      () => setStageIdx((i) => (i + 1) % LOADING_STAGES.length),
      1800
    );
    return () => clearInterval(id);
  }, [loading]);

  async function explore(e: React.FormEvent) {
    e.preventDefault();
    if (!field.trim()) return;
    setLoading(true);
    setError(null);
    setData(null);
    setProposals({});
    setProposalError({});
    try {
      const res = await fetch("/api/explore", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ field }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      setData(json);
    } catch (err: any) {
      setError(err.message || "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  async function develop(idx: number, hyp: Hypothesis) {
    if (proposals[idx]) {
      // toggle off
      setProposals((p) => {
        const next = { ...p };
        delete next[idx];
        return next;
      });
      return;
    }
    setProposalLoading((p) => ({ ...p, [idx]: true }));
    setProposalError((p) => {
      const n = { ...p };
      delete n[idx];
      return n;
    });
    try {
      const res = await fetch("/api/proposal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ field: data?.field, hypothesis: hyp }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || `HTTP ${res.status}`);
      setProposals((p) => ({ ...p, [idx]: json }));
    } catch (err: any) {
      setProposalError((p) => ({
        ...p,
        [idx]: err.message || "Failed to draft proposal",
      }));
    } finally {
      setProposalLoading((p) => ({ ...p, [idx]: false }));
    }
  }

  return (
    <main className="shell">
      <header className="header">
        <h1 className="title">
          White Space <span className="title-accent">Explorer</span>
        </h1>
        <p className="subtitle">
          Map a field's intellectual landscape and surface concrete unexplored
          gaps as publishable hypotheses. Grounded in real 2021–2026 literature
          from OpenAlex and arXiv.
        </p>

        <ol className="how-it-works">
          <li>
            <span className="how-step-num">1</span>
            <span>
              <strong>Enter a research field</strong> — as specific or broad as
              you like. For interdisciplinary results, enter two fields seperated by commas. A 		      named subfield works best:{" "}
              <em>
                &ldquo;attention mechanisms in protein structure
                prediction&rdquo;
              </em>{" "}
              rather than just <em>&ldquo;AI&rdquo;</em>.
            </span>
          </li>
          <li>
            <span className="how-step-num">2</span>
            <span>
              <strong>Review the landscape.</strong> The tool pulls
              2021–2026 papers from OpenAlex and arXiv, then maps dominant
              paradigms, recent shifts, and active debates in your field.
            </span>
          </li>
          <li>
            <span className="how-step-num">3</span>
            <span>
              <strong>Explore the hypotheses.</strong> Four concrete,
              publishable white-space gaps are surfaced — each
              scored for novelty and feasibility. Click{" "}
              <em>Develop into a full proposal</em> on any hypothesis to
              generate a draft research proposal with background, methodology,
              target journals, and risks.
            </span>
          </li>
        </ol>

        <form className="search" onSubmit={explore}>
          <input
            type="text"
            className="search-input"
            placeholder="e.g. africana womanism, culinary studies"
            value={field}
            onChange={(e) => setField(e.target.value)}
            disabled={loading}
            autoFocus
          />
          <button
            type="submit"
            className="btn"
            disabled={loading || !field.trim()}
          >
            {loading ? "Exploring…" : "Explore"}
          </button>
        </form>
      </header>

      {loading && (
        <div className="loading">
          <span className="spinner" />
          <span className="loading-stage">{LOADING_STAGES[stageIdx]}</span>
        </div>
      )}

      {error && <div className="error">{error}</div>}

      {data && (
        <>
          <section className="section">
            <div className="section-label">Intellectual Landscape</div>
            <div className="landscape-grid">
              <LandscapeCard
                title="Dominant Paradigms"
                items={data.landscape.paradigms}
              />
              <LandscapeCard
                title="Recent Shifts"
                items={data.landscape.recent_shifts}
              />
              <LandscapeCard
                title="Active Debates"
                items={data.landscape.active_debates}
              />
            </div>
          </section>

          <section className="section">
            <div className="section-label">White-Space Hypotheses</div>
            <div className="hypotheses">
              {data.hypotheses.map((h, i) => (
                <article key={i} className="hyp">
                  <div className="hyp-head">
                    <div className="hyp-title-block">
                      <span className={`hyp-tag ${h.tag}`}>{h.tag}</span>
                      <h3 className="hyp-title">{h.title}</h3>
                    </div>
                    <div className="hyp-scores">
                      <Score label="Novelty" value={h.novelty} />
                      <Score label="Feasibility" value={h.feasibility} />
                    </div>
                  </div>

                  <p className="hyp-statement">{h.statement}</p>

                  <div className="hyp-section">
                    <div className="hyp-section-label">Rationale</div>
                    <div className="hyp-section-body">{h.rationale}</div>
                  </div>

                  <div className="hyp-section">
                    <div className="hyp-section-label">Methodology Sketch</div>
                    <div className="hyp-section-body">{h.methodology}</div>
                  </div>

                  <div className="hyp-actions">
                    <button
                      className="btn-develop"
                      onClick={() => develop(i, h)}
                      disabled={proposalLoading[i]}
                    >
                      {proposalLoading[i]
                        ? "Drafting proposal…"
                        : proposals[i]
                          ? "Hide proposal"
                          : "Develop into a full proposal ↗"}
                    </button>
                  </div>

                  {proposalError[i] && (
                    <div className="error" style={{ marginTop: 14 }}>
                      {proposalError[i]}
                    </div>
                  )}

                  {proposals[i] && (
                    <ProposalView proposal={proposals[i]} />
                  )}
                </article>
              ))}
            </div>
          </section>

          {data.sources && data.sources.length > 0 && (
            <section className="section">
              <div className="section-label">Sources</div>
              <div className="sources-list">
                {data.sources.map((s) => (
                  <div key={s.ref} className="source">
                    <span className="source-ref">[{s.ref}]</span>
                    <div className="source-title">
                      <a href={s.url} target="_blank" rel="noopener noreferrer">
                        {s.title}
                      </a>
                      <span className="source-meta">
                        {" "}
                        · {s.type === "arxiv" ? "arXiv" : "OpenAlex"}
                        {s.year ? ` · ${s.year}` : ""}
                        {typeof s.citations === "number"
                          ? ` · ${s.citations} citations`
                          : ""}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      )}

      <footer className="footer">
        Literature via OpenAlex &amp; arXiv. Reasoning by Gemini.
      </footer>
    </main>
  );
}

function LandscapeCard({ title, items }: { title: string; items: string[] }) {
  return (
    <div className="landscape-card">
      <div className="landscape-title">{title}</div>
      <ul className="landscape-list">
        {(items || []).map((it, i) => (
          <li key={i}>{it}</li>
        ))}
      </ul>
    </div>
  );
}

function Score({ label, value }: { label: string; value: number }) {
  return (
    <div className="score">
      <div className="score-label">{label}</div>
      <div className="score-value">
        {value}
        <span className="score-value-suffix">/10</span>
      </div>
    </div>
  );
}

function ProposalView({ proposal }: { proposal: Proposal }) {
  return (
    <div className="proposal">
      <div className="proposal-title">{proposal.title}</div>
      <div className="proposal-abstract">{proposal.abstract}</div>

      <Block label="Background" body={proposal.background} />

      {proposal.research_questions?.length > 0 && (
        <div className="proposal-block">
          <div className="proposal-block-label">Research Questions</div>
          <ul className="proposal-list">
            {proposal.research_questions.map((q, i) => (
              <li key={i}>{q}</li>
            ))}
          </ul>
        </div>
      )}

      <Block label="Methodology" body={proposal.methodology} />
      <Block label="Anticipated Results" body={proposal.anticipated_results} />

      {proposal.key_papers_to_engage?.length > 0 && (
        <div className="proposal-block">
          <div className="proposal-block-label">Key Papers to Engage</div>
          <ul className="proposal-list proposal-pair-list">
            {proposal.key_papers_to_engage.map((p, i) => (
              <li key={i}>
                <div className="pair-name">{p.title}</div>
                <div className="pair-why">{p.why}</div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {proposal.target_journals?.length > 0 && (
        <div className="proposal-block">
          <div className="proposal-block-label">Target Journals</div>
          <ul className="proposal-list proposal-pair-list">
            {proposal.target_journals.map((j, i) => (
              <li key={i}>
                <div className="pair-name">{j.name}</div>
                <div className="pair-why">{j.fit_rationale}</div>
              </li>
            ))}
          </ul>
        </div>
      )}

      <Block
        label="Risks and Alternatives"
        body={proposal.risks_and_alternatives}
      />
    </div>
  );
}

function Block({ label, body }: { label: string; body: string }) {
  if (!body) return null;
  return (
    <div className="proposal-block">
      <div className="proposal-block-label">{label}</div>
      <div className="proposal-block-body">{body}</div>
    </div>
  );
}
