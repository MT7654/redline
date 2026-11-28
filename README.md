# Redline — Orbital Pursuit

Enable the microphone and tell Vector when to launch. Fly the suit in your own words. Tag Comet with Pulse, scan the holograms with Echo, shield against ring impacts, then ask for a rematch. Ask Vector what to do next at any point.

## Run

Use Node 22.12+ or Node 24. Install with `npm ci`, start with `npm run dev`, and open the URL Vite prints. Microphone access needs localhost or HTTPS. The server reads `INWORLD_API_KEY` and `OPENAI_API_KEY` from the ignored repository-root `.env`. Sites uses private runtime secrets with the same names.

Inworld Realtime transcribes the microphone. Common flight instructions take a local path. Other phrasing goes to OpenAI with a compact snapshot of the suit at the time of speaking. Only the game can execute a proposed action, subject to current targets, cooldowns, round and equipment. Marking all contacts acquires a group lock. A Pulse fires at the primary contact. An ordered scan and shot waits for Echo's return. **Dev input** uses the same interpreter for typed testing.

Vector reads the result through the voice mixer using locally buffered Inworld Fiona recordings. Comet speaks on a separate radio bus. Flight settings include individual levels, reduced motion and low graphics.

Completed transcripts also pass through a phase-aware soundalike check when exact controls do not match. For instance, the launch bay interprets “bas off” as “blast off”, and pursuit can recover “chase comment” as “chase Comet”. The visor shows the original and corrected words. A possible mishearing of the fire verb prompts for clarification. Run `node qa/speech-match.mjs` for the matching and near-miss cases.

## Build and verify

`npm run build` checks TypeScript, builds the Vite client, and packages the Sites Worker. `npm run preview` serves the build and local voice backend. Run `node --experimental-strip-types qa/recovery.mjs` for deterministic state checks. With the server running, `node qa/semantic.mjs http://127.0.0.1:5175` checks a set of flight and out-of-scope instructions through the configured OpenAI account. Browser QA scripts and evidence are in `qa/` and `evidence/`. The encounter specification is in `SPEC.md`.
