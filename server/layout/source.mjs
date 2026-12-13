// Where generated layouts come from. Set UI_SOURCE:
//   templates (default)  hand-written layouts in screens.mjs; nothing is generated
//   replay               saved model responses from fixtures/generated/<screen>/, in turn
//   claude               live calls to Claude (needs ANTHROPIC_API_KEY); each response is
//                        also saved under fixtures/generated/<screen>/ so it can be replayed
import fs from 'fs'; import path from 'path';
import {layoutPrompt} from './prompt.mjs';

const dir = screen => new URL(`../../fixtures/generated/${screen}/`, import.meta.url).pathname;
const counters = {};

export const uiSource = () => process.env.UI_SOURCE || 'templates';

export async function generateLayout(request) {
  const source = uiSource();
  if (source === 'templates') return null;
  if (source === 'replay') return replay(request.screen);
  if (source === 'claude') return callClaude(request);
  throw new Error(`Unknown UI_SOURCE "${source}"`);
}

function replay(screen) {
  const files = fs.readdirSync(dir(screen)).filter(f => f.endsWith('.json')).sort();
  if (!files.length) return null;
  const file = files[(counters[screen] = (counters[screen] ?? -1) + 1) % files.length];
  const saved = JSON.parse(fs.readFileSync(path.join(dir(screen), file), 'utf8'));
  return {...saved, label: `replay ${file}`};
}

async function callClaude(request) {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error('UI_SOURCE=claude needs ANTHROPIC_API_KEY');
  const model = process.env.ANTHROPIC_MODEL || 'claude-sonnet-5-5';
  const {system, user} = layoutPrompt(request);
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01'},
    body: JSON.stringify({model, max_tokens: 4000, system, messages: [{role: 'user', content: user}]}),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`Claude API ${res.status}: ${body.error?.message ?? JSON.stringify(body)}`);
  const text = body.content.filter(b => b.type === 'text').map(b => b.text).join('');
  const json = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  let parsed;
  try { parsed = JSON.parse(json); } catch { throw new Error(`Model reply wasn't JSON: ${text.slice(0, 200)}`); }
  const saved = {model, note: 'Captured from a live call.', rationale: parsed.rationale, components: parsed.components};
  fs.mkdirSync(dir(request.screen), {recursive: true});
  const file = `captured-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
  fs.writeFileSync(path.join(dir(request.screen), file), JSON.stringify(saved, null, 2) + '\n');
  return {...saved, label: `${model} (saved as ${file})`};
}
