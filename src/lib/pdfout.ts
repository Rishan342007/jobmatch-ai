/** One-page tailored resume, generated in the browser with jsPDF (bundled, offline). */
import { jsPDF } from "jspdf";

export function tailoredPdf(profile: any, job: any): Blob {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const M = 48;
  let y = 56;
  const line = (txt: string, size = 10, style: "normal" | "bold" = "normal", gap = 13, color = "#111111") => {
    doc.setFont("helvetica", style);
    doc.setFontSize(size);
    doc.setTextColor(color);
    const parts = doc.splitTextToSize(String(txt), W - M * 2);
    for (const p of parts) { doc.text(p, M, y); y += gap; }
  };

  line(profile.name || "Rishan N", 20, "bold", 20);
  const contact = [profile.phone, profile.email, profile.links?.linkedin, profile.college]
    .filter(Boolean).join("  |  ");
  line(contact, 9, "normal", 12, "#444444");
  line(`Tailored for: ${job.title} - ${job.company}`, 9, "bold", 16, "#1f4fa8");
  doc.setDrawColor("#d0d0d0"); doc.line(M, y - 8, W - M, y - 8); y += 6;

  const head = (t: string) => { y += 6; line(t.toUpperCase(), 9, "bold", 14, "#1f4fa8"); };
  head("Summary");
  line(job.tailored?.summary || profile.summary || "", 9.5, "normal", 12.5);
  head("Skills");
  line((job.tailored?.skills_order || profile.skills || []).join(" · "), 9.5, "normal", 12.5);
  if (profile.education?.length) { head("Education"); profile.education.forEach((e: string) => line(e, 9.5, "normal", 12.5)); }
  if (profile.projects?.length) { head("Projects"); profile.projects.forEach((p: string) => line("• " + p, 9.5, "normal", 12.5)); }
  if (profile.achievements?.length) { head("Achievements"); profile.achievements.forEach((a: string) => line("• " + a, 9.5, "normal", 12.5)); }
  y += 8;
  line(`Built with JobMatch AI Agent · Built by Rishan N — Roll No 2117240040122`, 7.5, "normal", 10, "#888888");
  return doc.output("blob");
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = filename; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(url); a.remove(); }, 1000);
}

/** Cover letter as a one-page PDF, same letter text as the on-screen version. */
export function letterPdf(profile: any, job: any, text: string): Blob {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const M = 56;
  let y = 64;
  const line = (t: string, size = 10.5, style: "normal" | "bold" = "normal", gap = 15, color = "#111111") => {
    doc.setFont("helvetica", style);
    doc.setFontSize(size);
    doc.setTextColor(color);
    for (const p of doc.splitTextToSize(String(t), W - M * 2)) { doc.text(p, M, y); y += gap; }
  };
  line(profile.name || "Rishan N", 18, "bold", 22);
  line([profile.phone, profile.email, profile.links?.linkedin].filter(Boolean).join("  |  "), 9, "normal", 20, "#444444");
  doc.setDrawColor("#d0d0d0"); doc.line(M, y - 12, W - M, y - 12); y += 4;
  text.split(/\r?\n/).forEach((raw) => {
    const l = raw.trim();
    if (!l) { y += 8; return; }
    const bold = /^(Re:|Dear|Thank you)/.test(l);
    line(l, bold ? 10.5 : 10.5, bold ? "bold" : "normal", 15, bold ? "#111111" : "#222222");
  });
  y += 10;
  line("Prepared with JobMatch AI Agent · Built by Rishan N — Roll No 2117240040122", 7.5, "normal", 10, "#888888");
  return doc.output("blob");
}
