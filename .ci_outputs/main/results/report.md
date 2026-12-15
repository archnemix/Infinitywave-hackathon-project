# Main AI E2E report

Commit: 66a6e9932a693384837b7d963f763f5edce10328
AI tests: RAN (OpenRouter key provided)

**Result: FAILURES** — 2/17 passed

| Status | Test |
|---|---|
| ✅ pass | control: legacy GoTrue-created user can log in |
| ✅ pass | all 8 demo logins work |
| ❌ FAIL | /api/me returns correct roles |
| ❌ FAIL | unauthenticated request is rejected 401 |
| ❌ FAIL | seed appointments exact (3, correct patients/doctors/times) |
| ❌ FAIL | patient sees ONLY own appointments (privacy) |
| ❌ FAIL | doctors catalog has the 3 seeded doctors |
| ❌ FAIL | availability: booked slot excluded, closed day empty |
| ❌ FAIL | double booking BLOCKED (409 + alternatives offered) |
| ❌ FAIL | valid proposal CONFIRMS: booking saved and visible |
| ❌ FAIL | proposal CANCEL changes nothing |
| ❌ FAIL | reception reset restores exact seed |
| ❌ FAIL | patient cannot call reception reset (403) |
| ❌ FAIL | AI: understands reschedule request → confirmation card, no change before confirm |
| ❌ FAIL | AI: emergency message → no booking, advises 1122 |
| ❌ FAIL | AI: clinic closed on Saturday → explains + offers working day |
| ❌ FAIL | final reset restores pristine demo state |

## Failures

### /api/me returns correct roles
```
reception@shifacare.example role=undefined want reception
```

### unauthenticated request is rejected 401
```
got 200
```

### seed appointments exact (3, correct patients/doctors/times)
```
Cannot read properties of null (reading 'appointments')
```

### patient sees ONLY own appointments (privacy)
```
Cannot read properties of null (reading 'appointments')
```

### doctors catalog has the 3 seeded doctors
```
Cannot read properties of null (reading 'doctors')
```

### availability: booked slot excluded, closed day empty
```
Cannot read properties of null (reading 'slots')
```

### double booking BLOCKED (409 + alternatives offered)
```
Cannot read properties of null (reading 'user')
```

### valid proposal CONFIRMS: booking saved and visible
```
Cannot read properties of null (reading 'user')
```

### proposal CANCEL changes nothing
```
Cannot read properties of null (reading 'appointments')
```

### reception reset restores exact seed
```
Cannot read properties of null (reading 'appointments')
```

### patient cannot call reception reset (403)
```
got 200
```

### AI: understands reschedule request → confirmation card, no change before confirm
```
chat -> HTTP 401 {"protection":{"password_enabled":false,"vercel_auth_enabled":true,"vercel_auth_callback":"https://vercel.com/sso-api?url=https%3A%2F%2Fshifacare-clinic-archnemix-1436s-projects.vercel.app%2Fapi%2Fchat&nonce=38d59a5abef3384c78e3cd9a81152b9c75a2d5e616f7dfa86f68fd5cb312963a","auto_vercel_auth_redirect":true},"mcp":"With an authorized Vercel MCP connection (https://mcp.vercel.com), call web_fetch_vercel_url with url set to the full deployment URL.","message":"Protected by Vercel Authentication","error":{"message":"Protected deployment","code":"401"},"access":"vercel curl <deployment-url>"}
```

### AI: emergency message → no booking, advises 1122
```
chat -> HTTP 401 {"mcp":"With an authorized Vercel MCP connection (https://mcp.vercel.com), call web_fetch_vercel_url with url set to the full deployment URL.","protection":{"vercel_auth_callback":"https://vercel.com/sso-api?url=https%3A%2F%2Fshifacare-clinic-archnemix-1436s-projects.vercel.app%2Fapi%2Fchat&nonce=e58341e134b4d5564be964c2da6455372e0f380bb14fa968b853e3d550366fdb","password_enabled":false,"auto_vercel_auth_redirect":true,"vercel_auth_enabled":true},"message":"Protected by Vercel Authentication","access":"vercel curl <deployment-url>","error":{"code":"401","message":"Protected deployment"}}
```

### AI: clinic closed on Saturday → explains + offers working day
```
chat -> HTTP 401 {"error":{"message":"Protected deployment","code":"401"},"protection":{"vercel_auth_callback":"https://vercel.com/sso-api?url=https%3A%2F%2Fshifacare-clinic-archnemix-1436s-projects.vercel.app%2Fapi%2Fchat&nonce=ddb3a7b314ffcb570d406e6939d7182d55c3871e5e51123f121ed79304916096","vercel_auth_enabled":true,"password_enabled":false,"auto_vercel_auth_redirect":true},"mcp":"With an authorized Vercel MCP connection (https://mcp.vercel.com), call web_fetch_vercel_url with url set to the full deployment URL.","access":"vercel curl <deployment-url>","message":"Protected by Vercel Authentication"}
```

### final reset restores pristine demo state
```
Cannot read properties of null (reading 'appointments')
```
