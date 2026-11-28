import { useEffect, useState } from "react";
import type { GetServerSideProps } from "next";
import localFont from "next/font/local";
import { localRequest } from "../../lib/personalFit.ts";
import styles from "./stylist-review.module.css";

const manrope = localFont({ src: "../../app/fonts/Manrope.ttf", variable: "--review-sans", display: "swap", weight: "200 800" });
const instrument = localFont({ src: "../../app/fonts/InstrumentSerif-Regular.ttf", variable: "--review-serif", display: "swap" });
type Rating = { scenario_id: string; attempt: number; rating: number; better_wording: string };
type Suggestion = { scenario_id: string; attempt: number; rating: number; rewrite: string; issue: string };
type Row = { scenario_id: string; attempt: number; language?: string; request: string; reason: string; choice_context?: unknown; warnings?: string[]; items?: { id: string; name: string; type: string; formality: number; colors: { name: string; hex?: string }[] }[] };
type Data = { run_id: string; model: string; prompt_version: string; rows: Row[]; ratings: Rating[]; drafts?: Suggestion[]; runs?: { id: string; has_drafts: boolean }[] };
type Draft = { rating: number; wording: string; modified: boolean; wordingTouched: boolean; status: "idle" | "saving" | "saved" | "error" };
type Language = "arz" | "en" | "all";
const keyFor = (row: Row) => `${row.scenario_id}--${row.attempt}`;
const isArabic = (row: Row) => row.language === "arz" || (!row.language && /[\u0600-\u06ff]/.test(row.reason));
const cardId = (key: string) => `review-${key}`;
export const getServerSideProps: GetServerSideProps = async ({ req }) => process.env.NODE_ENV === "development" && localRequest(req as Parameters<typeof localRequest>[0]) ? { props: {} } : { notFound: true };

