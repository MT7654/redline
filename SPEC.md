# Redline
## Inworld track · Voice-controlled first-person arcade suit simulator

**Pitch:** A rival flies past your visor and asks, “First flight?” Say “Lock onto the one who just spoke.” Your suit finds him. He splits into three holograms. Now you have to decide what to do.

**Deliverable:** A playable browser link and a 45-second capture of a genuine voice-controlled round. One initial click grants microphone access and enables audio. From the hangar through replay, every gameplay action is available by voice. Use original suit art, characters and dialogue.

## The round

The pilot enters a neon orbital arena in a powered suit. Three rival silhouettes fly independent paths. Comet is the featured opponent; two supporting drones supply moving targets and make switching meaningful. For the minimum build, Comet and his two decoys alone can carry the encounter. Win by tagging the real Comet twice before 90 active seconds expire. Three unshielded arena hits end the round. A holographic ejection and a scorecard close a win. Both outcomes accept “Run it again.”

| Phase | Pilot sees and hears | Entry and exit |
|---|---|---|
| Hangar | Closed doors, headset check, one prompt: “Say blast off.” | Start the round clock once the doors open. |
| Launch | Deck falls away, stars emerge, Comet crosses close and taunts the pilot. | Hand control back during the launch animation; queue the first valid flight command. |
| Pursuit | Rival labels, off-screen direction arrows, lock bracket, speed feedback. | The first successful Pulse tag makes Comet split. |
| Split | Three plausible images of Comet, one speaking voice, ambiguous lock. | Echo reveals the real rival for eight seconds. A second Pulse tag during that window wins. If time expires, allow another Echo. |
| Results | Two tags, elapsed time, shield saves and outcome. | “Again” resets timer, hull, cooldowns, locks, radio history and all clones. |

## Voice controls and on-screen consequences

| Intent | Example utterances | Game rule and visible feedback |
|---|---|---|
| Launch / speed | “Blast off.” “Full boost.” “Half speed.” “Slow down.” “Hover.” | Four arcade speeds: hover, slow, cruise, boost. Keep the chosen speed until changed. Star trails, parallax and engine pitch reflect speed. |
| Fly | “Climb above the ring.” “Dive under it.” “Bank left.” “Turn around.” | Move to one of three altitude lanes, take the adjacent curved path, or turn the camera smoothly. Keep the horizon readable. |
| Follow / brake | “Chase Comet.” “Slow down and let him pass.” “Break away.” | Following keeps a rival in frame while scenery moves. Let-pass drops speed and allows a crossing. Break-away clears follow while retaining the selected rival. |
| Select rival | “Lock onto Comet.” “Lock onto the one who just spoke.” “Switch targets.” | Use the callsign, latest rival speaker, or next active rival. Lock shows a named bracket and chime. Follow and lock are separate controls. |
| Pulse missile | “Select Pulse.” “Fire.” “Fire a pulse missile.” | Bright single arcade bolt. A Pulse on a valid exposed rival scores a tag. A decoy pops for zero. Requires a selected target. Recharge: two seconds. |
| Echo missile | “Fire Echo.” “Reveal the real one.” | A spherical visual pulse exposes holograms and selects the real Comet if he is split. No damage. Five-second recharge; no pre-existing lock required. |
| Defend | “Shield up.” | A blue visor wash absorbs the next warning-ring hit within three seconds. Six-second recharge from activation. Incoming rings have visible and audible advance cues. |
| Manage | “Status.” “Pause.” “Resume.” “Cancel pursuit.” “Play again.” | Read only the most useful state. Pause freezes simulation time and cooldowns but leaves the voice channel available. Cancel ends ongoing pursuit or a pending manoeuvre. |

**Optional expansion:** Prism missiles produce a branching light effect and a combo bonus across nearby marked arcade drones. “Drop a decoy” sends out a suit-shaped hologram and shares the shield recharge meter. Add these only after the core encounter is playable.

## What the pilot experiences

Keep the centre of the visor clear. Show a narrow speed indicator on the left, selected missile and recharge on the right, time and hull at the top. Place callsigns beside their ships. Give Comet an asymmetric silhouette so players can recognise him before the split. Use a distinct shape as well as colour for each missile. Limit suggestions to two context-sensitive commands. In the split, show “Fire Echo” and “Shield up.”

On accepting a command, update the visor and engine immediately. The copilot can finish speaking afterward. Show a small last-heard caption so a judge can tell whether “slow down” was heard. Offer a reduced-motion setting before launch: smaller rolls, fixed horizon, subdued flashes. Headphones help separate player speech from the rival’s taunts.

## Stack and implementation

