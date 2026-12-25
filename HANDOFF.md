# Handoff

State: 25 December 2026, evening. All work is on the branch `open-bench`. `main` does not exist yet, and nothing gets pushed to it without the owner's word.

## What this is

One web page, `index.html`, that teaches electronics, logic gates, an 8-bit computer and Bluetooth by simulating them. Two things are being added:

1. **An open bench**: an endless workbench with real breadboard rules. Wrong wiring gives the wrong result it would give in real life.
2. **A logic probe**: the owner's own two-wire probe, built from real parts, and five improvements of it.

The full list of what was asked for, with ticks, is in `BENCH-PLAN.md`. Read it before going on.

## Done

- The older pages: electronics, gates to memory, the 8-bit computer, Bluetooth, two 3D views, notes with sources. Finished and tested. They must stay as they are.
- `src/bench-sim.js`: the simulation behind the bench. Voltages and currents, gate delays, floating inputs, fights, heat and damage, switch bounce, noise, capacitors, clocks, comparators, and parts with a circuit inside.
- `src/chips/`: one data file per chip. 74LS00 02 04 08 32 86, LM339, a clock module.
- `src/bench-help.js`: circuits as text, "Explain what is happening here", "Why isn't it working?" (hint first, then the cause), and the checks for guided builds 1 to 3.
- `mistakes.js`: 29 typical wiring mistakes with the expected result, written before the first run.
- `src/probes.js`: the probe in six versions as real circuits, and a box with nine points to try them on. All 60 readings match the table in `probe-expect.js`, which was written before the first run (`probe-first-run.txt`).

## Left, in this order

1. Finish the tests of the probe (see Known problems).
2. `src/bench-ui.js`: the bench itself. Nothing of it exists yet: no drawing, no wiring, no saving. Then a "Bench" entry in `src/page.html` and `src/main.js`, styles in `src/page.css`, and the new files in `build.js`.
3. Guided builds 1 to 3 and the probe workshop (guess first, try, then the next version) on the bench.
4. `test-bench-page.js`: click through every control at laptop and phone size. Measure the speed with 10, 50 and 200 chips in the browser.
5. Extend the Notes page: simplifications, sources, checks for the bench and the probe.
6. Update the private page on claude.ai. **Then stop and let the owner try it.**
7. Only after approval: the other chips, own chips, logic analyser, the other guided builds, finished circuits, 3D view of the bench, and parts 3 to 5 of the probe.

## Run the site

`index.html` is complete and needs no build and no internet, except for the 3D views, which load Three.js from cdnjs. Open it in a browser, or serve the folder:

```powershell
python -m http.server 8798
```

Then open http://localhost:8798. After a change in `src/`, build it again:

```powershell
node build.js
```

`index.html` in this branch is still the finished older version. The bench is not in it yet.

## Test

Node is enough, there is nothing to install.

```powershell
node test.js
```

```powershell
node test-bench.js
```

- `test.js`: the older pages, 31 groups of checks, a few seconds.
- `test-bench.js`: the bench and the probe, about two minutes. A word after it runs only the tests with that word in their name: `node test-bench.js probe`.
- `test-page.js`: the older pages in a browser. Serve the folder, open the page and run `(await import('./test-page.js')).default()` in the console.

## Known problems

- `test-bench.js`, "Capacitor: charges and empties": fails by about 2 %. The voltage of a capacitor is read up to one time step late. `run()` in `bench-sim.js` has to bring such groups to the present moment at its end.
- `test-bench.js`, "Probe: clocks from 1 to 100,000": the check of the single pulse averages over the ten seconds before it, so it fails although the circuit works. Call `harvest()` first. It is also slow at 100,000 swings per second.
- Probe versions 5 and 6 on a clock of 10,000 swings per second take almost one second of computing for one second on the bench.
- Probe versions 5 and 6 take a clock of about 150 swings per second, in step with their own nudge, for a floating wire. That is a real weakness of the circuit, not a bug. The page should say so.
- Not tested: a real phone, a screen reader, browsers other than Chrome.

## Only on the laptop

- `../.claude/launch.json`, one folder above this one: starts the server above from the Claude app. Not needed elsewhere.
- Text copies of the datasheets, in a temporary folder. They belong to the manufacturers, so they are not in this repository. The links are in the chip files and in `BENCH-PLAN.md`.
- Nothing else. The page on claude.ai ("8-bit computer and Bluetooth simulator", private) is the same as `index.html` here.

## Rules for whoever goes on

- Commit and push to `open-bench` after every step. Never push to `main`.
- Write down what you expect before you run a circuit. If the result differs, say so and keep both.
- Plain English, short sentences, every new term explained once. Own drawings and own words.
- Probes read the simulated state. The original probe is a real circuit and may disturb what it touches. The everyday probe is ideal and never does. The page has to say so.
