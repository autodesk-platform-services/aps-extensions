---
name: aps-viewer-webmcp
description: Inspect and control an Autodesk Platform Services (APS) Viewer page through the viewer_* WebMCP tools.
---

# Using the APS Viewer through WebMCP

The page hosts an APS Viewer. You cannot run arbitrary JavaScript; you act on it through the `viewer_*` tools, each a thin wrapper around one Viewer SDK call. Object ids are called **dbIds**: integers that identify elements in the loaded model.

## Workflow

1. `viewer_get_state` — check that a model is loaded and see what is selected, isolated or hidden. If it says no model is loaded, wait and retry; do not guess.
2. Find objects: `viewer_search` for text (e.g. a name, category or property value), or `viewer_get_children` to walk the model tree from the root.
3. Inspect: `viewer_get_properties` with a dbId.
4. Act: `viewer_select`, `viewer_isolate`, `viewer_hide`, `viewer_show`, `viewer_fit_to_view`, and `viewer_set_theming_color` to color objects.
5. Report back using object names from the properties, not only raw ids.
6. `viewer_reset` when the user wants the original view back.

## Tool to SDK mapping

| Tool | Viewer SDK call |
| --- | --- |
| viewer_search | `model.searchAsync(text, attributeNames)` |
| viewer_get_properties | `model.getPropertiesAsync(dbId)` |
| viewer_get_children | `(await model.getObjectTreeAsync()).enumNodeChildren(dbId, cb, false)` |
| viewer_select | `viewer.select(dbIds)` |
| viewer_isolate | `viewer.isolate(dbIds)` |
| viewer_hide / viewer_show | `viewer.hide(dbIds)` / `viewer.show(dbIds)` |
| viewer_fit_to_view | `viewer.fitToView(dbIds)` |
| viewer_set_theming_color | `viewer.setThemingColor(dbId, color, model, recursive)` per object |
| viewer_clear_theming_colors | `viewer.clearThemingColors(model)` |
| viewer_load_extension / viewer_unload_extension | `viewer.loadExtension(id, options)` / `viewer.unloadExtension(id)` |

## Rules of thumb

- The tools act on the first loaded model only.
- `viewer_set_theming_color` takes a hex color (`"#ff0000"`) and an optional `intensity` (0 to 1). It tints; it does not change materials. Setting a color again on the same object replaces the previous one. Use `recursive: true` to color a group and everything under it. For many objects with the same color, pass them in one call. `viewer_clear_theming_colors` removes every color; `viewer_reset` does too.
- Selecting, isolating and hiding change what the user sees. Say what you changed, and offer `viewer_reset`.
- `viewer_isolate` with `[]` shows everything again; `viewer_select` with `[]` clears the selection.
- Search can return many ids (thousands for a broad term). Narrow the query or pass `attributeNames` before acting on all of them.
- `viewer_get_children` returns only direct children. Leaf nodes are the actual geometry; parents are groupings.
- Property names and categories depend on the source format (Revit, Inventor, IFC, ...). Look at one object's properties before building a search around a property name.
- 2D sheets and 3D models share the tools, but a 2D view has no useful camera tools.
- Built-in extensions worth loading with `viewer_load_extension`: `Autodesk.Measure`, `Autodesk.Section`, `Autodesk.Explode`, `Autodesk.ModelStructure`, `Autodesk.PropertiesManager`. Loading adds UI for the user; it does not return data to you.
- A tool error is returned as text with `isError`. Read it, fix the arguments, and retry once; do not loop.

## Not available

These tools cover common read and navigation tasks only. They cannot edit the model, change materials, add markup, or load other models. Say so instead of improvising.
