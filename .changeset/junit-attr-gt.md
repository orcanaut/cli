---
"@orcanaut/cli": patch
---

`pack validate` reads a node --test JUnit report whose failure message holds ">" (written unescaped into an attribute): before, test cases merged and check V4 refused a correct rule-broken answer with "other tests fail too".
