# Native Revit export — floor pilot

The existing IFC remains a coordination export. Use **Export Native Revit Floors** in the model to download a slab-only JSON package; current building selection scopes the package (All = all slab records). Existing geometry JSON also works. This is not an RVT file. The accompanying Revit 2027 add-in creates actual Autodesk.Revit.DB.Floor system-family instances using Floor.Create, native boundary loops and openings, named thickness types and level offsets.

## Setup
1. Install Revit 2027 and .NET 10 SDK on Windows. Close Revit.
2. From this folder run PowerShell: `powershell -ExecutionPolicy RemoteSigned -File .\install.ps1`. If Windows blocks downloaded scripts, inspect the script and unblock only this file using Unblock-File before retrying. Keep the compiled folder in place.
3. Open Revit in a new architectural project, optionally link the IFC origin-to-origin for reference. Do not import onto an opened IFC model containing overlapping elements.
4. Download the package from the Superblock model. For the first trial select Building A/B1.
5. Add-Ins > External Tools > MEMO Import Native Floors; select JSON; approve creation.
6. Select a generated floor: confirm type selector, Edit Boundary, compound thickness, openings, and elevation. Change type on one test instance. Inspect the text report in the Windows temporary folder; save as RVT.

## Design choices and limits
- World coordinates follow the IFC exporter: Revit X=source x, Y=-source plan y, Z=z in feet. Source z is the bottom of the solid, so floor top is z+height. Verify against the linked model and project origin.
- Source level is zero-based, storey elevation = raw level × floorHeight. Existing levels at the same project elevation are reused. Revit view creation is not included.
- One native floor per valid slab part; outer polygon and holes preserved without approximation. Existing MEMO comment IDs are skipped (not updated). Any unsupported loft, slope or short edge is explicitly logged; no placeholder is created.
- All horizontal IFCSLAB roles are candidates, including terraces, roofs and paving; they are architectural floors in this pilot, not certified roof/structural systems. One schematic layer represents the exported thickness; materials and assemblies require design input.
- No imported elements are deleted. Original IFC and source model are unchanged. No walls, columns, doors, stairs, MEP or automatic synchronization yet.
- Source implementation only: must compile and be tested with Revit 2027 locally. Validate with one slab before full-building import. Check overlap, openings, slab type, elevation, geometry, and source IDs before use.
