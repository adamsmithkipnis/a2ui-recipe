// Builds A2UI messages for each screen. Layout (components) is fixed here; content goes in the
// data model. In stage 5 the model starts writing the components itself.
const CATALOG = 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json';
const msg = body => ({version: '1.0', ...body});
const fmt = value => ({'@call': 'formatString', args: {value}});
const text = (id, t, variant) => ({id, component: 'Text', text: t, ...(variant && {variant})});
const button = (id, label, name, context = {}, variant) => [
  {id, component: 'Button', child: `${id}_label`, ...(variant && {variant}), action: {event: {name, context}}},
  text(`${id}_label`, label),
];
export const surface = (surfaceId, components, data) => [
  msg({createSurface: {surfaceId, catalogId: CATALOG, sendDataModel: true}}),
  msg({updateComponents: {surfaceId, components}}),
  msg({updateDataModel: {surfaceId, value: data}}),
];

export function inventoryScreen(surfaceId, visionItems, threshold = 0.6) {
  const row = i => ({name: i.name, quantity: i.quantity, confidence: i.confidence,
    ...(i.useSoon && {useSoon: true}), ...(i.note && {note: i.note})});
  const unsure = visionItems.filter(i => i.confidence < threshold).map(i => ({...row(i), included: i.confidence >= 0.4}));
  const items = visionItems.filter(i => i.confidence >= threshold).map(i => ({...row(i), included: true}));
  return surface(surfaceId, [
    {id: 'root', component: 'Column', align: 'stretch', children: ['heading', 'intro', 'unsure_card', 'found_card', 'add_card', 'find']},
    text('heading', "## Here's what I found"),
    text('intro', "Uncheck anything that's wrong or used up. Recipes will only use what's checked.", 'caption'),
    {id: 'unsure_card', component: 'Card', child: 'unsure_col'},
    {id: 'unsure_col', component: 'Column', align: 'stretch', children: ['unsure_title', 'unsure_list']},
    text('unsure_title', '### Double-check these'),
    {id: 'unsure_list', component: 'List', children: {componentId: 'unsure_row', path: '/unsure'}},
    {id: 'unsure_row', component: 'Column', children: ['unsure_check', 'unsure_note']},
    {id: 'unsure_check', component: 'CheckBox', label: fmt('${name} · ${quantity}'), value: {'@path': 'included'}},
    text('unsure_note', {'@path': 'note'}, 'caption'),
    {id: 'found_card', component: 'Card', child: 'found_col'},
    {id: 'found_col', component: 'Column', align: 'stretch', children: ['found_title', 'found_list']},
    text('found_title', '### Found in your photos'),
    {id: 'found_list', component: 'List', children: {componentId: 'found_check', path: '/items'}},
    {id: 'found_check', component: 'CheckBox', label: fmt('${name} · ${quantity}'), value: {'@path': 'included'}},
    {id: 'add_card', component: 'Card', child: 'add_col'},
    {id: 'add_col', component: 'Column', align: 'stretch', children: ['add_title', 'add_field', 'add']},
    text('add_title', '### Anything I missed?'),
    {id: 'add_field', component: 'TextField', label: 'Add an item', placeholder: 'e.g. half a lemon', value: {'@path': '/newItem'}},
    {...button('add', 'Add', 'add_item', {name: {'@path': '/newItem'}})[0],
      '@checks': [{condition: {'@call': 'required', args: {value: {'@path': '/newItem'}}}, message: 'Type an item first'}]},
    text('add_label', 'Add'),
    ...button('find', 'Find recipes', 'find_recipes', {}, 'primary'),
  ], {newItem: '', unsure, items});
}

export function recipesScreen(surfaceId, recipes, itemCount) {
  if (!recipes.length) {
    return surface(surfaceId, [
      {id: 'root', component: 'Column', align: 'stretch', children: ['heading', 'body', 'back']},
      text('heading', '## Nothing quite fits'),
      text('body', "I couldn't find a recipe that works with only what's checked. Try adding a few more items."),
      ...button('back', 'Edit my list', 'edit_inventory', {}, 'primary'),
    ], {});
  }
  return surface(surfaceId, recipesComponents(), recipesData(recipes, itemCount));
}

// The hand-written layout for the recipe list; also the fallback when a generated one fails.
export function recipesComponents() {
  return [
    {id: 'root', component: 'Column', align: 'stretch', children: ['heading', 'intro', 'list', 'back']},
    text('heading', '## What you can make tonight'),
    text('intro', fmt('Based on ${/itemCount} items you confirmed. Salt, oil and pepper are assumed.'), 'caption'),
    {id: 'list', component: 'List', children: {componentId: 'card', path: '/recipes'}},
    {id: 'card', component: 'Card', child: 'card_body'},
    {id: 'card_body', component: 'Column', align: 'stretch', children: ['card_title', 'card_meta', 'card_hook', 'card_needs', 'cook']},
    text('card_title', fmt('### ${title}')),
    text('card_meta', fmt('${minutes} min · uses ${usesCount} of your items'), 'caption'),
    text('card_hook', {'@path': 'hook'}),
    text('card_needs', {'@path': 'needs'}, 'caption'),
    ...button('cook', 'Cook this', 'select_recipe', {recipeId: {'@path': 'id'}}, 'primary'),
    ...button('back', 'Edit my list', 'edit_inventory', {}, 'borderless'),
  ];
}

