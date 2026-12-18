---
"@orcanaut/cli": patch
---

Project settings v2 have no shares left: the calibration band (`packs.calibration.min`/`max`), the difficulty mix
(`packs.difficulty`, adding up to 100) and a question's limits for a rate or a relative change are in percent. The
bundled settings schema and the settings reference show the unit; the API refuses a share there with the percent named.
