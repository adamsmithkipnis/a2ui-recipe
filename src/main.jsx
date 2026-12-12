// Renders a screen of hand-written A2UI messages with the React renderer.
// Actions go to src/agent.js (a local stand-in for the agent), and any messages it returns are
// applied to the live surface. The panel under the screen shows the data model as it changes.
import {createRoot} from 'react-dom/client';
import {useState, useEffect} from 'react';
import {MessageProcessor} from '@a2ui/web_core';
import {basicCatalog} from '@a2ui/web_core/catalogs/basic/v1';
import {A2uiSurface, MarkdownContext} from '@a2ui/react';
import {renderMarkdown} from '@a2ui/markdown-it';
import {handleAction} from './agent.js';

window.__actions = [];
let processor;

function onAction(action) {
  const dataModel = processor.getClientDataModel();
  window.__actions.push({action, dataModel});
  console.log('A2UI_ACTION', JSON.stringify(action));
  const reply = handleAction(action, dataModel);
  document.getElementById('last-action').textContent = JSON.stringify(action.context ? {name: action.name, context: action.context} : action, null, 2)
    + (reply.length ? `\n→ agent replied with ${reply.length} message(s)` : '');
  if (reply.length) {
    try { processor.processMessages(reply); }
    catch (e) { console.error('A2UI_PROCESS_ERROR', e?.message || e); }
  }
}

function DataPanel({surfaces}) {
  const [text, setText] = useState('');
  useEffect(() => {
    const render = () => setText(JSON.stringify(Object.fromEntries(surfaces.map(s => [s.id, s.dataModel.get('/')])), null, 2));
    render();
    const subs = surfaces.map(s => s.dataModel.subscribe('/', render));
    return () => subs.forEach(x => x.unsubscribe());
  }, [surfaces]);
  return <pre id="data-model">{text}</pre>;
}

function App({messages}) {
  const [p] = useState(() => {
    processor = new MessageProcessor([basicCatalog], onAction);
    try { processor.processMessages(messages); }
    catch (e) { console.error('A2UI_PROCESS_ERROR', e?.message || e); }
    return processor;
  });
  const [surfaces, setSurfaces] = useState(() => Array.from(p.model.surfacesMap.values()));
  useEffect(() => {
    const sync = () => setSurfaces(Array.from(p.model.surfacesMap.values()));
    const a = p.onSurfaceCreated(sync), b = p.onSurfaceDeleted(sync);
    return () => { a.unsubscribe(); b.unsubscribe(); };
  }, [p]);
  return (
    <MarkdownContext.Provider value={renderMarkdown}>
      <div id="screen" className="a2ui-container">
        {surfaces.map(s => <A2uiSurface key={s.id} surface={s} onError={e => console.error('A2UI_SURFACE_ERROR', e?.message || e)} />)}
      </div>
      <details id="debug" open={new URLSearchParams(location.search).has('debug')}>
        <summary>Data model and last action</summary>
        <pre id="last-action"></pre>
        <DataPanel surfaces={surfaces} />
      </details>
    </MarkdownContext.Provider>
  );
}

const screen = new URLSearchParams(location.search).get('screen') || 'inventory';
fetch(`./messages/${screen}.json`).then(r => r.json()).then(messages => {
  createRoot(document.getElementById('app')).render(<App messages={messages} />);
  window.__ready = true;
});
