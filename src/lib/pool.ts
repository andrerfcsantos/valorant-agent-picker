import { getAllAgents } from "@/data/agents";
import type { Agent } from "@/data/agents";

/**
 * The agents a roll picks from: the selected ones, or every agent when the
 * selection names none on the roster. That covers an empty selection and
 * also a saved or shared one from before an agent was renamed or removed,
 * so a pool is never empty.
 */
export function poolFor(selected: ReadonlySet<string>): Agent[] {
  const all = getAllAgents();
  const pool = all.filter((agent) => selected.has(agent.key));
  return pool.length > 0 ? pool : all;
}