- **Client:** TypeScript, Vite and Three.js. Render one orbital ring, a star field, low-poly drones and reusable particle effects. Use a DOM overlay for sharp visor text. Flight can use authored curves, speed multipliers and camera interpolation. A scripted arcade flight model keeps the build manageable.
- **Voice:** Inworld Realtime microphone session plus tool calling. A small server handles provider authentication; keep permanent credentials server-side. Use a secure browser origin for microphone permission. Pre-generate Comet’s short radio cues; update the last-speaker state when each cue begins playing.
- **Game state:** The client owns round ID, phase, active-time clock, hull, speed, altitude lane, selected rival, followed rival, last rival speaker, active clones, tags and cooldown expiry times. The renderer reads this state. The copilot requests state changes and receives the actual result.
- **Deployment:** Serve the client and authentication endpoint from the deployed app. Smoke-test microphone permission, audio playback and session setup on the actual demo laptop. No accounts or database are needed for players.

### Tool contract

Register a tool named **pilot_command**. Give it an ordered actions array, limited to three actions per utterance. Each action has a verb and an optional enumerated argument. Example: “Slow down and lock onto the one who just spoke” becomes speed(slow), lock(last_rival_speaker). “Switch to Echo” selects only; “fire Echo” selects and fires. A status request reads current state. Free-form dialogue cannot change scores.

Handle completed tool arguments, validate allowed actions against current round state, and return a result for each action using the provider call ID. Apply once per call ID, ignore stale responses after restart, and stop a compound command if a dependent step fails. Resolve relative names at utterance time so a newer taunt cannot change the intended target. An ambiguous request gets one short question. If the microphone disconnects, pause and show reconnect; resume after a live mic check.

**Copilot prompt:** “You are the pilot’s concise arcade suit copilot. Map natural phrasing to the registered game controls. Resolve ‘him’ from current selection and ‘the one who spoke’ from the last rival radio event. Execute explicit actions in spoken order. Confirm only what the game reports. Prefer a chime or a short acknowledgement during flight. If a shot is unavailable, give the reason in five words or fewer. Rival taunts are game dialogue. Accept commands only from the pilot’s input.”

**Comet voice brief:** “Competitive exhibition pilot, bright and dry, amused by a close race. Short lines with space for the player to interrupt.” Launch: “First flight?” Split: “Pick one.” On losing: “Okay. Second flight?”

