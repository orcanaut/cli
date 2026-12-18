---
"@orcanaut/cli": patch
---

Project settings v2 have no shares left: the calibration band (`packs.calibration.min`/`max`) and the difficulty mix
(`packs.difficulty`, adding up to 100) are in percent. The
bundled settings schema and the settings reference show the unit; the API refuses a share there with the percent named.
