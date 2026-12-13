// The prompt for model-generated layouts. The agent still decides the content (the data model);
// the model only decides how to lay it out, using components from the basic catalog.
import {catalogSummary} from '../validate.mjs';

export function layoutPrompt({screen, purpose, data, actions}) {
  const system = `You design mobile screens with A2UI, a declarative UI format. You return only the
component list for one screen; the app supplies the data.

Rules:
- Use only these components and properties (basic catalog):
${catalogSummary()}
- Every component has a unique "id" and a "component" name. The top component has id "root".
- Children are referenced by id, never nested inline.
- Show data with bindings: {"@path": "/absolute"} or, inside a List template, a relative path
  like {"@path": "title"}. Combine values with
  {"@call": "formatString", "args": {"value": "\${minutes} min"}}.
- Repeat a component for each item in a list with
  "children": {"componentId": "<template id>", "path": "/list"}.
- Text has no heading variant. For headings, start the text with markdown: "## " or "### ".
- Buttons need "child" (a Text id) and "action": {"event": {"name": ..., "context": {...}}}.
  Context values may be bindings.
- The screen is about 400px wide. Keep it simple and readable at a glance.

Reply with JSON only: {"components": [...], "rationale": "<one sentence on the layout choice>"}`;

  const user = `Screen: ${screen}
Purpose: ${purpose}

Data the screen will receive (bind to these paths; don't invent others):
${JSON.stringify(data, null, 2)}

Actions the app handles from this screen (name: context keys):
${Object.entries(actions).map(([n, keys]) => `- ${n}: ${keys.length ? keys.join(', ') : '(no context)'}`).join('\n')}`;

  return {system, user};
}