export default function StylistReview() {
  const [data, setData] = useState<Data | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [error, setError] = useState("");
  const [language, setLanguage] = useState<Language>("arz");
  const [unratedOnly, setUnratedOnly] = useState(true);
  const [activeKey, setActiveKey] = useState("");
  const [lastSaved, setLastSaved] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const query = new URLSearchParams(window.location.search);
    const suffix = query.get("run") === "latest" ? "" : query.has("run") ? `?run_id=${encodeURIComponent(query.get("run")!)}` : "";
    fetch(`/api/stylist/review${suffix}`, { signal: controller.signal }).then(async response => {
      const value: Data & { error?: string } = await response.json();
      if (!response.ok) throw new Error(value.error || "Could not load the review.");
      const initial: Record<string, Draft> = {};
      for (const row of value.rows) {
        const saved = value.ratings.find(r => r.scenario_id === row.scenario_id && r.attempt === row.attempt);
        initial[keyFor(row)] = { rating: saved?.rating ?? 0, wording: saved?.better_wording ?? "", modified: !!saved, wordingTouched: !!saved, status: saved ? "saved" : "idle" };
      }
      setDrafts(initial); setData(value);
    }).catch(e => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Could not load the review."); });
    return () => controller.abort();
  }, []);
  const ratedKeys = new Set(data?.ratings.map(r => `${r.scenario_id}--${r.attempt}`) ?? []);
  const visible = (data?.rows ?? []).filter(row => (language === "all" || (language === "arz") === isArabic(row)) && (!unratedOnly || !ratedKeys.has(keyFor(row)) || keyFor(row) === lastSaved));
  const currentKey = visible.some(row => keyFor(row) === activeKey) ? activeKey : visible[0] ? keyFor(visible[0]) : "";
  const active = visible.find(row => keyFor(row) === currentKey);
  function updateDraft(key: string, changes: Partial<Draft>) {
    setDrafts(previous => ({ ...previous, [key]: { ...previous[key], ...changes, modified: true, wordingTouched: previous[key].wordingTouched || Object.hasOwn(changes, "wording"), status: "idle" } }));
  }
  function focusCard(row: Row) {
    const key = keyFor(row); setActiveKey(key);
    requestAnimationFrame(() => { const element = document.getElementById(cardId(key)); element?.focus({ preventScroll: true }); element?.scrollIntoView({ behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); });
  }
  function move(direction: number) {
    if (!visible.length) return;
    const index = Math.max(0, visible.findIndex(row => keyFor(row) === currentKey));
    focusCard(visible[Math.max(0, Math.min(visible.length - 1, index + direction))]);
  }
  async function save(row: Row) {
    if (!data) return;
    const key = keyFor(row), draft = drafts[key];
    const suggestion = data.drafts?.find(d => d.scenario_id === row.scenario_id && d.attempt === row.attempt);
    const saved = ratedKeys.has(key), rating = draft?.rating || (!saved ? suggestion?.rating : 0), wording = draft?.wordingTouched || saved ? draft?.wording : suggestion?.rewrite ?? "";
    if (!draft || !rating || draft.status === "saving" || draft.status === "saved") return;
    if (rating < 5 && !wording?.trim()) { setError("Add better wording for a rating below 5 so it can be used for training."); return; }
    const accepted = !!suggestion && !saved && !draft.modified;
    setDrafts(previous => ({ ...previous, [key]: { ...previous[key], status: "saving" } }));
    try {
      const response = await fetch("/api/stylist/review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ run_id: data.run_id, scenario_id: row.scenario_id, attempt: row.attempt, rating, better_wording: wording, accepted_from_draft: accepted }) });
      const result: Rating & { error?: string } = await response.json();
      if (!response.ok) throw new Error(result.error || "Could not save this rating.");
      setData(previous => previous && { ...previous, ratings: [...previous.ratings.filter(r => r.scenario_id !== row.scenario_id || r.attempt !== row.attempt), result] });
      setDrafts(previous => ({ ...previous, [key]: { ...previous[key], rating, wording: wording ?? "", modified: true, wordingTouched: true, status: "saved" } })); setLastSaved(key); setError("");
      window.setTimeout(() => setLastSaved(previous => previous === key ? "" : previous), 1500);
      const index = visible.findIndex(candidate => keyFor(candidate) === key);
      const ordered = [...visible.slice(index + 1), ...visible.slice(0, Math.max(index, 0))];
      const next = ordered.find(candidate => !ratedKeys.has(keyFor(candidate)));
      if (next) focusCard(next);
    } catch (failure) {
      setDrafts(previous => ({ ...previous, [key]: { ...previous[key], status: "error" } }));
      setError(failure instanceof Error ? failure.message : "Could not save this rating.");
    }
  }
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.repeat || event.altKey) return;
      const target = event.target as HTMLElement | null;
      const editing = !!target?.closest("textarea, input, select, [contenteditable='true']");
      if (editing) { if (target?.tagName === "TEXTAREA" && event.key === "Enter" && !event.shiftKey && active) { event.preventDefault(); void save(active); } return; }
      if (event.ctrlKey || event.metaKey) return;
      if (/^[1-5]$/.test(event.key) && active && drafts[keyFor(active)]?.status !== "saving") { event.preventDefault(); updateDraft(keyFor(active), { rating: Number(event.key) }); focusCard(active); }
      else if (event.key.toLowerCase() === "j") { event.preventDefault(); move(1); }
      else if (event.key.toLowerCase() === "k") { event.preventDefault(); move(-1); }
      else if (event.key === "Enter" && active && !target?.closest("button, a")) { event.preventDefault(); void save(active); }
    };
    window.addEventListener("keydown", onKey); return () => window.removeEventListener("keydown", onKey);
  });
  const total = data?.rows.length ?? 0;
  const rated = data ? data.rows.filter(row => ratedKeys.has(keyFor(row))).length : 0;
  return <main className={`${styles.page} ${manrope.variable} ${instrument.variable}`}>
    <div className={styles.shell}>
      <header className={styles.header}>
        <div className={styles.eyebrow}><span className={styles.brandMark}>V</span><span>VIRTUAL WARDROBE</span><span className={styles.headerDivider} /> STYLIST LAB</div>
        <div className={styles.headingRow}><div><p className={styles.kicker}>THE REVIEW DESK</p><h1>Stylist review<span>.</span></h1><p className={styles.intro}>Rate each response and suggest a better way to say it.</p></div><div className={styles.progressCard}><span className={styles.progressLabel}>YOUR PROGRESS</span><strong>{rated} <span>/ {total}</span></strong><span className={styles.progressCaption}>reasons rated</span><div className={styles.progressTrack} role="progressbar" aria-label="Reasons rated" aria-valuemin={0} aria-valuemax={total} aria-valuenow={rated}><span style={{ width: `${total ? rated / total * 100 : 0}%` }} /></div></div></div>
      </header>
      <section className={styles.guide} aria-label="Rating guide"><div><p className={styles.kicker}>A QUICK GUIDE</p><h2>What feels right?</h2></div><div className={styles.guideItems}><p><b>5</b><span>Sounds like a real Egyptian and fits the occasion</span></p><p><b>3</b><span>Understandable, but stiff or repetitive</span></p><p><b>1</b><span>Wrong or untrue</span></p></div></section>
      {data && <form className={styles.runInfo} method="get"><label htmlFor="review-run">Evaluation run </label><select id="review-run" name="run" value={data.run_id} onChange={event => event.currentTarget.form?.requestSubmit()}>{(data.runs?.length ? data.runs : [{ id: data.run_id, has_drafts: !!data.drafts?.length }]).map(run => <option key={run.id} value={run.id}>{run.id}{run.has_drafts ? " ? Claude drafts" : ""}</option>)}</select>{data.drafts?.length ? ` ? ${data.drafts.length} Claude draft suggestions` : ""}</form>}
      {data && data.rows.some(row => !row.choice_context) && <p className={styles.phraseWarning} role="note">This older run did not save the original choice context. Ratings are saved, but cannot yet be exported as exact-context training examples.</p>}
      <div className={styles.toolbar}><div><p className={styles.kicker}>THE REASONS</p><h2>Make it sound natural<span>.</span></h2></div><div className={styles.filterGroups} aria-label="Review filters"><div className={styles.filters} aria-label="Language filter">{([['arz', 'Arabic only'], ['en', 'English only'], ['all', 'All']] as const).map(([value, label]) => <button type="button" key={value} aria-pressed={value === "all" ? language === "all" && !unratedOnly : language === value} onClick={() => { setLanguage(value); if (value === "all") setUnratedOnly(false); setLastSaved(""); }}>{label}</button>)}</div><button type="button" className={styles.unratedFilter} aria-pressed={unratedOnly} onClick={() => { setUnratedOnly(!unratedOnly); setLastSaved(""); }}>Unrated only</button></div></div>
      <div className={styles.listMeta}><span>{visible.length} {visible.length === 1 ? "attempt" : "attempts"} shown</span><span><kbd>1</kbd>–<kbd>5</kbd> rate <i>·</i> <kbd>Enter</kbd> save <i>·</i> <kbd>J</kbd>/<kbd>K</kbd> move <i>·</i> <kbd>Shift</kbd> + <kbd>Enter</kbd> new line</span></div>
      {error && <p role="alert" className={styles.error}>{error}</p>}
      {!data && !error && <p className={styles.empty}>Loading your review…</p>}
      {data && visible.length === 0 && <div className={styles.empty}><h2>All caught up.</h2><p>No attempts match these filters. Try another language or show rated reasons.</p></div>}
      <div className={styles.cards}>{visible.map(row => {
        const key = keyFor(row), draft = drafts[key] ?? { rating: 0, wording: "", modified: false, wordingTouched: false, status: "idle" as const }, arabic = isArabic(row), index = data!.rows.indexOf(row) + 1;
        const suggestion = data!.drafts?.find(d => d.scenario_id === row.scenario_id && d.attempt === row.attempt);
        return <article id={cardId(key)} tabIndex={-1} key={key} className={`${styles.card} ${key === currentKey ? styles.activeCard : ""}`} onFocus={() => setActiveKey(key)} onClick={() => setActiveKey(key)} aria-label={`Review ${index}, ${row.scenario_id}, attempt ${row.attempt}`}>
          <div className={styles.cardTop}><span className={styles.cardNumber}>ATTEMPT {String(index).padStart(2, "0")} <span>/ {total}</span></span><span className={styles.scenario}>{row.scenario_id} · attempt {row.attempt}</span></div>
          <div className={styles.request}><span className={styles.label}>THE REQUEST</span><p dir="auto">{row.request}</p></div>
          <div className={styles.items}><span className={styles.label}>SELECTED PIECES</span><div className={styles.chips}>{row.items?.length ? row.items.map(item => <span className={styles.chip} key={item.id}>{item.colors.map((color, i) => <span key={`${color.name}-${i}`} className={styles.dot} title={color.name} style={{ backgroundColor: /^#[0-9a-f]{6}$/i.test(color.hex ?? "") ? color.hex : "#c9bfb3" }} />)}<span>{item.type} <small>{item.colors.map(c => c.name).join(" / ")}</small></span></span>) : <span className={styles.muted}>Items unavailable for this run</span>}</div></div>
          <div className={styles.reasonBlock}><span className={styles.label}>STYLIST’S REASON</span><p dir="auto" className={`${styles.reason} ${arabic ? styles.arabic : ""}`}>{row.reason}</p></div>
          {row.warnings?.length ? <p className={styles.phraseWarning}>Phrase warning: {row.warnings.join("، ")}</p> : null}
          {suggestion && <aside className={styles.suggestion}><p><strong>Claude’s draft: {suggestion.rating}</strong><span> SUGGESTION · NOT SAVED</span></p><p>{suggestion.issue}</p><small>Suggested wording</small><p dir="auto" className={styles.suggestedText}>{suggestion.rewrite}</p><small>Press Enter to accept, or change the rating or wording to save your own.</small></aside>}
          <label className={styles.wording}><span>Better wording <small>REQUIRED BELOW 5</small></span><textarea disabled={draft.status === "saving"} value={draft.wording} dir={arabic ? "rtl" : "auto"} onChange={event => updateDraft(key, { wording: event.target.value })} placeholder={arabic ? "اكتبها بطريقتك..." : "How would you say it?"} maxLength={2000} rows={2} /></label>
          <div className={styles.cardFooter}><fieldset className={styles.rating}><legend>Your rating</legend><div>{[1, 2, 3, 4, 5].map(number => <button type="button" key={number} aria-label={`Rate ${number} out of 5`} disabled={draft.status === "saving"} aria-pressed={draft.rating === number} onClick={() => { updateDraft(key, { rating: number }); focusCard(row); }}>{number}</button>)}</div></fieldset><div className={styles.saveArea}><span className={styles.saved} role="status">{draft.status === "saved" ? "✓ Saved" : draft.status === "error" ? "Not saved" : draft.status === "saving" ? "Saving…" : ""}</span><button type="button" className={styles.saveButton} disabled={(!draft.rating && (ratedKeys.has(key) || !suggestion)) || draft.status === "saving" || draft.status === "saved"} onClick={() => void save(row)}>{suggestion && !ratedKeys.has(key) && !draft.modified ? "Accept draft" : "Save rating"} <span aria-hidden="true">↗</span></button></div></div>
        </article>;
      })}</div>
      {data && <footer className={styles.footer}><span>STYLIST LAB · LOCAL REVIEW</span><span>{data.model} · {data.prompt_version}</span></footer>}
    </div>
  </main>;
}
