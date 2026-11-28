# Redline asset manifest

Redline serves its Blender-built gauntlet, Comet and transfer gantry as local GLBs. The main scene uses metres as design units. Foreground armour renders with its own camera.

| Asset | Source and scale | Origin and permitted use |
|---|---|---|
| Pilot gauntlets | Editable models in `art/flight-hardware.blend`, reproducible source `art/build-flight-hardware.py` and game asset `public/models/gauntlet.glb`. The right and mirrored left assemblies share the exported geometry and use 0.69 scale in the visor camera. | Original flight glove with a tapered pressure bladder, layered forearm armour, bellows, articulated digits, extensor guides and recessed palm aperture. Created for Redline. |
| Comet | Editable source `art/comet.blend`, game asset `public/models/comet.glb`. Wingspan 6 m and hull length about 5 m. Nose points along local negative Z in Three.js. | Original racecraft with a clipped port wing, two-sided racing livery, petrol-blue canopy and paired titanium exhausts. The two holograms share the same geometry. Engine trails animate in Three.js. |
| Holograms and ejection seat | `src/fields.ts`. Decoys inherit Comet's full scale. Seat width about 0.73 m. | Original sliced displacement shader and pilot-seat assembly. Uses the game's own Comet geometry. |
| Launch bay | `src/shipyard.ts`, `shipyard`. Door pair 18.4 m across. Structural rib spacing 6.1 m. | Original modular sliding doors, rails, braces, floor wear, hatch stencils and practical lamps. Created for Redline. |
| Orbital arch and shipyard | `src/shipyard.ts`, `art/flight-hardware.blend` and `public/models/dock-gantry.glb`. Arch radius 18 m. The pressure vault and retractable transfer crane span about 11 m before the 1.63× instance scale. | Original crane, piston assemblies, radiator pack, inspection windows, trusses, 32 arch segments and distant station. Created for Redline. |
| Planet and sky | `src/shipyard.ts`, `public/textures/earth-clouds.webp` (3072×1536 surface), `public/textures/cloud-cover.webp` (4096×2048 cloud mask). Background radius 1,335 scene units. | Natural Earth III surface and fair-weather clouds by Tom Patterson. Converted from the WebGL Earth project’s 4K files and lit in the game with a separate atmospheric shell. The cloud dataset derives from NASA Blue Marble. [Source files](https://github.com/turban/webgl-earth/tree/master/images) · [Cloud data](https://www.shadedrelief.com/natural3/pages/clouds.html) · [Public-domain terms](https://www.shadedrelief.com/natural3/pages/use.html) |
| Surface finish and lighting | `src/hardware-finish.ts`, `src/armour.ts`, `src/arena.ts`. 256² generated brushed metal, weave and normal tiles, generated high-dynamic-range studio panorama and 1024² static shadow map. | Original procedural material and lighting setup. Blender bakes local cavity shading into vertex colors. Three.js and its helpers carry the MIT licence in `node_modules/three/LICENSE`. |
| Pulse, Echo, shield and hull effects | `src/arena.ts`, `src/fields.ts`. World-space Pulse and Echo, visor-space armour and damage arcs. | Original reusable geometry, timing and materials. Created for Redline. |
| Engines, suit feedback and warning audio | `src/audio.ts`. Synthesized with Web Audio at playback. | Original sound design for the game. |
| Launch poster | `public/textures/launch-bay.webp`. | WebP conversion of the game-rendered cockpit at `evidence/hardware/01-hangar.png`. Uses the same Redline assets as the live scene. |
| Vector copilot | `public/audio/vector.mp3`, `src/copilot-clips.json`. Mono MP3, 48 kHz. | 94 Inworld Fiona lines, generated with `inworld-tts-2` in balanced delivery mode. Acting cues give urgent warnings, calm flight confirmations and celebratory lines distinct deliveries. The game plays each response from the buffered file. Provider use follows the applicable Inworld account terms. |
| Comet radio | `public/audio/comet-launch.mp3`, `comet-split.mp3`, `comet-win.mp3`. Mono MP3, 48 kHz. | Three original takes of the supplied dialogue with Inworld's Chip catalog voice and `inworld-tts-2` in creative delivery mode. The direction moves from a dry opening question to a teasing challenge and a rueful concession. Provider use follows the applicable Inworld account terms. |

## Reproducing the voices

Install the locked dependencies with `npm ci` on Node 22.12 or later. Run `npm run audio:render` to generate takes using the repo-root `.env`. The renderer keeps lossless WAV takes in the machine's temporary directory and requests new synthesis only when the dialogue or synthesis settings change. Replaying the game uses the bundled MP3s. Inworld lists TTS 2 as its highest-quality model and documents how to steer its delivery. [Model catalog](https://docs.inworld.ai/tts/tts-models) · [Release notes](https://docs.inworld.ai/release-notes/tts)

The renderer uses the pinned `ffmpeg-static` binary. It trims leading silence, applies short edge fades, retains the native sample rate and encodes each output once. It gives Vector a small presence lift at 2.6 kHz and Comet a narrower radio tone. Per-take gain targets −18 and −19 LUFS respectively, with a −2 dBTP peak ceiling before encoding.

Run `npm run audio:check` to decode and inspect all 97 shipped cues and rebuild the stereo audition. Add `-- --transcribe` to send twenty-two representative excerpts of the encoded audio to Inworld STT for an independent word check, including all four missile and energy blast lines, all three attack colors, all three Comet calls, three rival warnings, Vesper’s arrival, the group missile confirmation, and guard and health reports. [Hear the audition](evidence/inworld-quality/audition.mp3) · [Per-cue measurements](evidence/inworld-quality/report.json) · [Transcriptions](evidence/inworld-quality/transcription.json)

## Flight hardware inspection

The Blender MCP built the two new editable assemblies in an isolated scene. The saved source file contains those two collections and 257 source objects. The original open scene was restored. Both GLBs contain exactly one node and one mesh, and every exported primitive includes the baked cavity color attribute.

| Assembly | Editable parts | Triangles | Material batches | GLB size |
|---|---:|---:|---:|---:|
| Flight gauntlet | 128 | 11,704 | 10 | 614,408 bytes |
| Transfer gantry | 129 | 9,304 | 8 | 728,628 bytes |

The earlier Comet fly-by at `evidence/blender/comet-after.png` and the updated camera study at `evidence/hardware/02-flyby.png` use boost at 2.92 seconds. The new wrist geometry leaves room for flexion. The darker finish picks up narrow warm highlights from the strip lights, while the cool planet fill separates the fins under Comet. The first study revealed a fragment shader compilation failure that hid the mapped Earth. After correcting it, the second pass restored both surface and clouds. The final pass increased cloud resolution, pulled the nearest cranes into the visible corridor and inspected both graphics tiers.

The armour study, braking pose, shield catch, low-tier frame and hangar lighting are saved at gameplay resolution in `evidence/hardware/`. The low tier shortens the corridor, reduces the number of crane instances and stars, and renders the 1280×720 viewport at 960×540.

## Blender fly-by inspection

Comet's 40 editable mesh parts export as one mesh with six material batches and 4,524 triangles. The GLB is 186,544 bytes. The two-sided paint fields carry the clipped-wing silhouette through the underside view. The nozzle outlets align with the animated Three.js plumes.

The matched 1280×720 pilot views in `evidence/blender/comet-before.png` and `comet-after.png` use the same boost speed, lighting and camera at 2.92 seconds. `comet-study-0001.png` shows the rear quarter under the studio lights saved in the Blender file.

## Original encounter inspection

The 1280×720 test renders in `evidence/assets/` use the game renderer and its final lighting. The dorsal/palm view shows the joint and cuff connections, surface bolts, vent recess and inset emitter. Comet's front and rear quarter views show the clipped wing, offset sail, cockpit and engine facing. The arch and bay stills show the assembled modules. The isolated test poses have no target labels.

The geometry inspection in `evidence/assets/geometry.json` checked the unit length of vertex normals and finite UV components on both opaque and emissive pieces of one assembled gauntlet, Comet, one door and the ring. All four passed. The satin-grain map uses repeating UVs. Decals have separate quad coordinates. Mirrored plates reverse their triangle winding during geometry batching.

The first encounter inspection found Comet could cross beyond the right edge and the gauntlet cuffs were cropped too high. The subsequent build centred the first fly-by and raised the wrists. A second inspection found small vent and stripe details embedded in the dorsal forearm plate. The final test render shows them above the ceramic surface. Forearms enter from the lower frame edge and render after a depth clear to keep the shipyard from cutting through the hands.

The muted contact sheet in `evidence/assets/muted-round.jpg` samples the automated local-controls round every two seconds. The doors open onto the track, both palm emitters turn toward the viewer during braking, three bodies diverge after contact, forearms move together at the shield catch, and Echo restores a single solid rival. Individual effect stills are in the local-controls evidence folder. This visual review used a development-input run. Voice and human playtest results are recorded separately.

## Guided tag skate and attack effects

The original Blender tag skate has a blunt rectangular scanner, ceramic service panels, machined collars and split swept fins. Its 35 editable parts are in `art/tag-skate.blend`. The game loads `public/models/tag-skate.glb`, one mesh with five material batches, 5,172 triangles and 280,924 bytes. Rebuild from the checkout with `blender --background --python art/build-tag-skate.py`.

The skate follows a curved flight path and leaves a two-layer exhaust trail. The Pulse ray maintains its width in screen pixels. The energy blast forms at the gauntlet, accelerates with a rotating plasma surface, and releases two expanding shock rings. Each attack supports cyan, amber and violet for its emitter, flight effect and impact. The six local gameplay stills in `evidence/attacks/` show each default attack in flight and at contact. They were captured through the game's development input in Chrome.

## In-flight camera inspection

The camera turns through the engagement during a boost overtake and orbits Comet when the pilot changes heading. `qa/attack-framing.mjs` tested both viewport edges and the near plane against 2,338 unique opaque vertices of the loaded Blender hull. All 3,472 geometry samples across 44 maneuver and viewport combinations stayed in frame. The smallest measured silhouette was 67 CSS pixels wide and the nearest vertex was 6.84 scene units from the camera. The checks covered 1280×720, 1024×768, 390×844 and 844×390. The individual bounds are in `evidence/attacks/framing.json`.

## Rival hunt

Cinderwing and Vesper were modeled in Blender. Their editable scenes, reproducible build script and exported gameplay models are in art/ and public/models/. Cinderwing uses 6,660 triangles. The living Vesper boss is generated by art/build-vesper.py. The editable armature and its animation actions are saved in art/vesper.blend and exported with the mesh to public/models/vesper.glb.
