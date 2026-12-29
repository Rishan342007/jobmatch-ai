/** Interview questions for one posting, built from that posting and this resume. Deterministic, no network. */
import type { Job, Profile } from "./score";

export type PrepItem = { q: string; why: string; hint: string };
export type PrepSection = { title: string; items: PrepItem[] };

const BEHAVIOURAL: PrepItem[] = [
  { q: "Tell me about yourself in a minute.", why: "They are checking whether you can summarise yourself without rambling.",
    hint: "Course and year, then the one project you can defend, then why this role. Keep it under 60 seconds and stop." },
  { q: "Tell me about a time a project of yours failed or slipped.", why: "They want to see whether you own a mistake or explain it away.",
    hint: "Pick a real one, say what you missed, what you changed, and what you would do differently. Do not pick a fake failure." },
  { q: "How do you check your own work before calling it done?", why: "For hardware and firmware roles this is the whole job.",
    hint: "Say what you test and how you measure it: continuity, rails, a known input, a log. Bring one number you measured." },
  { q: "Why this company, and what does the team build?", why: "They are checking whether you read the posting or mass-applied.",
    hint: "One sentence about what the team makes from the posting, one about the part you want to work on." },
  { q: "What are you working on right now to get better?", why: "They want evidence you close gaps yourself.",
    hint: "Name the gap this app lists for you and the specific thing you are doing about it this month." },
];

export function interviewPrep(profile: Profile, job: Job): PrepSection[] {
  const have: string[] = job.have || [];
  const missing: string[] = job.missing || [];
  const projects: string[] = profile.projects || [];
  const shortProject = (p: string) => String(p).split(" - ")[0].split(":")[0];

  const projectFor = (skill: string) =>
    projects.find((p) => String(p).toLowerCase().includes(skill.toLowerCase())) || "";
  const intern = /intern|trainee|graduate/i.test(String(job.title) + " " + String(job.type));

  const ANGLES = [
    "Name the smallest thing you built with it, then one number you measured and one thing that went wrong.",
    "Say what you know cold and what you would look up. Interviewers trust the second half more.",
    "If it was coursework only, say so, then describe the lab and the result you got.",
    "Connect it to this role: which task in the posting would use it on day one?",
    "Describe the last bug you hit with it and how you found the cause.",
  ];
  const technical: PrepItem[] = have.slice(0, 6).map((s, i) => ({
    q: `Where have you actually used ${s}?`,
    why: `${s} is listed in the posting, so it will come up.`,
    hint: projectFor(s)
      ? `Point at ${shortProject(projectFor(s))} and give one concrete detail: what you built, what you measured, what broke.`
      : ANGLES[i % ANGLES.length],
  }));

  const gaps: PrepItem[] = missing.slice(0, 4).map((s) => ({
    q: `The posting asks for ${s}, which is not on your resume. How would you get up to speed?`,
    why: "They have read your resume and will ask. An honest plan beats a bluff.",
    hint: `Say you have not used ${s} in a project, name the closest thing you have done, and give a concrete first week: docs, a small build, a test.` ,
  }));

  const role: PrepItem[] = intern
    ? [
      { q: "What do you want to learn in the first three months?", why: "Internship interviews are mostly about whether you will absorb review.",
        hint: "One technical thing and one working habit. Tie them to the posting's day-to-day work." },
      { q: "How do you ask for help when you are stuck?", why: "They are checking you will not sit silent for two days.",
        hint: "Say what you try first, how long you give it, and what you bring when you ask: what you tried and what you saw." },
    ]
    : [
      { q: "What would you do in your first month here?", why: "They want to hear you plan before you build.",
        hint: "Read the code and the schematics, reproduce one known bug or test, then take one small ticket end to end." },
      { q: "How do you handle a deadline you cannot meet?", why: "Firmware and validation work slips; they want early warning, not silence.",
        hint: "Say you raise it early with the part that is at risk and a proposal, not just the problem." },
    ];

  const closing: PrepItem[] = [
    { q: `What questions do you have for us about the ${job.title} role?`, why: "Not having one reads as not interested.",
      hint: `Ask what the first month looks like, or which part of ${job.company}'s work this role supports.` },
  ];

  return [
    { title: "Technical, from this posting", items: technical },
    ...(gaps.length ? [{ title: "The gaps they will ask about", items: gaps }] : []),
    { title: intern ? "Internship questions" : "Role questions", items: role },
    { title: "Behavioural", items: BEHAVIOURAL },
    { title: "Your turn to ask", items: closing },
  ];
}
