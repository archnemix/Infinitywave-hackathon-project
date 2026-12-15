# Main AI E2E report

Commit: 3a3634f437e4b3e4627561b9171050a4cf20208e
AI tests: SKIPPED (no OPENROUTER_API_KEY)

**Result: FAILURES** — 11/13 passed

| Status | Test |
|---|---|
| ✅ pass | control: legacy GoTrue-created user can log in |
| ✅ pass | all 8 demo logins work |
| ✅ pass | /api/me returns correct roles |
| ✅ pass | unauthenticated request is rejected 401 |
| ✅ pass | seed appointments exact (3, correct patients/doctors/times) |
| ❌ FAIL | patient sees ONLY own appointments (privacy) |
| ✅ pass | doctors catalog has the 3 seeded doctors |
| ✅ pass | availability: booked slot excluded, closed day empty |
| ✅ pass | double booking BLOCKED (409 + alternatives offered) |
| ✅ pass | valid proposal CONFIRMS: booking saved and visible |
| ✅ pass | proposal CANCEL changes nothing |
| ❌ FAIL | reception reset restores exact seed |
| ✅ pass | patient cannot call reception reset (403) |

## Failures

### patient sees ONLY own appointments (privacy)
```
patient DTO must not include patient block
```

### reception reset restores exact seed
```
reset -> 503
```
