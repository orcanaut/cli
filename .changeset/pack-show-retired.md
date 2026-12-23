---
"@orcanaut/cli": patch
---

`pack show`: a pack written with retired, changed or unknown generation instructions now gives the command that writes it again (`orcanaut pack instructions <name> --kind <kind>`, then `orcanaut pack push`). Nothing is written again or spent by itself.
