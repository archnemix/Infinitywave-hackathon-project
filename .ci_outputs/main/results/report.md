# Main AI E2E report

Commit: 2f5daa09b43f4b34b03fcd7399c3e719a4b5c6c2
AI tests: SKIPPED (no OPENROUTER_API_KEY)

**Result: FAILURES** — 2/13 passed

| Status | Test |
|---|---|
| ❌ FAIL | control: legacy GoTrue-created user can log in |
| ❌ FAIL | all 8 demo logins work |
| ❌ FAIL | /api/me returns correct roles |
| ✅ pass | unauthenticated request is rejected 401 |
| ❌ FAIL | seed appointments exact (3, correct patients/doctors/times) |
| ❌ FAIL | patient sees ONLY own appointments (privacy) |
| ❌ FAIL | doctors catalog has the 3 seeded doctors |
| ❌ FAIL | availability: booked slot excluded, closed day empty |
| ❌ FAIL | double booking BLOCKED (409 + alternatives offered) |
| ❌ FAIL | valid proposal CONFIRMS: booking saved and visible |
| ❌ FAIL | proposal CANCEL changes nothing |
| ❌ FAIL | reception reset restores exact seed |
| ✅ pass | patient cannot call reception reset (403) |

## Failures

### control: legacy GoTrue-created user can log in
```
login demo@triage.local -> HTTP 400: {"code":400,"error_code":"invalid_credentials","msg":"Invalid login credentials"}
```

### all 8 demo logins work
```
login reception@shifacare.example -> HTTP 400: {"code":400,"error_code":"invalid_credentials","msg":"Invalid login credentials"}
```

### /api/me returns correct roles
```
reception@shifacare.example -> 401
```

### seed appointments exact (3, correct patients/doctors/times)
```
reception -> 401
```

### patient sees ONLY own appointments (privacy)
```
Cannot read properties of undefined (reading 'length')
```

### doctors catalog has the 3 seeded doctors
```
got 401 {"error":{"code":"UNAUTHORIZED","message":"Please sign in to continue."}}
```

### availability: booked slot excluded, closed day empty
```
-> 401
```

### double booking BLOCKED (409 + alternatives offered)
```
Cannot read properties of undefined (reading 'id')
```

### valid proposal CONFIRMS: booking saved and visible
```
Cannot read properties of undefined (reading 'id')
```

### proposal CANCEL changes nothing
```
Cannot read properties of undefined (reading 'length')
```

### reception reset restores exact seed
```
reset -> 401
```
