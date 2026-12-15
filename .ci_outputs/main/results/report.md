# Main AI E2E report

Commit: 4b8ef2a3f0d5e972fb384d311cdcb875d0190891
AI tests: SKIPPED (no OPENROUTER_API_KEY)

**Result: FAILURES** — 10/13 passed

| Status | Test |
|---|---|
| ✅ pass | control: legacy GoTrue-created user can log in |
| ✅ pass | all 8 demo logins work |
| ✅ pass | /api/me returns correct roles |
| ✅ pass | unauthenticated request is rejected 401 |
| ❌ FAIL | seed appointments exact (3, correct patients/doctors/times) |
| ❌ FAIL | patient sees ONLY own appointments (privacy) |
| ✅ pass | doctors catalog has the 3 seeded doctors |
| ✅ pass | availability: booked slot excluded, closed day empty |
| ✅ pass | double booking BLOCKED (409 + alternatives offered) |
| ❌ FAIL | valid proposal CONFIRMS: booking saved and visible |
| ✅ pass | proposal CANCEL changes nothing |
| ✅ pass | reception reset restores exact seed |
| ✅ pass | patient cannot call reception reset (403) |

## Failures

### seed appointments exact (3, correct patients/doctors/times)
```
reception sees 4, want 3
```

### patient sees ONLY own appointments (privacy)
```
hira should start with 0
```

### valid proposal CONFIRMS: booking saved and visible
```
confirm -> 409 {"error":{"code":"SLOT_TAKEN","message":"That slot has just been taken by someone else. The next free times with Dr. Nadia Rehman are available below.","alternatives":[{"startAt":"2026-12-18T10:00:00+05:00","label":"Fri 18 Dec 2026, 10:00","doctorSlug":"nadia","doctorName":"Dr. Nadia Rehman"},{"startAt":"2026-12-18T10:30:00+05:00","label":"Fri 18 Dec 2026, 10:30","doctorSlug":"nadia","doctorName":"Dr. Nadia Rehman"},{"startAt":"2026-12-18T11:30:00+05:00","label":"Fri 18 Dec 2026, 11:30","doctorSlug":"nadia","doctorName":"Dr. Nadia Rehman"}]}}
```
