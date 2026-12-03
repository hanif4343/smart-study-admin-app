/* ══════════ IMPORT APPROVAL (Muse-এর পাঠানো প্রশ্নপত্র) ══════════
   GAS ImportQueue-তে pending থাকা প্রশ্নপত্রের তালিকা। প্রিভিউতে পুরো
   প্রশ্ন-উত্তর, টপিক ও হিসাব দেখে অনুমোদন দেওয়া যায়; অনুমোদন দিলে GAS
   approve_import দিয়ে প্রশ্নগুলো QBank-এ বসায়; বাতিল করলে rejected হয়ে
   যায় (একই পত্র পরে আবার পাঠানো যায়)। অনুমোদনের আগে ছাত্ররা কিছুই দেখে না।

   দ্রুত এন্ট্রির ব্যবস্থা:
   - কার্ডেই Written/MCQ মার্ক (GAS v11 তালিকাতেই হিসাব দেয়; পুরনো GAS
     হলে প্রিভিউ ব্যাকগ্রাউন্ডে আগে থেকে লোড হয়ে মার্ক বসে যায়)।
   - অনুমোদন চাপলেই পপআপ বন্ধ, কাজ ব্যাকগ্রাউন্ডে — কার্ডে % প্রগ্রেস।
   - "সব অনুমোদন" এক ক্লিকে: ৫টি করে ব্যাচে GAS approve_imports
     (Publish ব্যাচপ্রতি একবার), পুরনো GAS হলে একে একে approve_import। */
import React, { useState, useEffect, useCallback, useRef } from "react";
import { C } from "../core/config.js";
import { GAS } from "../core/config.js";
import { useSharedGasSecret } from "../core/gasSecret.js";
import { GasSecretStatus } from "../components/shared/GasSecretStatus.jsx";

const OPT_LABELS = ["ক", "খ", "গ", "ঘ"];
const BATCH_SIZE = 5;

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

/* Written/MCQ মার্ক: তালিকার হিসাব (GAS v11) বা লোড করা প্রিভিউ থেকে */
function typeInfo(imp, previews) {
  let w = imp.writtenCount, m = imp.mcqCount;
  if (w == null && previews[imp.importId]) {
    const rows = previews[imp.importId];
    m = rows.filter((r) => r.qType === "MCQ").length;
    w = rows.length - m;
  }
  if (w == null) return null;
  if (w > 0 && m > 0) return { label: `লিখিত ${w} + MCQ ${m}`, color: C.yellow };
  if (m > 0) return { label: `MCQ ${m}টি`, color: C.purple };
  return { label: `লিখিত ${w}টি`, color: C.accent };
}

function TypeBadge({ imp, previews }) {
  const t = typeInfo(imp, previews);
  if (!t) return <span style={{ ...chip(C), color: C.muted }}>ধরন লোড হচ্ছে…</span>;
  return (
    <span style={{
      ...chip(C), color: t.color, borderColor: t.color, fontWeight: 800,
    }}>{t.label}</span>
  );
}

