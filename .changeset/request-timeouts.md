---
"@orcanaut/cli": patch
---

A request to the API that gets no answer now ends instead of waiting for ever: a read after a minute, tried three times, and a write or upload after five minutes. A progress stream that shows no sign of life for a minute is opened again from the last event, for example after the computer slept.
