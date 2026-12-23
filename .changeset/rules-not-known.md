---
"@orcanaut/cli": patch
---

`orcanaut report`: a version without its own rule list marks its rules `[not known]` and never calls them "same". A rule's text that comes from the previous version's list says so: "(from v3's rule list)". One run reads "(1 run)", not "(1 runs)".
