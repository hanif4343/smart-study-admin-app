/* ══════════ IMPORT APPROVAL (Muse-এর পাঠানো প্রশ্নপত্র) ══════════
   GAS ImportQueue-তে pending থাকা প্রশ্নপত্রের তালিকা। প্রিভিউতে পুরো
   প্রশ্ন-উত্তর, টপিক ও হিসাব দেখে অনুমোদন দেওয়া যায়; অনুমোদন দিলে GAS
   approve_import দিয়ে প্রশ্নগুলো QBank-এ বসায়; বাতিল করলে rejected হয়ে
   যায় (একই পত্র পরে আবার পাঠানো যায়)। অনুমোদনের আগে ছাত্ররা কিছুই দেখে না। */
import React, { useState, useEffect, useCallback } from "react";
import { C } from "../core/config.js";
import { GAS } from "../core/config.js";
import { useSharedGasSecret } from "../core/gasSecret.js";
import { GasSecretStatus } from "../components/shared/GasSecretStatus.jsx";

const OPT_LABELS = ["ক", "খ", "গ", "ঘ"];

/* fillblank-এর _শব্দ_ মার্কিংকে আন্ডারলাইন করে দেখায় */
function renderQuestion(text) {
  const parts = String(text || "").split(/(_[^_]+_)/g);
  return parts.map((p, i) =>
    p.length > 2 && p.startsWith("_") && p.endsWith("_")
      ? <u key={i} style={{ fontWeight: 700 }}>{p.slice(1, -1)}</u>
      : <span key={i}>{p}</span>
  );
}

function countBy(rows, key) {
  const m = {};
  rows.forEach((r) => { const k = r[key] || "—"; m[k] = (m[k] || 0) + 1; });
  return Object.entries(m).sort((a, b) => b[1] - a[1]);
}

function Preview({ rows }) {
  const written = rows.filter((r) => r.qType !== "MCQ").length;
  const mcq = rows.length - written;
  const bySubject = countBy(rows, "subject");
  const byTopic = countBy(rows, "sub_topic");
  let lastGroup = null;
  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 8 }}>
        <span style={chip(C)}>মোট {rows.length}টি</span>
        {written > 0 && <span style={chip(C)}>লিখিত {written}টি</span>}
        {mcq > 0 && <span style={chip(C)}>MCQ {mcq}টি</span>}
        {bySubject.map(([s, n]) => <span key={s} style={chip(C)}>{s}: {n}</span>)}
      </div>
      <div style={{ color: C.muted, fontSize: 12, marginBottom: 10, lineHeight: 1.7 }}>
        টপিক অনুযায়ী: {byTopic.map(([t, n]) => `${t} (${n})`).join(" · ")}
      </div>
      {rows.map((r, idx) => {
        const heading = r.group_id && r.group_id !== lastGroup ? r.group_heading : null;
        lastGroup = r.group_id || null;
        const opts = [r.opt1, r.opt2, r.opt3, r.opt4];
        return (
          <React.Fragment key={idx}>
            {heading && (
              <div style={{
                background: C.card, border: `1px solid ${C.border}`, borderRadius: 8,
                padding: "6px 10px", fontWeight: 700, margin: "12px 0 6px",
              }}>{heading}</div>
            )}
            <div style={{
              border: `1px solid ${C.border}`, borderRadius: 8, padding: "8px 10px", marginBottom: 6,
            }}>
              <div style={{ fontSize: 14, lineHeight: 1.6 }}>
                <b>{idx + 1}.</b> {renderQuestion(r.question)}
              </div>
              <div style={{ color: C.muted, fontSize: 11, margin: "2px 0 6px" }}>
                {r.subject} · {r.sub_topic}{r.qType === "MCQ" ? " · MCQ" : ""}
              </div>
              {r.qType === "MCQ" ? (
                <div style={{ fontSize: 13, lineHeight: 1.8 }}>
                  {opts.map((o, oi) => (
                    <div key={oi} style={o === r.correct ? { color: C.green, fontWeight: 700 } : undefined}>
                      {OPT_LABELS[oi]}. {o}{o === r.correct ? " ✓" : ""}
                    </div>
                  ))}
                </div>
              ) : (
                <div style={{ fontSize: 13, lineHeight: 1.7, whiteSpace: "pre-wrap" }}>
                  <b>উ.</b> {r.correct}
                  {r.explanation ? <div style={{ marginTop: 4 }}><b>সমাধান:</b> {r.explanation}</div> : null}
                </div>
              )}
            </div>
          </React.Fragment>
        );
      })}
    </div>
  );
}

function chip(C) {
  return {
    background: C.card, border: `1px solid ${C.border}`, borderRadius: 999,
    padding: "2px 10px", fontSize: 12,
  };
}

