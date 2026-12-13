// Checks a generated component list before it reaches the user. Two layers:
// 1. The real A2UI MessageProcessor, which validates each component's properties against the
//    catalog schema (types, enums, required props).
// 2. Checks the processor doesn't do: unknown component names (it accepts them and the renderer
//    draws nothing), missing or unused child ids, data paths that don't exist, and actions the
//    agent doesn't handle.
import fs from 'fs';
import {MessageProcessor} from '@a2ui/web_core';
import {basicCatalog} from '@a2ui/web_core/catalogs/basic/v1';

// The package doesn't export its schema files, so read the catalog from disk.
const catalogJson = JSON.parse(fs.readFileSync(new URL('../node_modules/@a2ui/web_core/src/v1_0/schemas/catalogs/basic/catalog.json', import.meta.url), 'utf8'));
export const COMPONENT_NAMES = Object.keys(catalogJson.components);
const CATALOG_ID = 'https://a2ui.org/specification/v1_0/catalogs/basic/catalog.json';

const childIds = c => [
  ...(typeof c.child === 'string' ? [c.child] : []),
  ...(Array.isArray(c.children) ? c.children : []),
  ...(c.tabs ?? []).map(t => t.child),
  ...(c.trigger ? [c.trigger] : []), ...(c.content ? [c.content] : []),
];
const templateOf = c => (c.children && !Array.isArray(c.children) ? c.children : null);

// Every {"@path": ...} in a value, plus ${...} references inside formatString templates.
function pathsIn(value, out = []) {
  if (Array.isArray(value)) value.forEach(v => pathsIn(v, out));
  else if (value && typeof value === 'object') {
    if (typeof value['@path'] === 'string') out.push(value['@path']);
    if (value['@call'] === 'formatString' && typeof value.args?.value === 'string')
      for (const [, p] of value.args.value.matchAll(/\$\{\s*([^}(\s]+)\s*\}/g)) out.push(p);
    for (const [k, v] of Object.entries(value)) if (k !== '@path') pathsIn(v, out);
  }
  return out;
}
const resolve = (data, pointer) => pointer.split('/').filter(Boolean).reduce((o, k) => (o == null ? undefined : o[k]), data);

/**
 * @param components generated component list
 * @param data       the data model the screen will be given
 * @param actions    {name: [allowed context keys]} the agent handles from this screen
 * @returns {ok, errors: string[], warnings: string[]}
 */
export function validateComponents(components, data, actions) {
  const errors = [], warnings = [];
  if (!Array.isArray(components) || !components.length) return {ok: false, errors: ['No components'], warnings};
  const byId = new Map();
  for (const c of components) {
    if (!c?.id) { errors.push('A component has no id'); continue; }
    if (byId.has(c.id)) errors.push(`Duplicate id "${c.id}"`);
    byId.set(c.id, c);
    if (!COMPONENT_NAMES.includes(c.component)) errors.push(`Unknown component "${c.component}" (${c.id}); the renderer would draw nothing`);
  }
  if (!byId.has('root')) errors.push('No component with id "root"');

  // Walk from root, tracking the data scope that relative paths resolve against.
  const reached = new Set();
  const walk = (id, scope, trail) => {
    const c = byId.get(id);
    if (!c) { errors.push(`"${trail.at(-1)}" refers to missing child "${id}"`); return; }
    if (trail.includes(id)) { errors.push(`Cycle at "${id}"`); return; }
    reached.add(id);
    for (const p of pathsIn(c)) {
      const abs = p.startsWith('/');
      const value = abs ? resolve(data, p) : resolve(scope, p);
      if (value === undefined) errors.push(`"${id}" binds to ${abs ? p : `"${p}" (relative)`}, which isn't in the data`);
    }
    const a = c.action?.event;
    if (a) {
      if (!actions[a.name]) errors.push(`"${id}" sends action "${a.name}", which the agent doesn't handle`);
      else for (const k of Object.keys(a.context ?? {})) if (!actions[a.name].includes(k)) warnings.push(`"${id}" sends unexpected context "${k}" with ${a.name}`);
    }
    const t = templateOf(c);
    if (t) {
      const list = t.path?.startsWith('/') ? resolve(data, t.path) : resolve(scope, t.path ?? '');
      if (!Array.isArray(list)) errors.push(`"${id}" repeats over ${t.path}, which isn't a list in the data`);
      walk(t.componentId, Array.isArray(list) ? list[0] ?? {} : {}, [...trail, id]);
    }
    for (const child of childIds(c)) walk(child, scope, [...trail, id]);
  };
  if (byId.has('root')) walk('root', data, []);
  for (const id of byId.keys()) if (!reached.has(id)) warnings.push(`"${id}" is never shown`);

  // Schema validation by the real processor. It stops at the first bad component, so it can
  // only add one error; unknown names and missing children never trip it.
  {
    try {
      new MessageProcessor([basicCatalog], () => {}).processMessages([
        {version: '1.0', createSurface: {surfaceId: 'validate', catalogId: CATALOG_ID}},
        {version: '1.0', updateComponents: {surfaceId: 'validate', components}},
        {version: '1.0', updateDataModel: {surfaceId: 'validate', value: data}},
      ]);
    } catch (e) { errors.push(String(e.message)); }
  }
  return {ok: !errors.length, errors, warnings};
}

// A compact description of the catalog for prompts: each component's properties and allowed values.
export function catalogSummary() {
  const props = schema => {
    const out = {};
    for (const part of [schema, ...(schema.allOf ?? [])]) {
      for (const [k, v] of Object.entries(part.properties ?? {})) {
        if (k === 'component') continue;
        out[k] = v.enum ? `one of ${v.enum.join(' | ')}` : (v.description ?? '').split('.')[0];
      }
    }
    return out;
  };
  return Object.entries(catalogJson.components).map(([name, schema]) =>
    `${name}: ${Object.entries(props(schema)).map(([k, d]) => d ? `${k} (${d})` : k).join('; ')}`).join('\n');
}
