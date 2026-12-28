# Agent Skills conformance cases

`cases.ts` holds the cases our static lint is checked against. The specification
(<https://agentskills.io/specification>) is the source of truth.

Cases with `from` are derived from `skills-ref/tests` of
[agentskills/agentskills](https://github.com/agentskills/agentskills) at commit
`83021e2be457a9b6679148719c1f6074f0ad975e`, licensed under the Apache License 2.0 ([LICENSE](LICENSE)).
Changes: rewritten from Python to data, with our lint's codes as the expected result. The other cases are ours,
from the text of the specification.

`skillsRef` stands only where the reference validator decides otherwise than the specification.

Left out, because an upload has no such state: `test_nonexistent_path`, `test_not_a_directory`.
`test_find_skill_md_returns_none_when_missing` is the same case as `test_missing_skill_md`, and
`test_prompt.py` tests a function we do not have.

This is a copy: Orcanaut Cloud runs the same cases on its own lint. Change both together.
