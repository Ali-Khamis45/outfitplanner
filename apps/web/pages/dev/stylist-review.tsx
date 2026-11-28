import { useEffect, useState } from "react";
import type { GetServerSideProps } from "next";
import { localRequest } from "../../lib/personalFit.ts";

type Rating = { scenario_id: string; attempt: number; rating: number; better_wording: string };
type Row = { scenario_id: string; attempt: number; request: string; reason: string; items?: { id: string; name: string; type: string; formality: number; colors: { name: string }[] }[] };
type Data = { run_id: string; model: string; prompt_version: string; rows: Row[]; ratings: Rating[] };
export const getServerSideProps: GetServerSideProps = async ({ req }) => process.env.NODE_ENV === "development" && localRequest(req as Parameters<typeof localRequest>[0]) ? { props: {} } : { notFound: true };
export default function StylistReview() {
  const [data, setData] = useState<Data | null>(null), [error, setError] = useState("");
  useEffect(() => { fetch("/api/stylist/review").then(async r => { const value = await r.json(); if (!r.ok) throw new Error(value.error); setData(value); }).catch(e => setError(String(e))); }, []);
  async function save(row: Row, rating: number, better_wording: string) {
    if (!data) return;
    try { const response = await fetch("/api/stylist/review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ run_id: data.run_id, scenario_id: row.scenario_id, attempt: row.attempt, rating, better_wording }) }); const result = await response.json(); if (!response.ok) throw new Error(result.error); setData(current => current && { ...current, ratings: [...current.ratings.filter(r => r.scenario_id !== row.scenario_id || r.attempt !== row.attempt), result] }); setError(""); } catch (e) { setError(String(e)); throw e; }
  }
  return <main style={{ maxWidth: 850, margin: "3rem auto", padding: "0 1.5rem", fontFamily: "sans-serif", lineHeight: 1.6 }}><h1>Stylist reason review</h1><p>Rate the synthetic examples from 1 to 5. Your edits are saved locally.</p>{error && <p role="alert">{error}</p>}{data && <><p>{data.model} · {data.prompt_version} · {data.run_id}</p>{data.rows.map(row => <Review key={`${row.scenario_id}-${row.attempt}`} row={row} saved={data.ratings.find(r => r.scenario_id === row.scenario_id && r.attempt === row.attempt)} onSave={save} />)}</>}</main>;
}
function Review({ row, saved, onSave }: { row: Row; saved?: Rating; onSave: (row: Row, rating: number, wording: string) => Promise<void> }) {
  const [rating, setRating] = useState(saved?.rating ?? 0), [wording, setWording] = useState(saved?.better_wording ?? ""), [status, setStatus] = useState("");
  return <section style={{ borderTop: "1px solid #ccc", padding: "1.5rem 0" }}><h2>{row.scenario_id} · attempt {row.attempt}</h2><p><strong>Request: </strong><span dir="auto">{row.request}</span></p><p><strong>Items: </strong>{row.items?.length ? row.items.map(item => `${item.name} (${item.type}, ${item.colors.map(c => c.name).join(", ")}, formality ${item.formality})`).join("; ") : "Unavailable for this run"}</p><p><strong>Reason: </strong><span dir="auto">{row.reason}</span></p><label>Rating <select value={rating} onChange={e => setRating(Number(e.target.value))}><option value={0}>Choose 1–5</option>{[1, 2, 3, 4, 5].map(n => <option key={n} value={n}>{n}</option>)}</select></label><p><label>Better wording (optional)<br /><textarea dir="auto" value={wording} onChange={e => setWording(e.target.value)} maxLength={2000} rows={3} style={{ width: "100%" }} /></label></p><button disabled={!rating || status === "Saving…"} onClick={async () => { setStatus("Saving…"); try { await onSave(row, rating, wording); setStatus("Saved"); } catch { setStatus("Not saved"); } }}>Save rating</button> <span role="status">{status || (saved ? "Saved" : "")}</span></section>;
}
