# a2ui-recipe

Photograph your fridge and cupboards, confirm what was found, and get recipes you can cook
with what you already have. Every screen is an A2UI surface, so the project doubles as a
hands-on way to learn A2UI and declarative UI.

## Run it

    npm install
    npm run dev       # builds, then serves at http://localhost:5173
    npm run check     # builds, renders each screen headless to shots/, taps the first button

Screens live in `messages/<screen>.json` as arrays of A2UI messages. Open one with
`?screen=inventory` or `?screen=recipes`. Add `&debug` to open the panel that shows the live
data model and the last action sent.

`src/agent.js` stands in for the agent: it receives each action with the client's data model
and returns A2UI messages to apply. In stage 3 it becomes a real server.

## Stages

Each stage is meant to teach one part of A2UI.

| Stage | Screen | What it teaches | Status |
|---|---|---|---|
| 1 | Recipe cards | Rendering; components vs. data model; List templates | Done |
| 2 | Inventory confirmation | Two-way data binding with inputs (`CheckBox`, `TextField`) | Done |
| 3 | Picking a recipe | Actions flowing back to an agent, which answers with new UI | Next |
| 4 | Cooking mode | Updating a live surface with data model patches | |
| 5 | Model-generated UI | Letting the LLM choose layout; checking component names | |
| 6 | Countdown timer | Extending the catalog with a custom component | |

Photo recognition: send photos to Claude, get back JSON (`item`, `quantity`, `confidence`).
Stages 1–4 use a saved response so UI work doesn't need vision calls.

## Notes from stage 1

- Components are written once; `List` repeats `recipe_card` for every entry in `/recipes`.
  Inside the template, paths without a leading slash (`title`, `minutes`) are relative to the
  current recipe.
- `formatString` interpolates data into text: `"${minutes} min · uses ${usesCount} of your items"`.
- `Text` variants are only `caption` and `body`. Headings come from markdown (`### ...`).
  An invalid variant fails validation and the whole surface renders nothing.
- A `Button` action carries context resolved from data: tapping a card sends
  `{name: "select_recipe", context: {recipeId: "..."}}` to the handler passed to
  `MessageProcessor`.

## Notes from stage 2

- Binding goes both ways. A `CheckBox` with `value: {"@path": "included"}` writes back to the
  data model when tapped. There is no change handler in the app code at all.
- Inside a `List` template, a relative path writes to that row's own object, so unchecking
  Eggs sets `/items/0/included` to `false`.
- The basic catalog has no conditional visibility, so a note can't be shown only on uncertain
  items. Splitting the data into `/unsure` and `/items` solved it: the shape of the data
  decides the layout.
- With `sendDataModel: true`, every action carries the whole data model. "Find recipes" needs
  no context of its own; the agent receives the edited inventory.
- `updateDataModel` can take a `path` to replace one part of the model. Adding an item
  replaces `/items` and clears `/newItem`; the list and the text field update on their own.

Stack: `@a2ui/react` 0.17.0, `@a2ui/web_core` 0.17.0 (basic catalog), `@a2ui/markdown-it`,
React 19, esbuild, Playwright for checks.
