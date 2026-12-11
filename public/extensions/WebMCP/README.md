# WebMCP

[Demo](https://aps-extensions.autodesk.io/?extension=WebMCP)

Exposes the viewer to AI agents through [WebMCP](https://webmachinelearning.github.io/webmcp/) (`document.modelContext`). Agents running in a WebMCP-capable browser can discover the page's tools and drive the viewer.

## Usage

Load the extension. In a browser that implements `document.modelContext`, the agent sees these tools:

| Tool | Purpose |
| --- | --- |
| `get_viewer_skill` | Returns [SKILL.md](contents/SKILL.md), the skill that tells the agent how to use the Viewer SDK through the other tools. Agents should call it first. |
| `viewer_get_state` | Model, selection, isolated and hidden objects, loaded extensions |
| `viewer_search`, `viewer_get_properties`, `viewer_get_children` | Find and inspect objects |
| `viewer_select`, `viewer_isolate`, `viewer_hide`, `viewer_show`, `viewer_fit_to_view`, `viewer_reset` | Change what is shown |
| `viewer_set_theming_color`, `viewer_clear_theming_colors` | Color objects with `setThemingColor` (hex color, optional intensity and recursion) and clear the colors |
| `viewer_load_extension`, `viewer_unload_extension` | Manage viewer extensions |

Without `document.modelContext` the extension loads but registers nothing, and logs a warning.

Edit [SKILL.md](contents/SKILL.md) to change what agents are told; it is fetched on every call, so no rebuild is needed.

## Setup

Include the JS file on your page after the viewer and keep `SKILL.md` next to it, then load the `WebMCP` extension.

```xml
<script src="extensions/WebMCP/contents/main.js"></script>
```

```js
viewer.loadExtension('WebMCP');
```
