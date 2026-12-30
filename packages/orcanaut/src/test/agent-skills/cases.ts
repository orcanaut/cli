// Cases of the Agent Skills specification. Those with `from` are derived from skills-ref/tests of
// github.com/agentskills/agentskills (Apache License 2.0, see LICENSE and README.md here), rewritten as data.

export interface SpecCase {
  id: string;
  /** The test of skills-ref the case comes from. */
  from?: string;
  /** The skill's folder. */
  folder: string;
  /** Files in the folder; SKILL.md may be missing. */
  files: Record<string, string>;
  /** Codes of the errors, none for a valid skill. */
  errors: string[];
  /** Codes of the warnings: our advice beyond the specification, and a simple value in metadata without quotes. */
  warnings?: string[];
  /** What skills-ref says, where it differs from the specification. */
  skillsRef?: "accepts" | "rejects";
}

const skill = (fields: string, body = "Body\n") => ({ "SKILL.md": `---\n${fields}\n---\n${body}` });
/** A skill `my-skill` that is valid but for the given fields. */
const withFields = (fields: string) => ({ folder: "my-skill", files: skill(`name: my-skill\ndescription: Converts lists\n${fields}`) });
/** A valid skill `my-skill` with a text. */
const withBody = (body: string) => ({ folder: "my-skill", files: skill("name: my-skill\ndescription: Converts lists", body) });
/** A skill in a folder of the same name. */
const named = (name: string) => ({ folder: name, files: skill(`name: ${name}\ndescription: Converts lists`) });
const described = (description: string) => ({ folder: "my-skill", files: skill(`name: my-skill\ndescription: ${description}`) });