function ProgressBar({ pct, stage }) {
  return (
    <div style={{ marginTop: 8 }}>
      <div style={{
        height: 8, borderRadius: 999, background: C.panel,
        border: `1px solid ${C.border}`, overflow: "hidden",
      }}>
        <div style={{
          height: "100%", width: `${Math.min(100, Math.max(0, pct))}%`,
          background: C.green, transition: "width .4s ease",
        }} />
      </div>
      <div style={{ color: C.muted, fontSize: 12, marginTop: 4 }}>
        {stage} · {Math.round(pct)}%
      </div>
    </div>
  );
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
  const [error, setError] = useState("");
  const [previewImp, setPreviewImp] = useState(null);
  const [previews, setPreviews] = useState({});
  const [previewBusyId, setPreviewBusyId] = useState(null);
  const [previewError, setPreviewError] = useState({});
  /* ব্যাকগ্রাউন্ড অনুমোদনের অবস্থা: id → {pct, stage, failed} */
  const [progress, setProgress] = useState({});
  const [approveAll, setApproveAll] = useState(null); // {total, done, failed}
  const [confirmAll, setConfirmAll] = useState(false);
  const timers = useRef({});
  const preloadRun = useRef(0);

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

  /* পুরনো GAS-এ তালিকায় ধরন-হিসাব নেই — প্রিভিউ ব্যাকগ্রাউন্ডে আগে থেকে
     লোড করে রাখা হয়, যাতে কার্ডে Written/MCQ মার্ক আসে আর পপআপও
     সঙ্গে সঙ্গে খোলে। GAS v11-এ হিসাব তালিকাতেই থাকে, তখন এই লোড
     শুধু প্রিভিউ প্রিলোডের কাজ করে। */
  useEffect(() => {
    if (!imports.length || !gasSecret) return;
    const run = ++preloadRun.current;
    (async () => {
      for (const imp of imports) {
        if (preloadRun.current !== run) return;
        if (previews[imp.importId]) continue;
        try {
          const resp = await fetch(`${GAS}?action=getImport&importId=${encodeURIComponent(imp.importId)}&secret=${encodeURIComponent(gasSecret)}`);
          const data = await resp.json().catch(() => ({}));
          if (data.result === "success" && preloadRun.current === run) {
            setPreviews((p) => ({ ...p, [imp.importId]: data.rows || [] }));
          }
        } catch (_) { /* প্রিলোড ব্যর্থ হলে পপআপে আবার চেষ্টা হবে */ }
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imports, gasSecret]);

  const openPreview = async (imp) => {
    setPreviewImp(imp);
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

  const setProg = (id, pct, stage, failed) =>
    setProgress((p) => ({ ...p, [id]: { pct, stage, failed: !!failed } }));

  /* অনুমোদনের % ধাপভিত্তিক, সাথে কত সেকেন্ড গেছে — সার্ভার ধীর হলে
     "আটকে আছে" মনে না হয়ে অপেক্ষার সময়টা দেখা যায়। Publish এখন
     অনুমোদনের সাথে বাঁধা নয়: অনুমোদন শিটে লিখেই ফেরে, Publish
     ব্যাকগ্রাউন্ডে আলাদা চলে (আগে Publish-এর অপেক্ষায় ৯০%-এ আটকাত)। */
  const startStaged = (id) => {
    const t0 = Date.now();
    setProg(id, 8, "পাঠানো হচ্ছে");
    timers.current[id] = setInterval(() => {
      setProgress((p) => {
        const cur = p[id];
        if (!cur || cur.failed) return p;
        const pct = Math.min(85, cur.pct + 5);
        const secs = Math.round((Date.now() - t0) / 1000);
        const stage = (pct < 40 ? "পাঠানো হচ্ছে" : "সার্ভারে লেখা হচ্ছে") + ` (${secs}সে)`;
        return { ...p, [id]: { pct, stage, failed: false } };
      });
    }, 500);
  };
  const stopStaged = (id) => {
    if (timers.current[id]) { clearInterval(timers.current[id]); delete timers.current[id]; }
  };

  const postGas = async (body, timeoutMs = 240000) => {
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const resp = await fetch(GAS, {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: JSON.stringify({ secret: gasSecret, ...body }),
        signal: ctrl.signal,
      });
      return await resp.json().catch(() => ({}));
    } finally { clearTimeout(to); }
  };

  const removeImport = (id) => {
    setImports((list) => list.filter((x) => x.importId !== id));
    setProgress((p) => { const n = { ...p }; delete n[id]; return n; });
  };

  /* Publish ব্যাকগ্রাউন্ডে: অনুমোদন শেষ হলেই একবার চলে, কার্ড আটকায় না */
  const [publishing, setPublishing] = useState(null); // {startedAt}
  const needPublish = useRef(false);
  const runPublish = async () => {
    if (!needPublish.current) return;
    needPublish.current = false;
    const t0 = Date.now();
    setPublishing({ startedAt: t0 });
    try {
      const resp = await fetch(`${GAS}?action=publishNow&secret=${encodeURIComponent(gasSecret)}`);
      const data = await resp.json().catch(() => ({}));
      if (data.result === "success" || data.status === "success" || (data.published != null)) {
        push("success", "✅ Publish হয়ে গেছে", `${Math.round((Date.now() - t0) / 1000)}সেকেন্ডে সম্পন্ন`);
      } else {
        push("error", "Publish হয়নি", (data.error || data.message || "") + " · ম্যানেজ করুন থেকে Publish Now দিন");
      }
    } catch (e) {
      push("error", "Publish হয়নি", "ম্যানেজ করুন থেকে Publish Now দিন");
    }
    setPublishing(null);
  };

  /* অনুমোদনের সারি: একসাথে একটাই সার্ভারে যায় (সার্ভারের লক এমনিতেই
     একে একে চালায়) — বাকিগুলো "সারিতে আছে" দেখায়, ৯০%-এ আটকে নয়। */
  const queue = useRef([]);
  const processing = useRef(false);

  const verifyApproved = async (id) => {
    for (let i = 0; i < 3; i++) {
      await new Promise((r) => setTimeout(r, 10000));
      try {
        const resp = await fetch(`${GAS}?action=getImport&importId=${encodeURIComponent(id)}&secret=${encodeURIComponent(gasSecret)}`);
        const data = await resp.json().catch(() => ({}));
        if (data.import && data.import.status === "approved") return true;
        if (data.import && data.import.status === "pending") continue;
      } catch (_) {}
    }
    return false;
  };

  const approveOne = async (imp) => {
    const succeed = () => {
      needPublish.current = true;
      setProg(imp.importId, 100, "অনুমোদন হয়ে গেছে");
      push("success", "✅ অনুমোদন হয়েছে", `${imp.institution} — ${imp.post}`);
      setTimeout(() => removeImport(imp.importId), 700);
      return true;
    };
    /* সার্ভার ব্যস্ত থাকলে (লক/টাইমআউট) একবার অপেক্ষা করে আবার চেষ্টা;
       উত্তর না এলেও সার্ভারে কাজ হয়ে যেতে পারে — অবস্থা যাচাই করে নেওয়া */
    for (let attempt = 0; attempt < 2; attempt++) {
      startStaged(imp.importId);
      try {
        const data = await postGas({ type: "approve_import", importId: imp.importId, skipPublish: true });
        stopStaged(imp.importId);
        if (data.result === "success" || data.error === "already_approved") return succeed();
        setProg(imp.importId, 90, "সার্ভার ব্যস্ত — অবস্থা যাচাই হচ্ছে");
        if (await verifyApproved(imp.importId)) return succeed();
        if (attempt === 0) {
          setProg(imp.importId, 20, "সার্ভার ব্যস্ত — আবার চেষ্টা হচ্ছে");
          await new Promise((r) => setTimeout(r, 20000));
          continue;
        }
        setProg(imp.importId, 0, "ব্যর্থ: " + (data.error || data.message || "সার্ভার ব্যস্ত"), true);
        push("error", "❌ ব্যর্থ হয়েছে", data.error || data.message || "সার্ভার ব্যস্ত — কিছুক্ষণ পর আবার চেষ্টা করুন");
        return false;
      } catch (e) {
        stopStaged(imp.importId);
        setProg(imp.importId, 90, "সার্ভারের উত্তর আসেনি — অবস্থা যাচাই হচ্ছে");
        if (await verifyApproved(imp.importId)) return succeed();
        if (attempt === 0) {
          setProg(imp.importId, 20, "সার্ভার ব্যস্ত — আবার চেষ্টা হচ্ছে");
          await new Promise((r) => setTimeout(r, 20000));
          continue;
        }
        setProg(imp.importId, 0, "সার্ভার সাড়া দেয়নি — আবার চেষ্টা করুন", true);
        push("error", "❌ সার্ভার সাড়া দেয়নি", "কার্ড থেকে আবার অনুমোদন চাপুন");
        return false;
      }
    }
    return false;
  };

  const processQueue = async () => {
    if (processing.current) return;
    processing.current = true;
    while (queue.current.length) {
      const imp = queue.current.shift();
      await approveOne(imp);
    }
    processing.current = false;
    runPublish();
  };

  /* অনুমোদন/বাতিল: পপআপ সঙ্গে সঙ্গে বন্ধ, কাজ ব্যাকগ্রাউন্ডে চলে */
  const decide = async (type, imp) => {
    if (previewImp && previewImp.importId === imp.importId) setPreviewImp(null);
    if (type === "approve_import") {
      setProg(imp.importId, 5, processing.current ? "সারিতে আছে" : "পাঠানো হচ্ছে");
      queue.current.push(imp);
      processQueue();
      return;
    }
    setProg(imp.importId, 40, "বাতিল হচ্ছে");
    try {
      const data = await postGas({ type, importId: imp.importId });
      if (data.result === "success") {
        setProg(imp.importId, 100, "বাতিল হয়ে গেছে");
        push("success", "বাতিল হয়েছে", `${imp.institution} — ${imp.post}`);
        setTimeout(() => removeImport(imp.importId), 700);
      } else {
        setProg(imp.importId, 0, "ব্যর্থ: " + (data.error || data.message || "অজানা সমস্যা"), true);
        push("error", "❌ ব্যর্থ হয়েছে", data.error || data.message || "");
      }
    } catch (e) {
      setProg(imp.importId, 0, "নেটওয়ার্ক সমস্যা", true);
      push("error", "❌ নেটওয়ার্ক সমস্যা", e.message || String(e));
    }
  };

  /* সব অনুমোদন: ৫টি করে ব্যাচ (GAS v11 approve_imports — Publish
     ব্যাচপ্রতি একবার); ব্যাচ অ্যাকশন না থাকলে একে একে approve_import। */
  const approveAllNow = async () => {
    const pending = imports.filter((x) => !progress[x.importId] || progress[x.importId].failed);
    if (!pending.length) return;
    setConfirmAll(false);
    setApproveAll({ total: pending.length, done: 0, failed: 0 });
    let done = 0, failed = 0;
    const byId = Object.fromEntries(pending.map((x) => [x.importId, x]));
    for (let i = 0; i < pending.length; i += BATCH_SIZE) {
      const chunk = pending.slice(i, i + BATCH_SIZE);
      chunk.forEach((x) => setProg(x.importId, 30, "ব্যাচে অনুমোদন হচ্ছে"));
      let handled = false;
      try {
        const data = await postGas({ type: "approve_imports", importIds: chunk.map((x) => x.importId), skipPublish: true });
        if (data.result === "success" && Array.isArray(data.results)) {
          handled = true;
          const retry = [];
          data.results.forEach((r) => {
            if (r.result === "success" || r.error === "already_approved") {
              done++;
              needPublish.current = true;
              setProg(r.importId, 100, "অনুমোদন হয়ে গেছে");
              setTimeout(() => removeImport(r.importId), 700);
            } else {
              retry.push(byId[r.importId]);
            }
          });
          /* ব্যাচে ব্যর্থগুলো একে একে আবার চেষ্টা (সার্ভার ব্যস্ত থাকলে এতে সেরে ওঠে) */
          for (const x of retry) {
            if (x && await approveOne(x)) done++; else failed++;
            setApproveAll({ total: pending.length, done: done + failed, failed });
          }
        }
      } catch (_) { /* নিচে একে একে চেষ্টা */ }
      if (!handled) {
        for (const x of chunk) {
          if (await approveOne(x)) done++; else failed++;
          setApproveAll({ total: pending.length, done: done + failed, failed });
        }
      }
      setApproveAll({ total: pending.length, done: done + failed, failed });
    }
    push(failed ? "error" : "success",
      failed ? "সব অনুমোদন শেষ — কিছু ব্যর্থ" : "✅ সব অনুমোদন হয়ে গেছে",
      `${done}টি সফল${failed ? ` · ${failed}টি ব্যর্থ (কার্ডে কারণ দেখুন)` : ""}`);
    setTimeout(() => setApproveAll(null), 1500);
    runPublish();
    load();
  };

  const pendingCount = imports.filter((x) => !progress[x.importId] || progress[x.importId].failed).length;

  return (
    <div className="page">
      <GasSecretStatus />
      <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "10px 0", flexWrap: "wrap" }}>
        <h3 style={{ margin: 0, flex: 1 }}>📥 অনুমোদনের অপেক্ষায় প্রশ্নপত্র</h3>
        {pendingCount > 0 && !approveAll && (
          <button className="btn" disabled={loading}
            style={confirmAll
              ? { background: C.green, color: "#fff", border: "none", fontWeight: 800 }
              : { color: C.green, fontWeight: 700 }}
            onClick={() => confirmAll ? approveAllNow() : setConfirmAll(true)}>
            {confirmAll ? `নিশ্চিত? ${pendingCount}টি অনুমোদন হবে` : `✅ সব অনুমোদন (${pendingCount})`}
          </button>
        )}
        <button className="btn" onClick={load} disabled={loading}>রিফ্রেশ</button>
      </div>
      {approveAll && (
        <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: 12, marginBottom: 10 }}>
          <div style={{ fontWeight: 700, fontSize: 13 }}>
            সব অনুমোদন চলছে — {approveAll.done}/{approveAll.total}টি শেষ
            {approveAll.failed ? ` · ${approveAll.failed}টি ব্যর্থ` : ""}
          </div>
          <ProgressBar pct={approveAll.total ? (approveAll.done / approveAll.total) * 100 : 0} stage="সামগ্রিক অগ্রগতি" />
        </div>
      )}
      {publishing && (
        <div style={{ background: C.card, border: `1px solid ${C.border}`, borderRadius: 12, padding: 12, marginBottom: 10 }}>
          <div style={{ fontWeight: 700, fontSize: 13 }}>Publish ব্যাকগ্রাউন্ডে চলছে — অনুমোদন হয়ে গেছে, অ্যাপে ছাত্রদের কাছে পৌঁছাচ্ছে…</div>
        </div>
      )}
      {loading && <p style={{ color: C.muted }}>লোড হচ্ছে…</p>}
      {error && <p style={{ color: C.red }}>{error}</p>}
      {!loading && !error && imports.length === 0 && (
        <p style={{ color: C.muted }}>এখন কোনো প্রশ্নপত্র অনুমোদনের অপেক্ষায় নেই।</p>
      )}
      {imports.map((imp) => {
        const prog = progress[imp.importId];
        const busy = prog && !prog.failed;
        return (
          <div key={imp.importId} style={{
            background: C.card, border: `1px solid ${C.border}`, borderRadius: 12,
            padding: 14, marginBottom: 10,
          }}>
            <div style={{ display: "flex", gap: 8, alignItems: "flex-start", flexWrap: "wrap" }}>
              <div style={{ fontWeight: 700, flex: 1 }}>{imp.institution} — {imp.post}</div>
              <TypeBadge imp={imp} previews={previews} />
            </div>
            <div style={{ color: C.muted, fontSize: 13, margin: "4px 0 10px" }}>
              সাল {imp.year} · পরীক্ষা {imp.examDate} · {imp.questionCount}টি প্রশ্ন
            </div>
            {prog && <ProgressBar pct={prog.pct} stage={prog.stage} />}
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: prog ? 10 : 0 }}>
              <button className="btn" disabled={previewBusyId === imp.importId}
                onClick={() => openPreview(imp)}>
                👁 প্রিভিউ
              </button>
              <button className="btn" disabled={busy}
                style={{ background: C.green, color: "#fff", border: "none" }}
                onClick={() => decide("approve_import", imp)}>
                {prog && prog.failed ? "আবার অনুমোদন" : "অনুমোদন"}
              </button>
              <button className="btn" disabled={busy}
                style={{ color: C.red }}
                onClick={() => decide("reject_import", imp)}>বাতিল</button>
            </div>
          </div>
        );
      })}

      {/* অনুমোদন প্রিভিউ পপআপ — Single Entry-র ড্রাফট প্রিভিউর মতো নিচ থেকে ওঠা শিট */}
      {previewImp && (
        <div style={{ position: "fixed", inset: 0, zIndex: 150, background: "#0008", display: "flex", alignItems: "flex-end" }} onClick={() => setPreviewImp(null)}>
          <div style={{ background: C.card, width: "100%", maxHeight: "88vh", display: "flex", flexDirection: "column", borderRadius: "14px 14px 0 0" }} onClick={(e) => e.stopPropagation()}>
            <div style={{ padding: "16px 16px 0" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <div style={{ fontWeight: 800, fontSize: 13 }}>👁️ অনুমোদন প্রিভিউ</div>
                <button onClick={() => setPreviewImp(null)} style={{ background: "transparent", border: "none", fontSize: 18, color: C.muted }}>✕</button>
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "flex-start", flexWrap: "wrap" }}>
                <div style={{ fontWeight: 700, fontSize: 13, flex: 1 }}>{previewImp.institution} — {previewImp.post}</div>
                <TypeBadge imp={previewImp} previews={previews} />
              </div>
              <div style={{ fontSize: 11, color: C.muted, marginTop: 3 }}>
                সাল {previewImp.year} · পরীক্ষা {previewImp.examDate} · {previewImp.questionCount}টি প্রশ্ন
              </div>
            </div>

            <div style={{ overflowY: "auto", padding: "0 16px" }}>
              {previewBusyId === previewImp.importId
                ? <p style={{ color: C.muted, marginTop: 12 }}>প্রিভিউ লোড হচ্ছে…</p>
                : previewError[previewImp.importId]
                  ? (
                    <div style={{ marginTop: 12 }}>
                      <p style={{ color: C.red }}>{previewError[previewImp.importId]}</p>
                      <button className="btn" onClick={() => openPreview(previewImp)}>আবার চেষ্টা করুন</button>
                    </div>
                  )
                  : previews[previewImp.importId]
                    ? <Preview rows={previews[previewImp.importId]} />
                    : <p style={{ color: C.muted, marginTop: 12 }}>প্রিভিউ লোড হচ্ছে…</p>}
            </div>

            <div style={{ display: "flex", gap: 8, padding: "12px 16px 16px", borderTop: `1px solid ${C.border}` }}>
              <button onClick={() => setPreviewImp(null)} style={{ flex: 1, justifyContent: "center", padding: "10px 0", borderRadius: 9, border: `1px solid ${C.border}`, background: "transparent", color: C.text, fontWeight: 700, fontSize: 12 }}>বন্ধ করো</button>
              <button disabled={previewBusyId === previewImp.importId} onClick={() => decide("reject_import", previewImp)} style={{ flex: 1, justifyContent: "center", padding: "10px 0", borderRadius: 9, border: `1px solid ${C.red}`, background: "transparent", color: C.red, fontWeight: 700, fontSize: 12 }}>বাতিল</button>
              <button disabled={previewBusyId === previewImp.importId || !previews[previewImp.importId]} onClick={() => decide("approve_import", previewImp)} style={{ flex: 2, justifyContent: "center", padding: "10px 0", borderRadius: 9, border: "none", background: C.green, color: "#fff", fontWeight: 800, fontSize: 12 }}>অনুমোদন</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
