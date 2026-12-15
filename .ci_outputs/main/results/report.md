# Main AI E2E report

Commit: 4e8d34adeb9b0962ac24de711c7b19d112eff1ed
AI tests: SKIPPED (no OPENROUTER_API_KEY)

**Result: FAILURES** — 12/13 passed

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
| ❌ FAIL | reception reset restores exact seed |
| ✅ pass | patient cannot call reception reset (403) |

## Failures

### reception reset restores exact seed
```
reset -> 503 {"error":{"code":"DB_ERROR","message":"The clinic database is busy. Please try again in a moment. :: 21000 | DELETE requires a WHERE clause"}}
```