export const SPEC_CASES: SpecCase[] = [
  // ---- derived from skills-ref/tests/test_validator.py
  { id: "valid skill", from: "test_valid_skill", folder: "my-skill", files: skill("name: my-skill\ndescription: A test skill", "# My Skill\n"), errors: [] },
  { id: "no SKILL.md", from: "test_missing_skill_md", folder: "my-skill", files: {}, errors: ["missing_skill_md"] },
  { id: "uppercase name", from: "test_invalid_name_uppercase", ...named("MySkill"), errors: ["invalid_name"] },
  { id: "name of 70 characters", from: "test_name_too_long", ...named("a".repeat(70)), errors: ["invalid_name"] },
  { id: "name starts with a hyphen", from: "test_name_leading_hyphen", ...named("-my-skill"), errors: ["invalid_name"] },
  { id: "two hyphens in a row", from: "test_name_consecutive_hyphens", ...named("my--skill"), errors: ["invalid_name"] },
  { id: "underscore in the name", from: "test_name_invalid_characters", ...named("my_skill"), errors: ["invalid_name"] },
  { id: "name differs from the folder", from: "test_name_directory_mismatch", folder: "wrong-name", files: skill("name: correct-name\ndescription: A test skill"), errors: ["folder_mismatch"] },
  // the specification lists fields and does not forbid others
  { id: "a field of a client", from: "test_unexpected_fields", ...withFields("unknown_field: should not be here"), errors: [], skillsRef: "rejects" },
  { id: "license and metadata", from: "test_valid_with_all_fields", ...withFields("license: MIT\nmetadata:\n  author: Test"), errors: [] },
  { id: "allowed-tools", from: "test_allowed_tools_accepted", ...withFields("allowed-tools: Bash(jq:*) Bash(git:*)"), errors: [] },
  // the specification names the characters: a-z, 0-9 and the hyphen
  { id: "Chinese name", from: "test_i18n_chinese_name", ...named("技能"), errors: ["invalid_name"], skillsRef: "accepts" },
  { id: "Russian name with a hyphen", from: "test_i18n_russian_name_with_hyphens", ...named("мой-навык"), errors: ["invalid_name"], skillsRef: "accepts" },
  { id: "Russian name", from: "test_i18n_russian_lowercase_valid", ...named("навык"), errors: ["invalid_name"], skillsRef: "accepts" },
  { id: "Russian uppercase name", from: "test_i18n_russian_uppercase_rejected", ...named("НАВЫК"), errors: ["invalid_name"] },
  { id: "description of 1100 characters", from: "test_description_too_long", ...described("x".repeat(1100)), errors: ["invalid_description"] },
  { id: "compatibility", from: "test_valid_compatibility", ...withFields("compatibility: Requires Python 3.11+"), errors: [] },
  { id: "compatibility of 550 characters", from: "test_compatibility_too_long", ...withFields(`compatibility: ${"x".repeat(550)}`), errors: ["invalid_compatibility"] },
  { id: "accent written as two characters", from: "test_nfkc_normalization", folder: "caf\u00e9", files: skill("name: cafe\u0301\ndescription: A test skill"), errors: ["invalid_name"], skillsRef: "accepts" },

  // ---- derived from skills-ref/tests/test_parser.py
  { id: "valid frontmatter with a body", from: "test_valid_frontmatter", folder: "my-skill", files: skill("name: my-skill\ndescription: A test skill", "# My Skill\n\nInstructions here.\n"), errors: [] },
  { id: "no frontmatter", from: "test_missing_frontmatter", folder: "my-skill", files: { "SKILL.md": "# No frontmatter here" }, errors: ["invalid_frontmatter"] },
  { id: "frontmatter not closed", from: "test_unclosed_frontmatter", folder: "my-skill", files: { "SKILL.md": "---\nname: my-skill\ndescription: A test skill\n" }, errors: ["invalid_frontmatter"] },
  { id: "invalid YAML", from: "test_invalid_yaml", folder: "my-skill", files: skill("name: [invalid\ndescription: broken"), errors: ["invalid_frontmatter"] },
  { id: "frontmatter is a list", from: "test_non_dict_frontmatter", folder: "my-skill", files: skill("- just\n- a\n- list"), errors: ["invalid_frontmatter"] },
  { id: "license", from: "test_read_valid_skill", ...withFields("license: MIT"), errors: [] },
  // metadata maps strings to strings and 1.0 without quotes is a number; we only warn about a simple value
  { id: "a number in metadata", from: "test_read_with_metadata", ...withFields("metadata:\n  author: Test Author\n  version: 1.0"), errors: [], warnings: ["metadata_not_text"] },
  { id: "no name", from: "test_missing_name", folder: "my-skill", files: skill("description: A test skill"), errors: ["invalid_name"] },
  { id: "no description", from: "test_missing_description", folder: "my-skill", files: skill("name: my-skill"), errors: ["invalid_description"] },
  { id: "SKILL.md and skill.md", from: "test_find_skill_md_prefers_uppercase", folder: "my-skill", files: { ...skill("name: my-skill\ndescription: Converts lists"), "skill.md": "lowercase" }, errors: [] },
  { id: "only skill.md", from: "test_find_skill_md_accepts_lowercase, test_read_properties_with_lowercase_skill_md", folder: "my-skill", files: { "skill.md": skill("name: my-skill\ndescription: Converts lists")["SKILL.md"] }, errors: ["missing_skill_md"], skillsRef: "accepts" },

  // ---- ours, from the text of the specification
  { id: "minimal example, no body", folder: "skill-name", files: skill("name: skill-name\ndescription: A description of what this skill does and when to use it.", ""), errors: [] },
  { id: "example with optional fields", folder: "pdf-processing", files: skill('name: pdf-processing\ndescription: Extract PDF text, fill forms, merge files. Use when handling PDFs.\nlicense: Apache-2.0\nmetadata:\n  author: example-org\n  version: "1.0"'), errors: [] },
  { id: "name of 1 character", ...named("a"), errors: [] },
  { id: "name of 64 characters", ...named("a".repeat(64)), errors: [] },
  { id: "name of 65 characters", ...named("a".repeat(65)), errors: ["invalid_name"] },
  { id: "name with digits", ...named("3d-tools-2"), errors: [] },
  { id: "name ends with a hyphen", ...named("pdf-"), errors: ["invalid_name"] },
  { id: "empty name", folder: "my-skill", files: skill('name: ""\ndescription: Converts lists'), errors: ["invalid_name"] },
  { id: "spaces around the name", folder: "my-skill", files: skill('name: " my-skill "\ndescription: Converts lists'), errors: ["invalid_name"], skillsRef: "accepts" },
  { id: "description of 1024 characters", ...described("🙂".repeat(1024)), errors: [] },
  { id: "description of 1025 characters", ...described("🙂".repeat(1025)), errors: ["invalid_description"] },
  { id: "empty description", ...described('""'), errors: ["invalid_description"] },
  { id: "description of spaces", ...described('"  "'), errors: ["invalid_description"] },
  { id: "three hyphens inside the description", ...described("Converts lists --- and tables"), errors: [] },
  { id: "compatibility of 500 characters", ...withFields(`compatibility: ${"x".repeat(500)}`), errors: [] },
  { id: "compatibility of 501 characters", ...withFields(`compatibility: ${"x".repeat(501)}`), errors: ["invalid_compatibility"] },
  { id: "empty compatibility", ...withFields('compatibility: ""'), errors: ["invalid_compatibility"], skillsRef: "accepts" },
  { id: "compatibility of spaces", ...withFields('compatibility: "  "'), errors: [] },
  { id: "compatibility is a list", ...withFields("compatibility: [git, docker]"), errors: ["invalid_compatibility"] },
  { id: "license with a file", ...withFields("license: Proprietary. LICENSE.txt has complete terms"), errors: [] },
  { id: "license is a mapping", ...withFields("license:\n  name: MIT"), errors: ["invalid_license"], skillsRef: "accepts" },
  { id: "metadata is a string", ...withFields("metadata: example-org"), errors: ["invalid_metadata"], skillsRef: "accepts" },
  { id: "a boolean in metadata", ...withFields("metadata:\n  internal: true"), errors: [], warnings: ["metadata_not_text"] },
  { id: "an empty value in metadata", ...withFields("metadata:\n  author:"), errors: [], warnings: ["metadata_not_text"] },
  { id: "a date in metadata", ...withFields("metadata:\n  updated: 2026-12-28"), errors: [], warnings: ["metadata_not_text"] },
  { id: "values in quotes in metadata", ...withFields("metadata:\n  version: \"1.0\"\n  internal: 'true'\n  updated: \"2026-12-28\""), errors: [] },
  { id: "a list in metadata", ...withFields("metadata:\n  version: 1.0\n  tags:\n    - pdf"), errors: ["invalid_metadata"], skillsRef: "accepts" },
  { id: "metadata inside metadata", ...withFields("metadata:\n  author:\n    name: example-org"), errors: ["invalid_metadata"], skillsRef: "accepts" },
  { id: "allowed-tools of the specification", ...withFields("allowed-tools: Bash(git:*) Bash(jq:*) Read"), errors: [] },
  { id: "allowed-tools is a list", ...withFields("allowed-tools:\n  - Read\n  - Write"), errors: ["invalid_allowed_tools"], skillsRef: "accepts" },
  { id: "commas between tools", ...withFields("allowed-tools: Read, Write"), errors: [], warnings: ["comma_separated_tools"] },
  { id: "a comma inside a tool's pattern", ...withFields("allowed-tools: Bash(cut -d, -f1) Read"), errors: [] },
  { id: "files beyond the recommended folders", folder: "my-skill", files: { ...skill("name: my-skill\ndescription: Converts lists"), "examples/deep/one.txt": "x" }, errors: [] },
  { id: "501 lines", folder: "my-skill", files: skill("name: my-skill\ndescription: Converts lists", "a\n".repeat(497)), errors: [], warnings: ["too_many_lines"] },
  // ---- how Claude Code starts a skill: a warning, never an error
  { id: "not started by name", ...withFields("user-invocable: false"), errors: [], warnings: ["not_started_by_name"] },
  { id: "started only by name", ...withFields("disable-model-invocation: true"), errors: [], warnings: ["not_started_by_agent"] },
  { id: "started by nothing", ...withFields("user-invocable: \"no\"\ndisable-model-invocation: on"), errors: [], warnings: ["cannot_start"] },
  { id: "both ways open", ...withFields("user-invocable: true\ndisable-model-invocation: false"), errors: [] },
  { id: "a price Claude Code replaces", ...withBody("Costs $5 a month, or $6.\n"), errors: [], warnings: ["replaced_dollar"] },
  { id: "a sum in awk", ...withBody("```\nawk '{s+=$1}'\n```\n"), errors: [], warnings: ["replaced_dollar"] },
  { id: "dollars that stay", ...withBody("$1.50, $5,000, $5k, \\$1, ${1}, $HOME, awk '{print $1}'\n"), errors: [] },
  { id: "a skill that takes arguments", ...withBody("Fix $ARGUMENTS, first $1\n"), errors: [] },
  { id: "a skill with an argument hint", folder: "my-skill", files: skill("name: my-skill\ndescription: Converts lists\nargument-hint: <issue>", "Fix $1\n"), errors: [] },
];
