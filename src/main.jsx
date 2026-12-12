// Stage 1: render hand-written A2UI messages with the React renderer.
// Button actions are logged under the screen for now; in stage 3 they go to the agent.
import {createRoot} from 'react-dom/client';
import {useState, useEffect} from 'react';
import {MessageProcessor} from '@a2ui/web_core';
import {basicCatalog} from '@a2ui/web_core/catalogs/basic/v1';
import {A2uiSurface, MarkdownContext} from '@a2ui/react';
import {renderMarkdown} from '@a2ui/markdown-it';

window.__actions = [];
function onAction(action) {
  window.__actions.push(action);
  console.log('A2UI_ACTION', JSON.stringify(action));
  document.getElementById('events').textContent = 'Action sent to agent:\n' + JSON.stringify(action, null, 2);
}

function App({messages}) {
  const [processor] = useState(() => {
    const p = new MessageProcessor([basicCatalog], onAction);
    try { p.processMessages(messages); }
    catch (e) { console.error('A2UI_PROCESS_ERROR', e?.message || e); }
    return p;
  });
  const [surfaces, setSurfaces] = useState(() => Array.from(processor.model.surfacesMap.values()));
  useEffect(() => {
    const sync = () => setSurfaces(Array.from(processor.model.surfacesMap.values()));
    const a = processor.onSurfaceCreated(sync), b = processor.onSurfaceDeleted(sync);
    return () => { a.unsubscribe(); b.unsubscribe(); };
  }, [processor]);
  return (
    <MarkdownContext.Provider value={renderMarkdown}>
      <div id="screen" className="a2ui-container">
        {surfaces.map(s => <A2uiSurface key={s.id} surface={s} onError={e => console.error('A2UI_SURFACE_ERROR', e?.message || e)} />)}
      </div>
    </MarkdownContext.Provider>
  );
}

const screen = new URLSearchParams(location.search).get('screen') || 'recipes';
fetch(`./messages/${screen}.json`).then(r => r.json()).then(messages => {
  createRoot(document.getElementById('app')).render(<App messages={messages} />);
  window.__ready = true;
});
