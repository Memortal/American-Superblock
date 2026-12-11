# Browser RVT authoring assets

This folder is served by the public GitHub Pages site. Only upload files you have permission to redistribute publicly. The browser will try these exact filenames automatically when local/saved setup files are absent:

- `tekton-runtime.zip`: minimal runtime subset of the supplied Tekton archive, SHA-256 `48b74f54f1192136e83f665907cd015488d976a4674575d55fef52391c0d86db`.
- `StairSamples.rvt`: original reference seed, SHA-256 `7e7ea827c72c7ae18648d54a402c39d761d9948dd6a51ce590144b4944bf4c26`.
- `MEMO_Superblock_Native_Export_Engine_v2.0.zip`: original v2.0 engine source archive. Must be trusted by the site owner; the browser executes its Python code.

The assets are not included in this commit. Tekton's upstream repository is public but no top-level redistribution license was found in the supplied archive. Confirm redistribution permission and template provenance before uploading. Local browser setup remains available as a private alternative. The browser exporter is experimental hybrid RVT + IFC, not complete native RVT.
