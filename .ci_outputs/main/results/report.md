# Main AI E2E report

Commit: f37c6ec67f9dc5cddefb19c468a4a4ee45756cc0
AI tests: SKIPPED (no OPENROUTER_API_KEY)

**Result: ALL PASSED** — 13/13 passed

| Status | Test |
|---|---|
| ✅ pass | control: legacy GoTrue-created user can log in |
| ✅ pass | all 8 demo logins work |
| ✅ pass | /api/me returns correct roles |
| ✅ pass | unauthenticated request is rejected 401 |
| ✅ pass | seed appointments exact (3, correct patients/doctors/times) |
| ✅ pass | patient sees ONLY own appointments (privacy) |
| ✅ pass | doctors catalog has the 3 seeded doctors |
| ✅ pass | availability: booked slot excluded, closed day empty |
| ✅ pass | double booking BLOCKED (409 + alternatives offered) |
| ✅ pass | valid proposal CONFIRMS: booking saved and visible |
| ✅ pass | proposal CANCEL changes nothing |
| ✅ pass | reception reset restores exact seed |
| ✅ pass | patient cannot call reception reset (403) |
