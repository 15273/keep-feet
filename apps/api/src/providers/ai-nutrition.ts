import { env } from "../config.js";
import { parseMealText, type FoodRow } from "../services/food-parse.js";

export type { FoodRow };

export type AiNutritionProvider = {
  parseMeal(
    text: string,
    foods: FoodRow[],
  ): Promise<ReturnType<typeof parseMealText>>;
};

/** Falls back to existing rule-based parser (MVP). */
export class RuleBasedAiNutritionProvider implements AiNutritionProvider {
  async parseMeal(text: string, foods: FoodRow[]) {
    return parseMealText(text, foods);
  }
}

export function getAiNutritionProvider(): AiNutritionProvider {
  // When FEATURE_AI_NUTRITION is on, still use rules until owner wires an LLM key.
  void env.features.aiNutrition;
  return new RuleBasedAiNutritionProvider();
}
