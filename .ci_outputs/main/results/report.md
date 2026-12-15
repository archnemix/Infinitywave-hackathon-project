# Main AI E2E report

Commit: a5eef47c9c38fa22ac3fbcc122a1ffae365b98f6
AI tests: SKIPPED (no OPENROUTER_API_KEY)

**Result: FAILURES** — 2/12 passed

| Status | Test |
|---|---|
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

### all 8 demo logins work
```
login reception@shifacare.example -> HTTP 500: {"code":500,"error_code":"unexpected_failure","msg":"Database error querying schema","error_id":"01a27865-a26b-7df5-9e49-732feaf8272d"}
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
