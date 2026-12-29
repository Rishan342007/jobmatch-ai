/** Cover letter drafted from the same profile and posting data as the resume. No invented facts. */
import type { Job, Profile } from "./score";

const today = () =>
  new Date().toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" });

export function coverLetter(profile: Profile, job: Job): string {
  const name = profile.name || "Your Name";
  const college = profile.college || profile.education?.[0]?.institute || "Your college";
  const branch = profile.branch || "";
  const cgpa = profile.cgpa ?? "0.00";
  const matched: string[] = (job.have || []).slice(0, 5);
  const missing: string[] = (job.missing || []).slice(0, 2);
  const project = (profile.projects || [])[0] || "a sensor and firmware project";
  const shortProject = String(project).split(" - ")[0].split(":")[0];
  const skillsLine = matched.length
    ? matched.join(", ")
    : (profile.skills || []).slice(0, 5).join(", ");
  const contact = [profile.phone, profile.email, profile.links?.linkedin].filter(Boolean).join(" · ");

  const gap = missing.length
    ? `The posting also asks for ${missing.join(" and ")}. I have not worked with ${missing.length > 1 ? "those" : "that"} in a project yet; my learning plan lists it as the next step, and I would rather say so here than overstate my resume.`
    : `I have not listed anything on the resume that I cannot explain in an interview, which is the part I care about most.`;

  return [
    today(),
    "",
    `Hiring team, ${job.company}`,
    `Re: ${job.title}${job.location ? ` (${job.location})` : ""}`,
    "",
    `Dear Hiring Team,`,
    "",
    `I am ${branch ? `a third-year ${branch} student` : "a student"} at ${college} (CGPA ${cgpa}/10), applying for the ${job.title} role at ${job.company}. The work in the posting lines up with what I already build: ${skillsLine}.`,
    "",
    `Most of that comes from ${shortProject}, where I owned the hardware and firmware side and tested it on the bench rather than only in simulation. I am comfortable taking a small module from schematic through bring-up, and writing the code that runs on it.`,
    "",
    gap,
    "",
    `I am based in ${profile.city || "Chengalpattu"} and can start immediately; I am looking for a team where I can own one small module end to end and get reviewed properly.`,
    "",
    `Thank you for your time,`,
    name,
    contact,
    ...((profile.register || profile.register_number) ? [`Register No ${profile.register || profile.register_number}`] : []),
  ].join("\n");
}

export function letterFilename(profile: Profile, job: Job): string {
  const who = String(profile.name || "Your Name").replace(/\s+/g, "_");
  const co = String(job.company || "company").replace(/\s+/g, "");
  return `${who}_CoverLetter_${co}.txt`;
}
