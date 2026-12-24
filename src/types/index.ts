import type { z } from "zod";
import type {
  fitnessSummarySchema,
  grocerySummarySchema,
  tripSummarySchema,
  wellnessSummarySchema,
} from "@/utils/agent-summary-schemas";

// The four tabs, in display order. Each ID is also the gateway's agentId.
export const AGENT_ORDER = ["travel", "grocery", "fitness", "wellness"] as const;

export type AgentId = (typeof AGENT_ORDER)[number];

export const agentTitles: Record<AgentId, string> = {
  travel: "Travel",
  grocery: "Grocery",
  fitness: "Fitness",
  wellness: "Wellness",
};

// Only the state fields the summaries display; the schemas are the contract.
export type TripState = z.infer<typeof tripSummarySchema>;

export type GroceryState = z.infer<typeof grocerySummarySchema>;

export type FitnessState = z.infer<typeof fitnessSummarySchema>;

export type WellnessState = z.infer<typeof wellnessSummarySchema>;
