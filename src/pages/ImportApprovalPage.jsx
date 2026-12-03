/* ══════════ IMPORT APPROVAL (Muse-এর পাঠানো প্রশ্নপত্র) ══════════
   GAS ImportQueue-তে pending থাকা প্রশ্নপত্রের তালিকা। অনুমোদন দিলে GAS
   approve_import দিয়ে প্রশ্নগুলো QBank-এ বসায়; বাতিল করলে rejected হয়ে
   যায় (একই পত্র পরে আবার পাঠানো যায়)। অনুমোদনের আগে ছাত্ররা কিছুই দেখে না। */
import React, { useState, useEffect, useCallback } from "react";
import { C } from "../core/config.js";
import { GAS } from "../core/config.js";
import { useSharedGasSecret } from "../core/gasSecret.js";
import { GasSecretStatus } from "../components/shared/GasSecretStatus.jsx";

export function ImportApprovalPage({ push, tick }) {
  const [gasSecret] = useSharedGasSecret();
  const [imports, setImports] = useState([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [error, setError] = useState("");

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
          <div style={{ display: "flex", gap: 8 }}>
            <button className="btn" disabled={busyId !== null}
              style={{ background: C.green, color: "#fff", border: "none" }}
              onClick={() => decide("approve_import", imp)}>অনুমোদন</button>
            <button className="btn" disabled={busyId !== null}
              style={{ color: C.red }}
              onClick={() => decide("reject_import", imp)}>বাতিল</button>
          </div>
        </div>
      ))}
    </div>
  );
}
