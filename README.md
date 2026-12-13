# a2ui-recipe

Photograph your fridge and cupboards, confirm what was found, and get recipes you can cook
with what you already have. Every screen is an A2UI surface, so the project doubles as a
hands-on way to learn A2UI and declarative UI.

## Run it

    npm install
    npm run dev       # builds, then serves the app and agent at http://localhost:5173
    npm run check     # builds, then walks the whole flow headless and checks each step
    npm run dev:replay  # recipe list layouts come from saved model responses
    npm run dev:claude  # recipe list layouts come from Claude (needs ANTHROPIC_API_KEY)
    npm run prompt    # prints the exact prompt the layout model gets

Add `?debug` to the URL to open a panel showing the last exchange (what you sent, and each
message the agent sent back), the full messages, and the live data model.

## How it fits together

- `src/main.jsx` is the client. It sends every action, with the data model, to `POST /agent`
  and applies the A2UI messages that come back. It has no screens of its own.
- `server/agent.mjs` decides what happens for each action (`start`, `add_item`,
  `find_recipes`, `select_recipe`, `back_to_recipes`, `edit_inventory`, `start_cooking`,
  `next_step`, `prev_step`, `exit_cooking`).
- `server/screens.mjs` builds the A2UI messages for each screen.
- `server/recipes-mock.mjs` picks recipes from `fixtures/recipes.json`. A Claude-backed
  version will export the same `suggestRecipes` and `getRecipe` functions.
- `fixtures/vision-response.json` stands in for the photo step.
- `server/layout/` asks a model for the recipe list's layout (`prompt.mjs`, `source.mjs`), and
  `server/validate.mjs` checks what comes back. `fixtures/generated/recipes/` holds saved model
  responses for replay; live responses are saved there too.

## Stages

Each stage is meant to teach one part of A2UI.

| Stage | Screen | What it teaches | Status |
|---|---|---|---|
| 1 | Recipe cards | Rendering; components vs. data model; List templates | Done |
| 2 | Inventory confirmation | Two-way data binding with inputs (`CheckBox`, `TextField`) | Done |
| 3 | Picking a recipe | Actions flowing back to an agent, which answers with new UI | Done (mock agent) |
| 4 | Cooking mode | Updating a live surface with data model patches | Done |
| 5 | Model-generated UI | Letting the LLM choose layout; checking component names | Replay works; live calls need a key |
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

## Notes from stage 3

- The client knows nothing about recipes. It sends `{event: {version, action}, dataModel}` and
  renders whatever comes back, so every screen and decision lives on the server.
- Moving between screens is `deleteSurface` for the old one, then `createSurface`,
  `updateComponents` and `updateDataModel` for the new one.
- Surface ids must be unique for the renderer's whole lifetime, so returning to the recipe list
  creates `recipes-4`, not `recipes-2` again.
- Small changes don't need a new screen: "Add" sends two `updateDataModel` patches to the
  existing surface.
- The agent keeps a little state (the confirmed inventory and the last recipes) so "Edit my
  list" can bring back the user's edits and "All recipes" doesn't search again.

## Notes from stage 4

- Cooking mode is one surface for the whole recipe. "Next step" gets back three
  `updateDataModel` patches (`/step`, `/current`, `/nextLabel`) and no new components.
- The agent reads the current step from the data model the client sends, not from its own
  memory, so the screen and the agent can't disagree about where you are.
- Even the button label is data: `Next step` becomes `Done` on the last step through a patch to
  `/nextLabel`.
- `@checks` disable buttons without a round trip. "Back" has `numeric(/step, min: 2)`, so it's
  off on step 1; "Add" has `required(/newItem)`, so it's off while the field is empty. The
  renderer re-evaluates them whenever the data changes.
- A patch keeps the component tree. The step's Text component, its card and the column stay
  the same DOM nodes; only the markdown inside the Text is redrawn.
- The timer line is text for now (`Timer: 30–35 min`, parsed from the step). A real countdown
  needs a custom component, which is stage 6.

## Notes from stage 5

- The agent still decides the content (the data model). The model only decides the layout: it
  gets the data, the screen's purpose and the allowed actions, and returns a component list.
- Generated layouts never reach the user unchecked. `validateComponents` runs the real A2UI
  `MessageProcessor` in Node for schema errors, then adds the checks it doesn't do: unknown
  component names, missing children, bindings to data that doesn't exist, and actions the
  agent doesn't handle. If anything fails, the hand-written template is used instead.
- The processor stops at the first schema error and accepts unknown components and missing
  children, so it is not enough on its own.
- `fixtures/generated/recipes/c-has-mistakes.json` holds five common model mistakes; the
  check confirms each is caught.
- With `?debug`, the panel shows which layout was used, the model's one-line rationale, and
  the reasons for any rejection.
- Live calls (`UI_SOURCE=claude`) are written but untested until an API key is set.

## Theming

The renderer chooses its own text, input and border colors with CSS `light-dark()`, so they
follow the viewer's system setting. A theme that only sets light colors breaks in dark mode:
the renderer switches to light text while the page keeps light cards. `public/index.html`
sets `color-scheme: light dark` and gives every `--a2ui-*` override a light and a dark value.
`npm run check` captures the first screen in dark mode and fails if heading contrast drops
below 4.5:1.

Stack: `@a2ui/react` 0.17.0, `@a2ui/web_core` 0.17.0 (basic catalog), `@a2ui/markdown-it`,
React 19, esbuild, a plain Node server with no dependencies, Playwright for checks.
