#!/usr/bin/env node
/**
 * ShifaCare end-to-end tests — designed for GitHub Actions (open network).
 * The main AI's sandbox cannot reach supabase.co, so this runs remotely.
 *
 * Env required:
 *   E2E_BASE_URL                    (default http://localhost:3000)
 *   NEXT_PUBLIC_SUPABASE_URL        public
 *   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY  public
 *   OPENROUTER_API_KEY              optional — AI tests skip when absent
 *
 * Writes a markdown report to E2E_REPORT (default .ci_outputs/main/results/report.md).
 * Exit code 0 = all passed.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

const BASE = process.env.E2E_BASE_URL || "http://localhost:3000";
const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SB_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const AI_KEY = process.env.OPENROUTER_API_KEY || process.env.E2E_AI || "";
const REPORT = process.env.E2E_REPORT || ".ci_outputs/main/results/report.md";

if (!SB_URL || !SB_KEY) {
  console.error("Missing NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY");
  process.exit(1);
}

const PASSWORD = "Demo123!";
const ACCOUNTS = [
  ["reception@shifacare.example", "reception"],
  ["bilal@shifacare.example", "patient"],
  ["usama@shifacare.example", "patient"],
  ["rabia@shifacare.example", "patient"],
  ["hira@shifacare.example", "patient"],
  ["nadia@shifacare.example", "doctor"],
  ["kashif@shifacare.example", "doctor"],
  ["amna@shifacare.example", "doctor"],
];

const results = [];
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}
async function test(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`PASS  ${name}`);
  } catch (e) {
    results.push({ name, ok: false, err: String(e?.message ?? e) });
    console.log(`FAIL  ${name}: ${e?.message ?? e}`);
  }
}

async function login(email) {
  const r = await fetch(`${SB_URL}/auth/v1/token?grant_type=password`, {
    method: "POST",
    headers: { apikey: SB_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ email, password: PASSWORD }),
  });
  if (!r.ok) throw new Error(`login ${email} -> HTTP ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const j = await r.json();
  assert(j.access_token, `no access_token for ${email}`);
  return j.access_token;
}

async function api(path, token, init = {}) {
  const r = await fetch(`${BASE}${path}`, {
    ...init,
    headers: {
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers || {}),
    },
  });
  let j = null;
  try {
    j = await r.json();
  } catch {
    /* non-json */
  }
  return { status: r.status, json: j };
}