export function recipesData(recipes, itemCount) {
  return {
    itemCount,
    recipes: recipes.map(r => ({
      id: r.id, title: r.title, minutes: r.minutes, hook: r.hook, usesCount: r.usesCount,
      needs: r.missing.length ? `Also needs: ${r.missing.join(', ')}` : 'Nothing else needed.',
    })),
  };
}

export function recipeDetailScreen(surfaceId, recipe, used) {
  return surface(surfaceId, [
    {id: 'root', component: 'Column', align: 'stretch', children: ['back', 'title', 'meta', 'ing_card', 'steps_card', 'cook']},
    ...button('back', '← All recipes', 'back_to_recipes', {}, 'borderless'),
    ...button('cook', 'Start cooking', 'start_cooking', {recipeId: recipe.id}, 'primary'),
    text('title', fmt('## ${/title}')),
    text('meta', fmt('${/minutes} min'), 'caption'),
    {id: 'ing_card', component: 'Card', child: 'ing_col'},
    {id: 'ing_col', component: 'Column', align: 'stretch', children: ['ing_title', 'ing_list', 'ing_missing']},
    text('ing_title', '### From your kitchen'),
    {id: 'ing_list', component: 'List', children: {componentId: 'ing_row', path: '/used'}},
    text('ing_row', fmt('• ${name}')),
    text('ing_missing', {'@path': '/missingText'}, 'caption'),
    {id: 'steps_card', component: 'Card', child: 'steps_col'},
    {id: 'steps_col', component: 'Column', align: 'stretch', children: ['steps_title', 'steps_list']},
    text('steps_title', '### Steps'),
    {id: 'steps_list', component: 'List', children: {componentId: 'step_row', path: '/steps'}},
    text('step_row', fmt('**${n}.** ${text}')),
  ], {
    title: recipe.title,
    minutes: recipe.minutes,
    used: used.map(name => ({name})),
    missingText: recipe.missing.length ? `Also needs: ${recipe.missing.join(', ')}. Salt, oil and pepper assumed.` : 'Plus salt, oil and pepper.',
    steps: recipe.steps.map((text, i) => ({n: i + 1, text})),
  });
}

// Cooking mode. Built once; moving between steps only patches /step, /current and /nextLabel.
export function cookingState(recipe, step) {
  const text = recipe.steps[step - 1];
  const m = text.match(/(\d+)(?:–(\d+))? (?:minutes|min)/);
  const last = step === recipe.steps.length;
  return {
    step,
    current: {text, timerText: m ? `Timer: ${m[2] ? `${m[1]}–${m[2]}` : m[1]} min` : ''},
    nextLabel: last ? 'Done' : 'Next step',
  };
}

export function cookingScreen(surfaceId, recipe) {
  return surface(surfaceId, [
    {id: 'root', component: 'Column', align: 'stretch', children: ['exit', 'title', 'progress', 'step_card', 'nav']},
    ...button('exit', '← Recipe', 'exit_cooking', {recipeId: recipe.id}, 'borderless'),
    text('title', fmt('${/title}'), 'caption'),
    text('progress', fmt('### Step ${/step} of ${/total}')),
    {id: 'step_card', component: 'Card', child: 'step_col'},
    {id: 'step_col', component: 'Column', align: 'stretch', children: ['step_text', 'timer']},
    text('step_text', fmt('## ${/current/text}')),
    text('timer', {'@path': '/current/timerText'}, 'caption'),
    {id: 'nav', component: 'Row', justify: 'spaceBetween', children: ['prev', 'next']},
    {...button('prev', 'Back', 'prev_step')[0],
      '@checks': [{condition: {'@call': 'numeric', args: {value: {'@path': '/step'}, min: 2}}, message: 'This is the first step'}]},
    text('prev_label', 'Back'),
    {id: 'next', component: 'Button', child: 'next_label', variant: 'primary', action: {event: {name: 'next_step', context: {}}}},
    text('next_label', {'@path': '/nextLabel'}),
  ], {title: recipe.title, total: recipe.steps.length, ...cookingState(recipe, 1)});
}

export function doneScreen(surfaceId, recipe) {
  return surface(surfaceId, [
    {id: 'root', component: 'Column', align: 'stretch', children: ['heading', 'body', 'again']},
    text('heading', '## Enjoy your meal'),
    text('body', fmt('That was the last step of ${/title}.')),
    ...button('again', 'Back to recipes', 'back_to_recipes', {}, 'primary'),
  ], {title: recipe.title});
}
