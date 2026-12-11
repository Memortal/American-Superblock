# MEMO BIM API v0.1.0

An independent, browser-compatible document model for computational architecture. The API lives in `docs/memo-bim-api.js` and `app/public/memo-bim-api.js`. It is not a clone of Autodesk Revit and does not yet serialize native RVT.

## Usage

```js
import { MEMO } from './memo-bim-api.js';

const doc = new MEMO.Document('Example');
doc.transaction('Create building', tx => {
  MEMO.Level.create(tx, {id:'L1', elevation:0});
  MEMO.Level.create(tx, {id:'L2', elevation:12});
  MEMO.WallType.create(tx, {id:'W6', thickness:0.5});
  MEMO.FloorType.create(tx, {id:'F9', thickness:0.75});
  MEMO.Wall.create(tx, {id:'wall-1',level:'L1',type:'W6',
    start:[0,0],end:[20,0],height:12});
  MEMO.Floor.create(tx, {id:'floor-1',level:'L2',type:'F9',
    boundary:[[0,0],[20,0],[20,20],[0,20]]});
  MEMO.Opening.create(tx, {id:'opening-1',host:'floor-1',
    boundary:[[5,5],[10,5],[10,10],[5,10]]});
});
doc.transaction('Change level', tx => tx.update('L2',{elevation:14}));
const json = await doc.export('json');
```

Lengths: feet. Coordinates: XY horizontal, Z up. Floor level plus offset refers to top of slab. Wall offset refers to base. Opening profiles must be strictly interior and disjoint. A stair is a straight-run parameter record, not a generated native Revit stair.

## Architecture and limits

- Document: ID-addressed records, snapshots, category queries, synchronous atomic transactions, dependency checks.
- Regeneration: level-relative placement, rectangular wall footprints, floor profiles with holes, analytical bounds, area and volume; straight stair rise/tread parameters. No arbitrary BRep Boolean operations, wall joins or general constraint solver.
- Superblock adapter: stores every selected source element and all its parts, reports duplicates, infers nominal level references from the source level index and floor height while retaining original part elevations. Simple rectangular wall and planar slab parts get authoring intents. Deformed or unsupported geometry is preserved as source data, never silently simplified or described as native RVT.
- Backend registration: `doc.registerBackend(format, writer)`; writer receives a document snapshot. Only JSON is built in. Calling `doc.export('rvt')` without an installed writer fails explicitly.
- Existing native RVT experimental bridge remains separate. Next implementation step: connect validated wall and stair intent records to the existing Tekton authoring stages and implement the native floor/hosted-family record constructors, with Revit save/reopen tests.

## Tests

With a recent Node.js version supporting ES modules (or equivalent module runner), run:

```sh
node --experimental-default-type=module docs/memo-bim-api.test.mjs
```

The fixture tests cover document creation, wall volume, slab volume with an opening, level regeneration, rollback on invalid dependencies and invalid openings, opening deletion, source scope and geometry classification, and asynchronous transaction rejection. These tests do not prove native RVT interoperability.

## Superblock integration

Select the entire model or a block under MEMO BIM API and click **EXPORT MEMO BIM DOCUMENT (.JSON)**. The exported snapshot includes the coverage report. This is a format-neutral authoring input, not an IFC or RVT file. No local Python service, template file or authoring ZIP is needed for this export.