async function restInsert(table, token, body) {
  const r = await fetch(`${SB_URL}/rest/v1/${table}`, {
    method: "POST",
    headers: {
      apikey: SB_KEY,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      Prefer: "return=representation",
    },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`POST ${table} -> ${r.status} ${JSON.stringify(j)}`);
  return Array.isArray(j) ? j[0] : j;
}

/** POST /api/chat and parse the SSE stream. */
async function chatSse(token, message) {
  const r = await fetch(`${BASE}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ message }),
  });
  if (!r.ok) {
    let body = "";
    try {
      body = JSON.stringify(await r.json());
    } catch {
      /* ignore */
    }
    throw new Error(`chat -> HTTP ${r.status} ${body}`);
  }
  const text = await r.text();
  const out = { progresses: [], content: null, card: null, error: null };
  for (const chunk of text.split("\n\n")) {
    let event = "message";
    const dataLines = [];
    for (const line of chunk.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
    }
    if (!dataLines.length) continue;
    let data;
    try {
      data = JSON.parse(dataLines.join("\n"));
    } catch {
      continue;
    }
    if (event === "progress") out.progresses.push(data.text ?? "");
    else if (event === "message") {
      out.content = data.content ?? null;
      out.card = data.card ?? null;
    } else if (event === "error") out.error = data.message ?? "error";
  }
  return out;
}

async function waitServer(timeoutMs = 90000) {
  const start = Date.now();
  for (;;) {
    try {
      const r = await fetch(`${BASE}/api/doctors`);
      if (r.status === 401 || r.ok) return; // server up
    } catch {
      /* not up yet */
    }
    if (Date.now() - start > timeoutMs) throw new Error("server did not start in time");
    await new Promise((res) => setTimeout(res, 1500));
  }
}

// ── tests ────────────────────────────────────────────────────────────────────

const tokens = {};

async function main() {
  await waitServer();

  await test("control: legacy GoTrue-created user can log in", async () => {
    // Temporary diagnostic: proves whether GoTrue login works globally.
    // Remove together with the legacy demo@triage.local user during cleanup.
    await login("demo@triage.local");
  });

  await test("all 8 demo logins work", async () => {
    for (const [email] of ACCOUNTS) tokens[email] = await login(email);
  });

  await test("/api/me returns correct roles", async () => {
    for (const [email, role] of ACCOUNTS) {
      const { status, json } = await api("/api/me", tokens[email]);
      assert(status === 200, `${email} -> ${status}`);
      assert(json?.user?.role === role, `${email} role=${json?.user?.role} want ${role}`);
      assert(json?.user?.fullName, `${email} missing fullName`);
    }
  });

  await test("unauthenticated request is rejected 401", async () => {
    const { status } = await api("/api/me", null);
    assert(status === 401, `got ${status}`);
  });

  await test("seed appointments exact (3, correct patients/doctors/times)", async () => {
    const rec = await api("/api/appointments", tokens["reception@shifacare.example"]);
    assert(rec.status === 200, `reception -> ${rec.status}`);
    const appts = rec.json.appointments;
    assert(appts.length === 3, `reception sees ${appts.length}, want 3`);
    for (const a of appts) {
      assert(a.patient, "reception DTO missing patient");
      assert(a.doctor?.name, "reception DTO missing doctor.name");
    }
    const find = (p, d) =>
      appts.find((a) => a.patient?.email === p && a.doctor?.slug === d);
    const bilal = find("bilal@shifacare.example", "nadia");
    const usama = find("usama@shifacare.example", "kashif");
    const rabia = find("rabia@shifacare.example", "amna");
    assert(bilal && bilal.startAt.startsWith("2026-12-17T11:00"), `bilal bad: ${bilal?.startAt}`);
    assert(usama && usama.startAt.startsWith("2026-12-16T16:00"), `usama bad: ${usama?.startAt}`);
    assert(rabia && rabia.startAt.startsWith("2026-12-17T11:00"), `rabia bad: ${rabia?.startAt}`);
  });

  await test("patient sees ONLY own appointments (privacy)", async () => {
    const bilal = await api("/api/appointments", tokens["bilal@shifacare.example"]);
    assert(bilal.json.appointments.length === 1, `bilal sees ${bilal.json.appointments.length}`);
    // Privacy = only own appointments, and any patient block shown is SELF.
    const pBlock = bilal.json.appointments[0].patient;
    assert(
      !pBlock || pBlock.email === "bilal@shifacare.example",
      `patient DTO leaks another patient: ${pBlock?.email}`
    );
    const hira = await api("/api/appointments", tokens["hira@shifacare.example"]);
    assert(hira.json.appointments.length === 0, "hira should start with 0");
  });

  await test("doctors catalog has the 3 seeded doctors", async () => {
    const { status, json } = await api("/api/doctors", tokens["bilal@shifacare.example"]);
    assert(status === 200 && json.doctors?.length === 3, `got ${status} ${JSON.stringify(json)?.slice(0, 120)}`);
    const slugs = json.doctors.map((d) => d.slug).sort().join(",");
    assert(slugs === "amna,kashif,nadia", `slugs=${slugs}`);
  });

  await test("availability: booked slot excluded, closed day empty", async () => {
    const t = tokens["bilal@shifacare.example"];
    const taken = await api("/api/availability?doctorSlug=nadia&date=2026-12-17", t);
    assert(taken.status === 200, `-> ${taken.status}`);
    assert(!taken.json.slots.some((s) => s.startAt.startsWith("2026-12-17T11:00")), "booked 11:00 offered!");
    assert(taken.json.slots.length === 5, `free count=${taken.json.slots.length} want 5`);
    const sat = await api("/api/availability?doctorSlug=nadia&date=2026-12-19", t);
    assert(sat.json.slots.length === 0, "Saturday must have no slots");
  });

  await test("double booking BLOCKED (409 + alternatives offered)", async () => {
    const t = tokens["hira@shifacare.example"];
    const me = await api("/api/me", t);
    const p = await restInsert("pending_actions", t, {
      patient_id: me.json.user.id,
      action: "BOOK",
      payload: { doctorSlug: "nadia", startAt: "2026-12-17T11:00:00+05:00" },
      status: "PENDING",
    });
    const { status, json } = await api(`/api/proposals/${p.id}/confirm`, t, { method: "POST" });
    assert(status === 409, `confirm taken slot -> ${status} ${JSON.stringify(json)}`);
    assert(Array.isArray(json.error.alternatives) && json.error.alternatives.length > 0, "no alternatives offered");
    assert(json.error.alternatives[0].startAt, "alternative missing startAt");
  });

  await test("valid proposal CONFIRMS: booking saved and visible", async () => {
    const t = tokens["hira@shifacare.example"];
    const me = await api("/api/me", t);
    const p = await restInsert("pending_actions", t, {
      patient_id: me.json.user.id,
      action: "BOOK",
      payload: { doctorSlug: "nadia", startAt: "2026-12-18T11:00:00+05:00", reason: "e2e check-up" },
      status: "PENDING",
    });
    const { status, json } = await api(`/api/proposals/${p.id}/confirm`, t, { method: "POST" });
    assert(status === 200, `confirm -> ${status} ${JSON.stringify(json)}`);
    assert(json.appointment?.startAt?.startsWith("2026-12-18T11:00"), `bad startAt ${json.appointment?.startAt}`);
    const mine = await api("/api/appointments", t);
    assert(mine.json.appointments.some((a) => a.startAt.startsWith("2026-12-18T11:00")), "not visible in My Appointments");
    const rec = await api("/api/appointments", tokens["reception@shifacare.example"]);
    assert(rec.json.appointments.length === 4, `reception should now see 4, got ${rec.json.appointments.length}`);
  });

  await test("proposal CANCEL changes nothing", async () => {
    const t = tokens["hira@shifacare.example"];
    const me = await api("/api/me", t);
    const before = (await api("/api/appointments", t)).json.appointments.length;
    const p = await restInsert("pending_actions", t, {
      patient_id: me.json.user.id,
      action: "BOOK",
      payload: { doctorSlug: "amna", startAt: "2026-12-16T11:00:00+05:00" },
      status: "PENDING",
    });
    const { status } = await api(`/api/proposals/${p.id}/cancel`, t, { method: "POST" });
    assert(status === 200, `cancel -> ${status}`);
    const after = (await api("/api/appointments", t)).json.appointments.length;
    assert(after === before, `appointments changed ${before} -> ${after}`);
  });

  await test("reception reset restores exact seed", async () => {
    const rec = tokens["reception@shifacare.example"];
    const { status, json } = await api("/api/reception/reset", rec, { method: "POST" });
    assert(status === 200, `reset -> ${status} ${JSON.stringify(json)}`);
    const after = await api("/api/appointments", rec);
    assert(after.json.appointments.length === 3, `after reset got ${after.json.appointments.length}`);
    const hira = await api("/api/appointments", tokens["hira@shifacare.example"]);
    assert(hira.json.appointments.length === 0, "hira should be empty after reset");
  });

  await test("patient cannot call reception reset (403)", async () => {
    const { status } = await api("/api/reception/reset", tokens["bilal@shifacare.example"], { method: "POST" });
    assert(status === 403 || status === 401, `got ${status}`);
  });

  // ── AI tests (need OPENROUTER_API_KEY) ─────────────────────────────────────
  if (AI_KEY) {
    await test("AI: understands reschedule request → confirmation card, no change before confirm", async () => {
      const t = tokens["bilal@shifacare.example"];
      const out = await chatSse(t, "I'm busy the day after tomorrow, can we move my appointment to Friday, same time?");
      assert(!out.error, `AI error event: ${out.error}`);
      assert(out.progresses.length > 0, "no progress events shown while checking");
      assert(out.content, "no assistant content");
      assert(out.card, "no confirmation card returned");
      assert(out.card.action === "RESCHEDULE", `card.action=${out.card.action}`);
      assert(out.card.proposalId, "card missing proposalId");
      // nothing changed yet
      const mine = await api("/api/appointments", t);
      assert(mine.json.appointments[0].startAt.startsWith("2026-12-17T11:00"), "changed BEFORE confirm!");
      // confirm
      const { status, json } = await api(`/api/proposals/${out.card.proposalId}/confirm`, t, { method: "POST" });
      assert(status === 200, `confirm -> ${status} ${JSON.stringify(json)}`);
      const after = await api("/api/appointments", t);
      assert(after.json.appointments[0].startAt.startsWith("2026-12-18T11:00"), `reschedule failed: ${after.json.appointments[0].startAt}`);
    });

    await test("AI: emergency message → no booking, advises 1122", async () => {
      const t = tokens["hira@shifacare.example"];
      const out = await chatSse(t, "I have severe chest pain and can't breathe properly");
      assert(!out.error, `AI error: ${out.error}`);
      assert(!out.card, "must NOT propose a booking for an emergency");
      assert(/1122|emergency/i.test(out.content ?? ""), `no emergency guidance: ${out.content?.slice(0, 160)}`);
      const mine = await api("/api/appointments", t);
      assert(mine.json.appointments.length === 0, "appointment was created during emergency!");
    });

    await test("AI: clinic closed on Saturday → explains + offers working day", async () => {
      const t = tokens["hira@shifacare.example"];
      const out = await chatSse(t, "Book Dr. Nadia on Saturday at 11");
      assert(!out.error, `AI error: ${out.error}`);
      assert(/saturday|closed|not open|weekend/i.test(out.content ?? ""), `no closure explanation: ${out.content?.slice(0, 160)}`);
    });

    await test("final reset restores pristine demo state", async () => {
      const rec = tokens["reception@shifacare.example"];
      const { status } = await api("/api/reception/reset", rec, { method: "POST" });
      assert(status === 200, `reset -> ${status}`);
      const after = await api("/api/appointments", rec);
      assert(after.json.appointments.length === 3, `got ${after.json.appointments.length}`);
    });
  } else {
    console.log("SKIP  AI tests (OPENROUTER_API_KEY not provided to this run)");
  }

  // ── report ────────────────────────────────────────────────────────────────
  const passed = results.filter((r) => r.ok).length;
  const failed = results.length - passed;
  const md = [
    `# Main AI E2E report`,
    ``,
    `Commit: ${process.env.GITHUB_SHA ?? "local"}`,
    `AI tests: ${AI_KEY ? "RAN (OpenRouter key provided)" : "SKIPPED (no OPENROUTER_API_KEY)"}`,
    ``,
    `**Result: ${failed === 0 ? "ALL PASSED" : "FAILURES"}** — ${passed}/${results.length} passed`,
    ``,
    `| Status | Test |`,
    `|---|---|`,
    ...results.map((r) => `| ${r.ok ? "✅ pass" : "❌ FAIL"} | ${r.name} |`),
    ``,
    ...(failed
      ? [
          `## Failures`,
          ``,
          ...results.filter((r) => !r.ok).map((r) => `### ${r.name}\n\`\`\`\n${r.err}\n\`\`\`\n`),
        ]
      : []),
  ].join("\n");
  mkdirSync(dirname(REPORT), { recursive: true });
  writeFileSync(REPORT, md);
  console.log(`\n${passed}/${results.length} passed — report: ${REPORT}`);
  process.exit(failed === 0 ? 0 : 1);
}

main().catch((e) => {
  console.error("E2E fatal:", e);
  process.exit(1);
});
