# Handoff

State: 25 December 2026. The bench is finished up to the point where the owner tries it. That work is on the branch `duet-work`, made from `open-bench` (newest commit there: "Layout rules for the bench"). `open-bench` itself is unchanged. `main` does not exist yet, and nothing gets pushed to it without the owner's word.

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

1. (done) The tests of the probe.
2. (done, duet-work) `src/bench-ui.js`: the bench itself. Drawing, wiring, editing, undo, saving, projects, probe, meter, clock control, damage, explanations. A "Bench" entry in the menu, styles at the end of `src/page.css`, the bench files in `build.js`. `src/bench-lay.js` does the placing, routing, moving and file checks.
3. (done, duet-work) Guided builds 1 to 3 and the probe workshop (guess first, try, then the next version), in the side panel of the bench.
4. (done in a simulated browser) `test-bench-page.js`: 17 tests that use every control, at laptop and phone width, and the speed with 10, 50 and 200 chips. It has run under jsdom, not yet in a real browser. Run it in Chrome before trusting the speed numbers.
5. (done, duet-work) The Notes page: simplifications, numbers, checks and sources for the bench and the probe.
6. Update the private page on claude.ai. **Then stop and let the owner try it.**
7. Only after approval: the other chips, own chips, logic analyser, the other guided builds, finished circuits, 3D view of the bench, and parts 3 to 5 of the probe.

## The bench in one paragraph

`benchPart(root)` in `src/bench-ui.js` keeps a list of items (the same format as `bench-lay.js` and the files), a `Bench` from `bench-sim.js`, and an undo stack of earlier lists. Every edit makes a new list, which is loaded into the simulation and drawn again. While the bench runs, only LEDs, lamps, heat, the probe and the meter are updated each frame. Switches and buttons do not go into undo. Projects are kept in localStorage under `bench8.bench.*`. The function returns a small handle that `test-bench-page.js` uses (`window.bench.openBench`).

## Run the site

`index.html` is complete and needs no build and no internet, except for the 3D views, which load Three.js from cdnjs. Open it in a browser, or serve the folder:

```powershell
python -m http.server 8798
```

Then open http://localhost:8798. After a change in `src/`, build it again:

```powershell
node build.js
```

`index.html` in `duet-work` has the bench. In `open-bench` it is still the older version.

## Test

Node is enough, there is nothing to install.

```powershell
node test.js
```

```powershell
node test-bench.js
```

- `test.js`: the older pages, 31 groups of checks, a few seconds.
- `test-bench.js`: the bench and the probe, about 30 seconds. A word after it runs only the tests with that word in their name: `node test-bench.js probe`.
- `test-page.js`: the older pages in a browser. Serve the folder, open the page and run `(await import('./test-page.js')).default()` in the console.
- `test-bench-page.js`: the bench in a browser, the same way: `(await import('./test-bench-page.js')).default()`. It makes projects called "Test: ..." and deletes them at the end.

## Known problems

- No test fails: `node test.js`, `node test-bench.js`, and `test-bench-page.js` under jsdom.
- The bench has not been opened in a real browser yet: it was built and tested in a cloud session without one. Look first at drawing details (text sizes, glow, smoke), the pointer on a touch screen, and the speed.
- Speed under jsdom, with the ring oscillators of `test-bench.js` (the worst case): a change in the wiring takes about 20 ms with 10 chips, 100 ms with 50 and 400 ms with 200; a full redraw about the same. Dragging moves only the selected parts on the page, so it stays smooth; dropping costs one change.
- Downloads are blocked inside the claude.ai page frame, so "Export as a file" may do nothing there. "Copy as text" is the way out.
- Probe versions 5 and 6 on a clock of 10,000 swings per second take almost one second of computing for one second on the bench.
- Not tested: a real phone, a screen reader, browsers other than Chrome.

## Only on the laptop

- `../.claude/launch.json`, one folder above this one: starts the server above from the Claude app. Not needed elsewhere.
- Text copies of the datasheets, in a temporary folder. They belong to the manufacturers, so they are not in this repository. The links are in the chip files and in `BENCH-PLAN.md`.
- Nothing else. The page on claude.ai ("8-bit computer and Bluetooth simulator", private) is the same as `index.html` here.

## Rules for whoever goes on

- Commit and push after every step, to the branch the owner names (now `duet-work`). Never push to `main`.
- Write down what you expect before you run a circuit. If the result differs, say so and keep both.
- Plain English, short sentences, every new term explained once. Own drawings and own words.
- Probes read the simulated state. The original probe is a real circuit and may disturb what it touches. The everyday probe is ideal and never does. The page has to say so.