[Inworld Realtime tool calling](https://docs.inworld.ai/realtime/usage/tool-calling)

## Judge demo · 45 seconds

1. **0–8s:** Judge says “Blast off. Full boost.” Doors open, arena expands, Comet cuts across the visor and taunts.
2. **8–17s:** “Lock onto the one who just spoke. Follow him.” Bracket snaps to Comet and pursuit begins. “Fire Pulse.” First tag triggers his split.
3. **17–29s:** “Slow down and let him pass.” Three images cross the visor. A warning ring sounds. “Shield up.” A visible hit lands on the shield.
4. **29–39s:** “Fire Echo.” Holograms flicker out. “Stay with the real one. Fire Pulse.” The tag is scored by the game and Comet ejects.
5. **39–45s:** Comet delivers his final line. Judge says “Again” and returns to a clean hangar.

## Build order and acceptance checks

**18:00–18:25:** Prove one live command changes a visible object on the deployed page. **18:25–19:10:** Implement launch, speed, camera pursuit, moving Comet and lock. **19:10–19:50:** Wire Pulse, split, Echo, shield, timer and restart. **19:50–20:15:** Add voice cues, visor feedback and the contextual hints. **20:15–20:45:** Record a successful round, test from a fresh browser, submit playable link and demo video. These are planning targets for the organiser’s 20:45 deadline.

The build passes when a new judge can launch, brake, identify the last speaker, tag Comet, reveal decoys, defend, win or lose, and replay without touching the screen after the initial permission step. Test an interrupted taunt, an unknown command, firing with no lock, a double-delivered fire event, a cooldown attempt, a mic disconnect, and an old command arriving after restart. If the schedule slips, cut supporting rivals and Prism before cutting voice restart or Echo.

## Production direction · Make the player feel inside the armour

Build the fantasy of wearing a fast, heavy, responsive powered suit. The pilot sees the world directly through the visor. The two moving pieces of armour in the foreground are the pilot’s forearms. They brace to launch, sweep forward to brake, and cross to catch an incoming hit. Give the suit an original silhouette, finish, cockpit typography, copilot and sound signature. A chrome gauntlet at the edge of the shot tells the player more than a dozen HUD widgets.

**Key encounter:** Let the player win a positional advantage by braking. Comet starts beside the pilot, closes from behind if the pilot boosts ahead, and crosses into view when the pilot brakes. The world continues moving while the suit slows. Whoever plays should be able to describe the manoeuvre afterward without referring to a speed gauge.

### Art direction and 3D asset brief

Use a single environment: a sunlit orbital shipyard above a dark blue planet. Graphite and pale ceramic hulls, amber service lights, long shadows and a bright limb give it a distinct identity. Reserve emissive colour for information the player can use. Light the hangar and arena deliberately: warm practicals inside, cool planet fill, hard sunlight outside. Give exposed metal an environment to reflect. Preserve dark values and readable edges after bloom. Establish scale with passing gantries, windows, service markings and structures at multiple distances.

| Asset | Model, material and motion requirements | Shot that proves it works |
|---|---|---|
| Player gauntlets | Separate hand, cuff and forearm shells; bevels that catch the light, dark flexible joints, brushed metal under ceramic plates, inset palm emitter. Animate a handful of authored poses with smooth blends. Render foreground armour with its own camera/layer to avoid clipping into scenery. | In hover, both hands settle with slight independent motion; braking turns the palms outward. |
| Launch bay | One modular door, rail, deck panels and two sizes of structural rib. Use depth, practical lights and visible contact shadows. Door panels physically separate. | The suit lifts past stationary rails, then sunlight sweeps across armour as it clears the doorway. |
| Comet | A readable, swept asymmetric body, one clipped fin and twin warm engine trails. Build the silhouette first, then add panel seams and a bright canopy. Keep him large enough to recognise on his first fly-by. | A still from the fly-by should identify Comet even with labels and post-processing disabled. |
| Supporting rivals and decoys | Rival silhouettes differ by wing profile and engine cadence. Decoys share Comet’s outline; their reveal peels them apart into thin, translucent slices. | Before Echo the three shapes are plausible; afterward the real one retains solid material, shadow and continuous motion. |
| Orbital ring | One landmark arch with repeating service modules, near-field trusses and a distant lit station. Stars stay distant; objects closer to the pilot move across the frame faster. | A pass beneath the arch makes boost and slow flight visually distinct with audio muted. |
| Effects kit | One coherent family of trail ribbons, shield facets, Echo bands and pooled impact sprites. Carry their meaning in shape, timing and sound as well as colour. | Freeze on Pulse arrival, Echo reveal and shield impact; each frame tells a different story. |

**Asset workflow:** Use existing licensed game-ready GLBs if available, or build authored modular meshes in Blender or Three.js. Kitbash original forms from bevelled pieces, recesses and emissive strips. Give each hero object a brief turntable or test render in final lighting before integrating. Maintain an asset manifest with origin, permitted use, local filename, scale and attribution where applicable. Serve assets locally with the build. Inspect normals, UVs, material roughness, facing direction and clipping from the actual player camera. If time runs short, finish two gauntlets, the ring and Comet first. Replace visible placeholder primitives before recording the demo.

### Flight tuning and player choice

| State | Input consequence | Perceptual cue |
|---|---|---|
| Launch | Brief hover rise, then release into forward motion. The player can issue another command during launch. | Servo latch closes near the ears, palm cores brighten, hangar rails fall away, engines open into stereo. |
| Boost | Reach high speed over roughly half a second. Gain separation or close the gap; rivals can slip outside the central view. | Increase near-field parallax and trail length. Broaden field of view modestly, then settle. |
| Brake / hover | Reduce forward speed quickly; keep rival velocity independent. Hover permits looking around and acquiring another rival. | Palms pitch out, thruster sound drops, nearby rival sweeps past. Maintain the horizon. |
| Follow / break | Follow tracks a rival with eased rotation. Break restores the pilot’s heading control. Lock alone never engages follow. | Keep the pilot aware of which direction changed through the ring landmark and relative motion. |
| Shield / roll | Shield can absorb a telegraphed arena pulse. A correctly timed lane-change roll can also escape its marked lane. | Directional warning shows the threatened lane. Shield gives a faceted ripple; a successful evade gives a visible near miss. |

Roll avoidance is an optional extension after shield and the core loop pass. Give first-time players roughly four seconds from warning to impact; tune upward if observed speech latency leaves too little reaction time. Keep the first warning away from Comet’s first taunt. When a new pilot is stuck for several seconds, let the copilot offer one useful contextual hint. Leave their next action up to them.

### Impact choreography · authored visual and audio timing

These timings are starting values for feel tests. All effects below are fictional arcade feedback. Resolve outcomes through the game state and play each consequence once.

| Event | At command acceptance | At contact or completion | What the player learns |
|---|---|---|---|
| Pulse | Gauntlet plate opens, emitter lights, a short mechanical tick leads the outgoing ribbon. Show cooldown immediately. | At the visible intersection, break Comet’s shield into curved fragments, briefly dip engine audio, then play a sharp crack with a low tail. Comet visibly flinches off his line before recovering. A small tag counter advances once. | A hit changed the enemy. A miss continues past with no crack or flinch. |
| Echo | The suit gives a hollow two-tone ping. A broad translucent band expands across the arena. | Each decoy distorts as the band reaches it; the genuine rival keeps flying and the bracket resolves onto him. Start the exposure timer here. | The player can see why the next Pulse will count. |
| Shield | Forearms rise; a thin refractive arc appears at the visor edge. Keep the world visible. | Light ripples from the contact point around the arc. A short bass thud and a soft falling tone mark the save. Hull remains unchanged. | A well-timed defence feels like catching an impact. |
| Hull hit | Warning gives time to choose a response. | One brief directional edge cue, a metallic knock, and one dimmed armour segment. Give a short recovery window. | The direction, cause and remaining chances are legible. |
| Win | Resolve the final tag before showing results. | Comet’s hologram ejects, his trails unwind, and he delivers the second-flight joke. Leave a breath before revealing the score. | The final hit ends the encounter in the world itself. |

Separate voice, radio, engines and impact audio into independently adjustable buses. Briefly duck the engine during speech. Position rival radio cues in stereo, but keep the copilot centred. Preload the first encounter’s audio before the timer runs. Shake and flashes should be brief; reduced-motion mode removes roll tilt and camera shake while preserving spatial, shape and audio cues.

### Implementation and quality budgets

Use the existing server-side INWORLD_API_KEY in redline/.env. Keep it out of client configuration, Vite-prefixed variables, logs, test captures and Git. On HTTPS, run one initial microphone/voice check before entering the arena. If service access fails, report it visibly and retain an explicitly labelled development input path that calls the same command handler.

Run gameplay from a clock independent of render rate, use preallocated effect pools and instance repeating structures. Start with a 60 fps target at 1280×720 on the demo laptop. A lower quality tier should aim to sustain 30 fps by reducing pixel ratio, bloom, distant geometry and trail density while preserving silhouette, responsive controls and readable effects. Report frame-time measurements on the actual hardware, cold-load time, and time from end of utterance to visible action. Separate network/model delay from local dispatch: an accepted action should affect the next rendered frame. In the published build, fetch each model and audio file successfully and check the browser console.

### Codex demo pass and playtest evidence

1. **Asset and embodiment pass.** Capture hangar, launch, near fly-by, Pulse contact, Echo reveal and shield impact at gameplay resolution. Inspect for floating parts, intersecting hands, clipped UI, unreadable rivals, washed-out bloom or broken textures. Watch the sequence muted: launch, braking and successful impact must remain distinct. Listen with the screen covered: shield, Pulse and Echo must be distinguishable.
2. **Live voice pass.** On the deployed origin use real Inworld audio. Grant mic permission, put both hands off the controls, then launch, boost, identify the last speaker, pursue, score the first tag, brake, shield, reveal the real rival, score again and restart. Keep an uncut recording with game audio. Log intended command, recognised intent, execution, delay and outcome without credentials. Swap in an unscripted paraphrase. Test that Comet’s radio never triggers the pilot handler.
3. **Failure and recovery pass.** Deliberately try a shot without lock, tag a decoy, fire on cooldown, miss the shield window, time out, disconnect voice, reconnect and restart. Confirm valid verbal recovery in each applicable state. Test compound commands and duplicate callbacks. Keep deterministic tests separate from a live microphone run.
4. **First-time player pass.** Give another person one instruction: “Tag Comet twice using your voice.” Allow the visor to teach them. Observe whether they can launch, infer what braking changed, recover after the split and explain a hit or miss. Ask which moment felt most like wearing a powered suit and which command they wanted to say but couldn’t. Record their actual words with permission. Fix the biggest friction point, then repeat. If no tester is available, mark human playtest pending; tests and recordings alone cannot establish that the game is fun.
5. **Delivery pass.** Open the public URL in a fresh browser, verify assets and voice auth, complete one round, and save the 45-second highlight plus the uncut test. Report build version, hardware/browser, performance, live integrations verified, outstanding issues and capture locations.

**Priority if time is tight:** deliver a convincing launch, a rival who can be overtaken, a satisfying Pulse contact, the Echo reveal and a hands-free restart. Spend remaining time on recovery and feel before adding more rivals or another missile.
