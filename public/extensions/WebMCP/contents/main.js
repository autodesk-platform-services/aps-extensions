// Exposes the viewer to AI agents through WebMCP (document.modelContext).
// - get_viewer_skill returns SKILL.md, which teaches the agent how to use the other tools and the Viewer SDK.
// - The remaining tools are small, typed wrappers around common Viewer SDK calls (Viewer v8: async
//   model APIs, no viewer.model, no three.js). They act on the first loaded model.

(function () {
    const SKILL_URL = (() => {
        const src = document.currentScript && document.currentScript.src;
        return src ? new URL('SKILL.md', src).href : 'extensions/WebMCP/contents/SKILL.md';
    })();

    const text = (value) => ({ content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }] });
    const fail = (message) => ({ isError: true, content: [{ type: 'text', text: message }] });
    const parseColor = (value) => {
        const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(String(value).trim());
        if (!match) throw new Error(`Invalid color "${value}". Use a hex string such as "#ff0000" or "#f00".`);
        let hex = match[1];
        if (hex.length === 3) hex = [...hex].map((c) => c + c).join('');
        return [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    };
    const idsSchema = { type: 'array', items: { type: 'integer' }, description: 'Viewer object ids (dbIds)' };

    class WebMCPExtension extends Autodesk.Viewing.Extension {
        constructor(viewer, options) {
            super(viewer, options);
            this._toolNames = [];
            this._registration = null;
        }

        load() {
            const modelContext = document.modelContext;
            if (!modelContext || !modelContext.registerTool) {
                console.warn('WebMCP: document.modelContext is not available in this browser, no tools registered.');
                return true;
            }
            // Aborting this removes the tools: Chrome's modelContext has no unregisterTool.
            this._registration = new AbortController();
            for (const tool of this._tools()) {
                try {
                    modelContext.registerTool(tool, { signal: this._registration.signal });
                    this._toolNames.push(tool.name);
                } catch (err) {
                    console.warn(`WebMCP: could not register ${tool.name}`, err);
                }
            }
            console.log('WebMCP: registered', this._toolNames.join(', '));
            return true;
        }

        unload() {
            if (this._registration) this._registration.abort();
            this._registration = null;
            // For polyfills that ignore the signal.
            const modelContext = document.modelContext;
            if (modelContext && typeof modelContext.unregisterTool === 'function') {
                for (const name of this._toolNames) {
                    try { modelContext.unregisterTool(name); } catch (err) { /* already gone */ }
                }
            }
            this._toolNames = [];
            return true;
        }

        // Wraps a handler so a missing model or a viewer error becomes a tool error instead of an exception.
        _tool(name, description, inputSchema, handler, { readOnly = false, needsModel = true } = {}) {
            return {
                name,
                description,
                inputSchema: { type: 'object', properties: {}, ...inputSchema },
                annotations: { readOnlyHint: readOnly },
                execute: async (args = {}) => {
                    if (needsModel && !this.viewer.getFirstModel()) return fail('No model is loaded in the viewer yet.');
                    try {
                        return await handler(args);
                    } catch (err) {
                        return fail(String((err && err.message) || err));
                    }
                }
            };
        }

        _tools() {
            const viewer = this.viewer;
            return [
                this._tool('get_viewer_skill',
                    'Call this first. Returns a skill document explaining how to use the Viewer SDK through the other viewer_* tools.',
                    {},
                    async () => {
                        const response = await fetch(SKILL_URL);
                        if (!response.ok) return fail(`Could not load the skill (${response.status}).`);
                        return text(await response.text());
                    }, { readOnly: true, needsModel: false }),

                this._tool('viewer_get_state',
                    'Summary of the viewer: model URN, 2D or 3D, root object id, current selection, isolated and hidden objects, loaded extensions.',
                    {},
                    async () => {
                        const model = viewer.getFirstModel();
                        const tree = await model.getObjectTreeAsync();
                        return text({
                            modelUrn: model.getDocumentNode()?.urn(),
                            is2d: model.is2d(),
                            rootId: tree ? tree.getRootId() : null,
                            selection: viewer.getSelection(),
                            isolated: viewer.getAggregateIsolation(),
                            hidden: viewer.getAggregateHiddenNodes(),
                            loadedExtensions: viewer.getLoadedExtensions ? Object.keys(viewer.getLoadedExtensions()) : []
                        });
                    }, { readOnly: true }),

                this._tool('viewer_search',
                    'Full-text search of object properties. Returns matching object ids.',
                    {
                        properties: {
                            query: { type: 'string', description: 'Text to look for' },
                            attributeNames: { type: 'array', items: { type: 'string' }, description: 'Optional: only search these property names' }
                        },
                        required: ['query']
                    },
                    async ({ query, attributeNames }) => {
                        const dbIds = await viewer.getFirstModel().searchAsync(query, attributeNames);
                        return text({ count: dbIds.length, dbIds });
                    }, { readOnly: true }),

                this._tool('viewer_get_properties',
                    'Properties (name, category, values) of one object.',
                    { properties: { dbId: { type: 'integer' } }, required: ['dbId'] },
                    async ({ dbId }) => text(await viewer.getFirstModel().getPropertiesAsync(dbId)),
                    { readOnly: true }),

                this._tool('viewer_get_children',
                    'Child object ids of an object in the model tree. Omit dbId for the root.',
                    { properties: { dbId: { type: 'integer' } } },
                    async ({ dbId }) => {
                        const tree = await viewer.getFirstModel().getObjectTreeAsync();
                        if (!tree) return fail('The model tree is not loaded yet.');
                        const parent = dbId ?? tree.getRootId();
                        const children = [];
                        tree.enumNodeChildren(parent, (child) => children.push({ dbId: child, name: tree.getNodeName(child) }), false);
                        return text({ parent, name: tree.getNodeName(parent), children });
                    }, { readOnly: true }),

                this._tool('viewer_select', 'Select objects (empty array clears the selection).',
                    { properties: { dbIds: idsSchema }, required: ['dbIds'] },
                    ({ dbIds }) => { viewer.select(dbIds); return text({ selection: viewer.getSelection() }); }),

                this._tool('viewer_isolate', 'Show only the given objects (empty array shows everything again).',
                    { properties: { dbIds: idsSchema }, required: ['dbIds'] },
                    ({ dbIds }) => { viewer.isolate(dbIds); return text({ isolated: viewer.getAggregateIsolation() }); }),

                this._tool('viewer_hide', 'Hide the given objects.',
                    { properties: { dbIds: idsSchema }, required: ['dbIds'] },
                    ({ dbIds }) => { viewer.hide(dbIds); return text({ hidden: viewer.getAggregateHiddenNodes() }); }),

                this._tool('viewer_show', 'Show the given objects again.',
                    { properties: { dbIds: idsSchema }, required: ['dbIds'] },
                    ({ dbIds }) => { viewer.show(dbIds); return text({ hidden: viewer.getAggregateHiddenNodes() }); }),

                this._tool('viewer_set_theming_color',
                    'Color objects with a theming color (a tint over their own material; leaves geometry and materials unchanged). Replaces any theming color already set on those objects.',
                    {
                        properties: {
                            dbIds: idsSchema,
                            color: { type: 'string', description: 'Hex color, e.g. "#ff0000" or "#f00"' },
                            intensity: { type: 'number', minimum: 0, maximum: 1, description: 'Strength of the tint, 0 to 1. Default 1.' },
                            recursive: { type: 'boolean', description: 'Also color all descendants of each object. Default false.' }
                        },
                        required: ['dbIds', 'color']
                    },
                    ({ dbIds, color, intensity = 1, recursive = false }) => {
                        if (!dbIds.length) return fail('dbIds is empty.');
                        const [r, g, b] = parseColor(color);
                        // The color is a Vector4 (r, g, b, intensity), all in [0, 1]; on v7 the math types come from three.js.
                        const Vector4 = (Autodesk.Viewing.Math && Autodesk.Viewing.Math.Vector4) || (window.THREE && window.THREE.Vector4);
                        if (!Vector4) return fail('This viewer build exposes no Vector4 type for theming colors.');
                        const model = viewer.getFirstModel();
                        for (const dbId of dbIds) viewer.setThemingColor(dbId, new Vector4(r, g, b, intensity), model, recursive);
                        return text({ colored: dbIds.length, color, intensity, recursive });
                    }),

                this._tool('viewer_clear_theming_colors',
                    'Remove theming colors set with viewer_set_theming_color from all objects of the model.',
                    {},
                    () => { viewer.clearThemingColors(viewer.getFirstModel()); return text('Done.'); }),

                this._tool('viewer_fit_to_view', 'Zoom to the given objects, or to the current selection, or to the whole model when none.',
                    { properties: { dbIds: idsSchema } },
                    ({ dbIds }) => { viewer.fitToView(dbIds && dbIds.length ? dbIds : undefined); return text('Done.'); }),

                this._tool('viewer_reset', 'Clear selection and theming colors, restore visibility and fit the whole model.',
                    {},
                    () => { viewer.showAll(); viewer.select([]); viewer.clearThemingColors(viewer.getFirstModel()); viewer.fitToView(); return text('Done.'); }),

                this._tool('viewer_load_extension', 'Load a viewer extension by id, e.g. Autodesk.Measure or Autodesk.Section.',
                    { properties: { extensionId: { type: 'string' }, options: { type: 'object' } }, required: ['extensionId'] },
                    async ({ extensionId, options }) => {
                        await viewer.loadExtension(extensionId, options);
                        return text({ loaded: extensionId });
                    }, { needsModel: false }),

                this._tool('viewer_unload_extension', 'Unload a viewer extension by id.',
                    { properties: { extensionId: { type: 'string' } }, required: ['extensionId'] },
                    ({ extensionId }) => text({ unloaded: viewer.unloadExtension(extensionId) }), { needsModel: false })
            ];
        }
    }

    Autodesk.Viewing.theExtensionManager.registerExtension('WebMCP', WebMCPExtension);
})();
