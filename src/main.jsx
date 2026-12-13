// The client. Sends each action (with the data model) to the agent at POST /agent and applies
// the A2UI messages it returns. Add ?debug to the URL to see the data model and the last exchange.
import {createRoot} from 'react-dom/client';
import {useState, useEffect} from 'react';
import {MessageProcessor} from '@a2ui/web_core';
import {basicCatalog} from '@a2ui/web_core/catalogs/basic/v1';
import {A2uiSurface, MarkdownContext} from '@a2ui/react';
import {renderMarkdown} from '@a2ui/markdown-it';

const session = Math.random().toString(36).slice(2);
window.__exchanges = [];
let processor, setBusy = () => {};

async function send(action) {
  const dataModel = processor.getClientDataModel();
  setBusy(true);
  try {
    const res = await fetch('/agent', {method: 'POST', headers: {'content-type': 'application/json'},
      body: JSON.stringify({session, event: {version: '1.0', action}, dataModel})});
    const {messages = [], notes = [], error} = await res.json();
    if (error) throw new Error(error);
    window.__exchanges.push({action, dataModel, messages});
    const describe = m => {
      const type = Object.keys(m).find(k => k !== 'version');
      return type === 'updateDataModel' ? `updateDataModel ${m[type].path ?? '/'}` : `${type} ${m[type].surfaceId}`;
    };
    document.getElementById('last-action').textContent =
      `You sent:  ${action.name} ${JSON.stringify(action.context ?? {})}\nAgent sent:\n${messages.map(m => '  ' + describe(m)).join('\n') || '  nothing'}`;
    document.getElementById('last-messages').textContent = JSON.stringify(messages, null, 2);
    document.getElementById('agent-notes').textContent = notes.join('\n');
    window.__exchanges.at(-1).notes = notes;
    processor.processMessages(messages);
  } catch (e) {
    console.error('AGENT_ERROR', e?.message || e);
  } finally {
    setBusy(false);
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

function App() {
  const [p] = useState(() => (processor = new MessageProcessor([basicCatalog], send)));
  const [busy, _setBusy] = useState(false);
  setBusy = _setBusy;
  const [surfaces, setSurfaces] = useState([]);
  useEffect(() => {
    const sync = () => { setSurfaces(Array.from(p.model.surfacesMap.values())); window.scrollTo(0, 0); };
    const a = p.onSurfaceCreated(sync), b = p.onSurfaceDeleted(sync);
    send({name: 'start', context: {}}).then(() => { window.__ready = true; });
    return () => { a.unsubscribe(); b.unsubscribe(); };
  }, [p]);
  return (
    <MarkdownContext.Provider value={renderMarkdown}>
      <div id="screen" className="a2ui-container" aria-busy={busy}>
        {surfaces.map(s => <A2uiSurface key={s.id} surface={s} onError={e => console.error('A2UI_SURFACE_ERROR', e?.message || e)} />)}
      </div>
      <div id="busy" hidden={!busy}>Thinking…</div>
      <details id="debug" open={new URLSearchParams(location.search).has('debug')}>
        <summary>Data model and last exchange</summary>
        <h4>Last exchange</h4>
        <pre id="last-action"></pre>
        <pre id="agent-notes"></pre>
        <details><summary>Full messages from the agent</summary><pre id="last-messages"></pre></details>
        <h4>Data model</h4>
        <DataPanel surfaces={surfaces} />
      </details>
    </MarkdownContext.Provider>
  );
}

createRoot(document.getElementById('app')).render(<App />);
