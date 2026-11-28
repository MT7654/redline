# Redline — Orbital Pursuit

Enable the microphone and tell Vector when to launch. Fly the suit in your own words. Hunt three rivals in 150 seconds. Comet has three health pips and splits into holograms after the first hit. Cinderwing has four and dives at the suit. Vesper has five and protects its core with a shell. Echo reveals Comet and opens Vesper. Ask Vector what to do next at any point.

## How Redline uses Inworld

**Pilot microphone.** When you enable the mic, the browser opens a WebRTC session with Inworld Realtime. Inworld's `inworld/inworld-stt-1` model streams the words it hears as you speak. Redline handles familiar controls locally and checks likely soundalikes against the current phase of flight. For a request like “put a bracket around every copy and cut the throttle to idle,” OpenAI interprets the Inworld transcript using the current suit state. The game validates each action before changing a lock, throttle setting or weapon. [Microphone session](src/voice.ts) · [Server-side authentication](server/worker.mjs) · [Command interpretation](src/intent.ts)

**Copilot and rival voices.** We used Inworld's flagship `inworld-tts-2` to record both characters. Vector has a composed flight-deck delivery, while Comet has a teasing rival-pilot delivery. Vector uses the **Fiona** voice for 93 short confirmations, warnings and status lines. When a lock succeeds, the game plays the matching confirmation immediately from a buffered recording. Comet uses the **Chip** voice for three rival radio calls. These recordings ship with the game, so replaying a round uses no additional speech-synthesis credits. [Vector generation script](scripts/render-copilot.mjs) · [Voice asset credits](ASSETS.md)

## Run

To audition the character voices in the browser, enable the microphone and wait for Vector’s welcome. Launch to hear Comet’s first fly-by, then tag him once to hear his challenge as the holograms split. Flight settings let you adjust the copilot and rival radio levels separately.

Use Node 22.12+ or Node 24. Install with `npm ci`, start with `npm run dev`, and open the URL Vite prints. Microphone access needs localhost or HTTPS. The server reads `INWORLD_API_KEY` and `OPENAI_API_KEY` from the ignored repository-root `.env`. Sites uses private runtime secrets with the same names.

Marking all contacts acquires a group lock. Each attack tags the primary contact. Say “fire a pulse ray” for a quick beam, “launch a missile” for a guided arc, or “shoot an energy blast” for a charged orb. You can also equip one first and say “fire” later. Each attack remembers its own color through the next round. Say “fire a violet missile,” “shoot an orange energy blast,” or choose a weapon and color in Flight settings. Blue, orange and purple also work as names for cyan, amber and violet. The three attacks share a recharge timer. Echo reveals the real rival, and an ordered scan and shot waits for the return. **Dev input** uses the same interpreter for typed testing.

The chase camera tracks Comet through overtakes and turns. Braking lets him cross ahead of the suit while the camera keeps his hull in view. A Pulse or missile hit takes one health pip. A direct energy blast takes two. A rival crossing the aim point can evade. Say “guard” when Vector warns of a strike. A guard costs 40 charge and regenerates at 12 points per second after a short delay. “Run it again” starts the next flight. Flight settings include separate voice and radio levels for Vector and Comet, reduced motion and low graphics.

When exact controls do not match, Redline checks stable streaming transcripts and final transcripts for soundalikes. A 60% similarity score puts a phrase on the candidate list. A match must also fit the flight state and beat the next distinct action before it can run early. A shot requires an explicit firing verb, a recognizable weapon and an existing lock to run early. For instance, the launch bay interprets “bas off” as “blast off”, and pursuit can recover “chase comment” as “chase Comet”. The visor shows the original and corrected words. A possible mishearing of the fire verb prompts for clarification. Run `node qa/speech-match.mjs` for the matching and near-miss cases.

## Build and verify

`npm run build` checks TypeScript, builds the Vite client, and packages the Sites Worker. `npm run preview` serves the build and local voice backend. Run `node --experimental-strip-types qa/recovery.mjs` for deterministic state checks. With the server running, `node qa/semantic.mjs http://127.0.0.1:5175` checks a set of flight and out-of-scope instructions through the configured OpenAI account. Browser QA scripts and evidence are in `qa/` and `evidence/`. The encounter specification is in `SPEC.md`.
