import { getSavedMeals } from "../api";

/**
 * Lists the meals the user has saved in Caaals to log again, each with its
 * name, its foods and its calories.
 */
export default async function listSavedMeals() {
  const meals = await getSavedMeals();
  return {
    saved_meals: meals.map((meal) => ({
      name: meal.name,
      calories: Math.round(meal.totalCalories),
      foods: meal.items.map((item) => item.food.name),
    })),
  };
}
