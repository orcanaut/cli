// Long lists of rules by topic, as Orcanaut Cloud divides them: the topic of a rule is the API's, here it only says under which name the rule stands.

/** A list is divided only when it has more rules than this; a shorter one is easier to read as it is. */
const TOPICS_OVER = 20;
/** Where a rule without a topic stands in a list whose other rules have one. */
export const OTHER_TOPIC = "Other";
/** The rules of a list by topic, each topic where its first rule stands; undefined when the list is not divided. */
export function byTopic<R extends { topic?: string }>(rules: readonly R[]): { name: string; rules: R[] }[] | undefined {
  if (rules.length <= TOPICS_OVER || !rules.some((r) => r.topic)) return undefined;
  const out = new Map<string, R[]>();
  for (const r of rules) { const name = r.topic ?? OTHER_TOPIC, of = out.get(name); if (of) of.push(r); else out.set(name, [r]); }
  return [...out].map(([name, of]) => ({ name, rules: of }));
}
