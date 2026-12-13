// Prints the exact prompt the layout model gets for the recipe list, using the mock recipes.
// No API call. Run: npm run prompt
import {layoutPrompt} from '../server/layout/prompt.mjs';
import {recipesData} from '../server/screens.mjs';
import {suggestRecipes} from '../server/recipes-mock.mjs';
import fs from 'fs';

process.env.MOCK_DELAY = '0';
const vision = JSON.parse(fs.readFileSync(new URL('../fixtures/vision-response.json', import.meta.url), 'utf8'));
const items = vision.items.filter(i => i.confidence >= 0.4);
const data = recipesData(await suggestRecipes(items), items.length);
const {system, user} = layoutPrompt({
  screen: 'recipes',
  purpose: 'Show recipes the user can cook with what they have, so they can pick one. Each needs a way to open it. Also offer a way back to edit the ingredient list.',
  actions: {select_recipe: ['recipeId'], edit_inventory: []},
  data,
});
console.log('===== SYSTEM =====\n' + system + '\n\n===== USER =====\n' + user);
