// The agent: turns each user action into A2UI messages. It only ever shows one screen, so moving
// on means deleting the current surface and creating the next. Surface ids must stay unique for
// the renderer's lifetime, so each new screen gets a fresh id.
import fs from 'fs';
import * as source from './recipes-mock.mjs';
import {inventoryScreen, recipesScreen, recipesData, surface, recipeDetailScreen, cookingScreen, cookingState, doneScreen} from './screens.mjs';
import {generateLayout, uiSource} from './layout/source.mjs';
import {validateComponents} from './validate.mjs';

// What the recipe list screen is for, and what it may do, as told to the layout model.
const RECIPES_LAYOUT = {
  screen: 'recipes',
  purpose: 'Show recipes the user can cook with what they have, so they can pick one. Each needs a way to open it. Also offer a way back to edit the ingredient list.',
  actions: {select_recipe: ['recipeId'], edit_inventory: []},
};

const vision = JSON.parse(fs.readFileSync(new URL('../fixtures/vision-response.json', import.meta.url), 'utf8'));
const msg = body => ({version: '1.0', ...body});

export function createSession() {
  let counter = 0, current = null;
  const state = {inventory: null, recipes: []};
  const show = (kind, build) => {
    const id = `${kind}-${++counter}`;
    const out = [...(current ? [msg({deleteSurface: {surfaceId: current}})] : []), ...build(id)];
    current = id;
    return out;
  };
  const notes = [];
  // The recipe list is the one screen whose layout can be generated. The agent always decides
  // the data; the layout comes from the model when UI_SOURCE allows it, and only if it passes
  // validation. Otherwise the hand-written template is used.
  async function recipesSurface(id) {
    const count = available().length;
    if (!state.recipes.length || uiSource() === 'templates') return recipesScreen(id, state.recipes, count);
    const data = recipesData(state.recipes, count);
    let layout;
    try { layout = await generateLayout({...RECIPES_LAYOUT, data}); }
    catch (e) { notes.push(`Layout generation failed: ${e.message}. Used the template.`); }
    if (!layout) return recipesScreen(id, state.recipes, count);
    const check = validateComponents(layout.components, data, RECIPES_LAYOUT.actions);
    if (!check.ok) {
      notes.push(`Rejected generated layout (${layout.label}):`, ...check.errors.map(e => `  ✗ ${e}`), 'Used the template instead.');
      return recipesScreen(id, state.recipes, count);
    }
    notes.push(`Generated layout (${layout.label}): ${layout.rationale ?? ''}`, ...check.warnings.map(w => `  ! ${w}`));
    return surface(id, layout.components, data);
  }
  const showAsync = async (kind, build) => {
    const id = `${kind}-${counter + 1}`;
    const out = await build(id);
    return show(kind, () => out);
  };

  const available = () => [...state.inventory.unsure, ...state.inventory.items].filter(i => i.included);

  async function handle(action, dataModel) {
    notes.length = 0;
    const data = dataModel?.surfaces?.[action.surfaceId] ?? {};
    switch (action.name) {
      case 'start':
        return show('inventory', id => inventoryScreen(id, vision.items));

      case 'add_item': {
        const name = String(action.context?.name ?? '').trim();
        if (!name) return [];
        return [
          msg({updateDataModel: {surfaceId: action.surfaceId, path: '/items',
            value: [...(data.items ?? []), {name, quantity: 'added by you', confidence: 1, included: true}]}}),
          msg({updateDataModel: {surfaceId: action.surfaceId, path: '/newItem', value: ''}}),
        ];
      }

      case 'find_recipes': {
        state.inventory = {unsure: data.unsure ?? [], items: data.items ?? []};
        state.recipes = await source.suggestRecipes(available());
        return showAsync('recipes', recipesSurface);
      }

      case 'select_recipe':
      case 'exit_cooking': {
        const recipe = await source.getRecipe(action.context?.recipeId);
        if (!recipe) return [];
        const used = state.recipes.find(r => r.id === recipe.id)?.used ?? recipe.requires;
        return show('recipe', id => recipeDetailScreen(id, recipe, used));
      }

      case 'start_cooking': {
        state.cooking = await source.getRecipe(action.context?.recipeId);
        if (!state.cooking) return [];
        return show('cook', id => cookingScreen(id, state.cooking));
      }

      case 'next_step':
      case 'prev_step': {
        // The current step comes from the data model the client sent, not from server memory.
        const recipe = state.cooking, step = Number(data.step) + (action.name === 'next_step' ? 1 : -1);
        if (!recipe || step < 1) return [];
        if (step > recipe.steps.length) return show('done', id => doneScreen(id, recipe));
        // Same surface, no new components: patch only the parts of the data that change.
        return Object.entries(cookingState(recipe, step)).map(([key, value]) =>
          msg({updateDataModel: {surfaceId: action.surfaceId, path: `/${key}`, value}}));
      }

      case 'back_to_recipes':
        return showAsync('recipes', recipesSurface);

      case 'edit_inventory': {
        // Rebuild the inventory screen with the user's earlier edits kept.
        const prev = state.inventory;
        return show('inventory', id => {
          const out = inventoryScreen(id, []);
          out[2].updateDataModel.value = {newItem: '', unsure: prev.unsure, items: prev.items};
          return out;
        });
      }

      default:
        console.warn(`Unknown action: ${action.name}`);
        return [];
    }
  }
  handle.notes = notes;
  return handle;
}
