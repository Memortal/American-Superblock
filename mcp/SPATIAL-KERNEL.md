# MEMO Spatial Kernel v1

Space-first authoring research for American Superblock. Open the existing viewer, find the **MEMO BIM API** panel, then **OPEN SPATIAL KERNEL · ROOM PLAN**. Choose B1–B4 and a level. The dialog reads the actual live V-applied model; it does not replace the existing BIM geometry.

## Geometry contract

- Carrier: independent union of authored horizontal floor slab top profiles at the nominal storey elevation. Holes are preserved. Roofs, terraces, parking and sloped slabs are outside this first implementation.
- Candidates: existing IFCSPACE slices at nominal level + 0.8 ft; circulation slab surfaces supplement absent gallery space records. Overlap is explicitly classified as CONFLICT; uncovered carrier as UNRESOLVED. Source geometry outside the carrier and unsupported slab IDs are reported.
- Partition: polygon-clipping Boolean operations, 0.00001-ft input quantization, 0.01-sf area tolerance. Report uncovered, overlap, outside and unresolved areas separately. Geometric coverage does not imply a resolved architectural program.
- Apartment prototype: where a single simple apartment face fits, reserve a nominal four-foot private hall, then divide the remaining area into living/kitchen, bedroom and bath/utility. Require a shared hall edge at least three feet long for every proposed room; otherwise retain the original dwelling face. Candidate door centers are exported, not actual hosted doors.
- Shared boundary graph: group collinear segments and split at endpoints; atomic edges identify owning faces. It is a candidate wall graph, not a fully validated DCEL or physical wall model.
- JSON contains carrier, faces, areas, edges, candidate doors, source gaps/conflicts and diagnostics. SVG provides a schematic color-coded audit view.

## Tests

From the repository root: `node --test mcp/spatial-kernel.test.mjs`. Browser tests: install the existing MCP dependencies and Playwright Chromium, then run `cd mcp && node --test spatial-browser.test.mjs`. CI runs both. Test fixtures cover complete partitions, holes, overlapping claims, uncovered area, shared T-junction boundaries, loft slices, and room subdivision. The browser check exercises Building A levels 1 and 5.

## Not yet implemented

The floor slab carrier excludes air volumes and slabless triplex levels; explicit full storey envelope and void ownership is a future authoring layer. Existing core, office, retail, triplex and unsuitable apartment faces still need detailed room programs. Gaps are visible rather than given fictitious room names. Proposed apartment rooms do not guarantee daylight, clear dimensions, external entry, code compliance or egress. Wall thickness, openings, ceiling volumes, native Revit authoring, and replacement of the current architectural generator are not yet implemented.
