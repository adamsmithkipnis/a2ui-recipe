// A stand-in for the agent. It receives an action plus the client's data model and returns
// A2UI messages to apply. In stage 3 this moves to a real server that calls Claude.
export function handleAction(action, dataModel) {
  const data = dataModel?.surfaces?.[action.surfaceId] ?? {};

  if (action.name === 'add_item') {
    const name = String(action.context?.name ?? '').trim();
    if (!name) return [];
    const items = [...(data.items ?? []), {name, quantity: 'added by you', included: true, confidence: 1}];
    return [
      {version: '1.0', updateDataModel: {surfaceId: action.surfaceId, path: '/items', value: items}},
      {version: '1.0', updateDataModel: {surfaceId: action.surfaceId, path: '/newItem', value: ''}},
    ];
  }
  return [];
}