export function ImportApprovalPage({ push, tick }) {
  const [gasSecret] = useSharedGasSecret();
  const [imports, setImports] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState(null);
  const [previews, setPreviews] = useState({});
  const [previewBusyId, setPreviewBusyId] = useState(null);
  const [previewError, setPreviewError] = useState({});

  const load = useCallback(async () => {
    if (!GAS) { setError("GAS URL সেট করা নেই"); return; }
    if (!gasSecret) { setError("GAS Secret Key দাও"); return; }
    setLoading(true); setError("");
    try {
      const resp = await fetch(`${GAS}?action=listImports&secret=${encodeURIComponent(gasSecret)}`);
      const data = await resp.json().catch(() => ({}));
      if (data.result === "success") setImports(data.imports || []);
      else setError(data.error || data.message || "তালিকা আনা যায়নি");
    } catch (e) {
      setError("নেটওয়ার্ক সমস্যা: " + (e.message || e));
    }
    setLoading(false);
  }, [gasSecret]);

  useEffect(() => { load(); }, [load, tick]);

  const togglePreview = async (imp) => {
    if (openId === imp.importId) { setOpenId(null); return; }
    setOpenId(imp.importId);
    if (previews[imp.importId]) return;
    setPreviewBusyId(imp.importId);
    setPreviewError((p) => ({ ...p, [imp.importId]: "" }));
    try {
      const resp = await fetch(`${GAS}?action=getImport&importId=${encodeURIComponent(imp.importId)}&secret=${encodeURIComponent(gasSecret)}`);
      const data = await resp.json().catch(() => ({}));
      if (data.result === "success") {
        setPreviews((p) => ({ ...p, [imp.importId]: data.rows || [] }));
      } else {
        setPreviewError((p) => ({ ...p, [imp.importId]: data.error || data.message || "প্রিভিউ আনা যায়নি (GAS নতুন ভার্সন ডিপ্লয় করা হয়েছে কিনা দেখুন)" }));
      }
    } catch (e) {
      setPreviewError((p) => ({ ...p, [imp.importId]: "নেটওয়ার্ক সমস্যা: " + (e.message || e) }));
    }
    setPreviewBusyId(null);
  };

  const decide = async (type, imp) => {
    setBusyId(imp.importId);
    try {
      const resp = await fetch(GAS, {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify({ secret: gasSecret, type, importId: imp.importId }),
      });
      const data = await resp.json().catch(() => ({}));
      if (data.result === "success") {
        push("success", type === "approve_import" ? "✅ অনুমোদন হয়েছে" : "বাতিল হয়েছে",
          `${imp.institution} — ${imp.post}` + (type === "approve_import"
            ? (data.published > 0 ? " · Publish হয়ে গেছে" : " · Publish হয়নি, Publish Now দিন")
            : ""));
        if (openId === imp.importId) setOpenId(null);
        load();
      } else {
        push("error", "❌ ব্যর্থ হয়েছে", data.error || data.message || "");
      }
    } catch (e) {
      push("error", "❌ নেটওয়ার্ক সমস্যা", e.message || String(e));
    }
    setBusyId(null);
  };

  return (
    <div className="page">
      <GasSecretStatus />
      <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "10px 0" }}>
        <h3 style={{ margin: 0, flex: 1 }}>📥 অনুমোদনের অপেক্ষায় প্রশ্নপত্র</h3>
        <button className="btn" onClick={load} disabled={loading}>রিফ্রেশ</button>
      </div>
      {loading && <p style={{ color: C.muted }}>লোড হচ্ছে…</p>}
      {error && <p style={{ color: C.red }}>{error}</p>}
      {!loading && !error && imports.length === 0 && (
        <p style={{ color: C.muted }}>এখন কোনো প্রশ্নপত্র অনুমোদনের অপেক্ষায় নেই।</p>
      )}
      {imports.map((imp) => (
        <div key={imp.importId} style={{
          background: C.card, border: `1px solid ${C.border}`, borderRadius: 12,
          padding: 14, marginBottom: 10,
        }}>
          <div style={{ fontWeight: 700 }}>{imp.institution} — {imp.post}</div>
          <div style={{ color: C.muted, fontSize: 13, margin: "4px 0 10px" }}>
            সাল {imp.year} · পরীক্ষা {imp.examDate} · {imp.questionCount}টি প্রশ্ন
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="btn" disabled={previewBusyId === imp.importId}
              onClick={() => togglePreview(imp)}>
              {openId === imp.importId ? "প্রিভিউ বন্ধ করুন" : "👁 প্রিভিউ"}
            </button>
            <button className="btn" disabled={busyId !== null}
              style={{ background: C.green, color: "#fff", border: "none" }}
              onClick={() => decide("approve_import", imp)}>অনুমোদন</button>
            <button className="btn" disabled={busyId !== null}
              style={{ color: C.red }}
              onClick={() => decide("reject_import", imp)}>বাতিল</button>
          </div>
          {openId === imp.importId && (
            previewBusyId === imp.importId
              ? <p style={{ color: C.muted, marginTop: 10 }}>প্রিভিউ লোড হচ্ছে…</p>
              : previewError[imp.importId]
                ? <p style={{ color: C.red, marginTop: 10 }}>{previewError[imp.importId]}</p>
                : previews[imp.importId]
                  ? <Preview rows={previews[imp.importId]} />
                  : null
          )}
        </div>
      ))}
    </div>
  );
}
