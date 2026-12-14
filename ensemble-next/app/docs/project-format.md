# .pfensemble · version 1

A file is a ZIP archive. Text is UTF-8. Relative paths are case-sensitive. Exports have a 320 MiB total limit. Named assets are referenced by SHA-256. The reader validates entries and reconstructs the project before replacing the active document. Hashes catch corruption. They are not signatures.

| Location | Contents |
| --- | --- |
| manifest.json | format = Patternflow Ensemble, version = 1, name, assets map from path to lowercase SHA-256 |
| project.json | name, author, description, license, source attribution, alternate visuals, optional normalized journey points and scene link flag |
| artwork/cover.webp | Optional project cover |
| visuals/main.glsl | Active shader source |
| visuals/settings.json | Name, panel or shader kind, four labels |
| sound/session.json | Track IDs and DSP roles, clip references and timing, synth step data, scene order, variation, looks, mix, macro home |
| sound/clips/HASH.bin | Original audio bytes. A clip has a path and a data URI MIME prefix. Identical content shares one entry |
| routing/nodes.json | Hub graph drawing, links and viewport plus computer bindings |
| panels/layout.json | Captured logical panel numbers, placement, wires, and available scene entries |
| panels/patterns/ | Optional .pfm modules and .json descriptors |
| panels/shows/ | Optional .pfs show tables |

**Bindings.** One source may address many destinations. A destination has one binding. Sources are k1 through k4 or cc:channel:number. Destinations are v1–v4, a1–a4, room, echo, tone, drive or track:ID. Min and max are normalized values, reversal swaps the endpoints. Track endpoints map to −60 through +6 dB. Smooth is in milliseconds. Hub graph execution and computer bindings have separate execution targets.

**Compatibility.** Import .pfsound, .pfm with a matching JSON sidecar, .pfs, raw .glsl, Nodes JSON or compatible GLSL slots in a screen deck. Legacy JavaScript graphics are skipped. Unsupported project versions stop before application. Imported modules require a separate device review. Capture reads available layout and panel scene data. An attached graph is separate from any opaque program already stored on a hardware scene. The device review restores compatible panel-only scenes to selected empty slots. Verify the panel pattern order first.

**Storage.** IndexedDB holds assets by digest and each local record's current recovery head plus up to ten explicit checkpoints. Restoring a checkpoint opens an independent copy. Auto-save follows document edits. Performance gestures are transient until captured, saved or exported. The saved knob positions become the home values in the next open. A .pfensemble export is the durable cross-device backup. File imports assign a new local record on first save.

**Sharing.** Open a bundled performance with `#christmas`, `#saturn`, `#neon` or `#origin`. These links always load the originals. To share edits, export a `.pfensemble` file. For a hosted project, append `#open=` followed by a percent-encoded direct public HTTPS URL. Ensemble asks before loading the asset. A shared file never includes the user's serial port selection, hardware binding, wireless credentials or browser storage. Review assets and credits before publishing.

