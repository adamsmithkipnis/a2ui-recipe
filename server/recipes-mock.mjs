// Mock recipe source. Picks saved recipes whose required ingredients are all available.
// The Claude-backed version will export the same two functions.
import fs from 'fs';
const recipes = JSON.parse(fs.readFileSync(new URL('../fixtures/recipes.json', import.meta.url), 'utf8'));
const delay = Number(process.env.MOCK_DELAY ?? 400);

export async function suggestRecipes(available) {
  await new Promise(r => setTimeout(r, delay));
  const have = new Set(available.map(i => i.name.toLowerCase()));
  const useSoon = new Set(available.filter(i => i.useSoon).map(i => i.name.toLowerCase()));
  return recipes
    .filter(r => r.requires.every(n => have.has(n.toLowerCase())))
    .map(r => {
      const used = [...r.requires, ...r.optional].filter(n => have.has(n.toLowerCase()));
      return {...r, used, usesCount: used.length, usesSoon: used.some(n => useSoon.has(n.toLowerCase()))};
    })
    .sort((a, b) => b.usesSoon - a.usesSoon || b.usesCount - a.usesCount);
}

export async function getRecipe(id) {
  return recipes.find(r => r.id === id);
}
