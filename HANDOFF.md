# Handoff

State: 25 December 2026, evening. **Work is paused in the middle of a check.** Branch: `verify-duet`, made from `duet-work`. Nothing was merged. `main` does not exist yet, and nothing gets pushed to it without the owner's word.

## Checkpoint: go on here

The task: check everything that came with `duet-work`, fix what is wrong, finish what could not be checked there, run all tests, commit and push to `verify-duet`. Then update the private page, stop, and let the owner try it. Report in simple English: what was right, what was wrong, what was fixed, what to test.

### Where it stands

| Part | State |
|---|---|
| Reading every change; using the page in a real browser (Edge) at laptop and phone size | done, 31 findings, listed below |
| Engine and layout: `bench-sim.js`, `bench-lay.js`, `bench-help.js`, `probes.js` | fixed and tested |
| Screen: a new `src/bench-ui.js` and the bench part of `src/page.css` | written. Opens without errors at both sizes, light and dark. The empty bench, a finished OR circuit and the workshop look right. **Most controls have not been used by hand yet.** |
| Texts: Notes page, `BENCH-PLAN.md`, the older part of this file | not started |
| Page test and speed | not started |

`node test.js` and `node test-bench.js` pass. `test-bench-page.js` was not run after the screen changed. It will fail until step 3 is done.

### Next, in this order

**1. Use every control by hand** in a real browser, at 1536 × 730 and as a phone at 375 × 760, light and dark. Fix, commit, push.

- Drawer: search; place chips, parts with two legs, and boxes. They snap to holes and show where they will land.
- Wires: colours, Esc one step at a time, plug an end into another hole, bend.
- Edit: select an area, move, group, copy, paste, turn, label, delete, undo, redo. Ctrl+Z also right after pressing a button on the screen.
- Parts: sliders, switch, button held down, "Keep pressed", key of the supply.
- Time: run, stop, step, every speed, damage off.
- Meter in its 3 ways, probe "Away" 20 times out of 20, hint and then cause, "Explain".
- Projects: rename, open, delete the open one, import a file, a broken project, blocked storage.
- Guided builds 1 to 3, built right and built wrong.
- Workshop: all six versions and all questions; open the page again; a workshop bench that was changed; take a probe apart.
- Go to the Notes and come back.
- Phone: the first tap zooms in, two taps make a wire, a pinch adds nothing, one finger moves the view, the bench stays in sight while the panel scrolls, the menu is complete.

**2. Correct the texts.** Notes page (`src/page.html`, `src/main.js`), `BENCH-PLAN.md`, the older part of this file.

**3. Repair the tests.** `test-bench-page.js` looks for things that changed: lamps are now `.b-on` with an opacity (no more `.b-lens.lit` or `.b-glow`), the boxes of probe and meter are hidden instead of removed, the message after "Step" is different, project rows have a `<small>`, a click needs down and up. It must delete every project it makes. Then make one small script out of `browser/` that starts Edge or Chrome by itself and runs both page tests with a real mouse, keyboard and finger at both sizes.

**4. Run everything**, measure the speed with 10, 50 and 200 chips again, build, commit, push.

**5. Update the private page. Then stop and report.** No other chips, no 3D view of the bench, no probe parts 3 to 5 before the owner says so.

### How to look at it in a real browser

All in one PowerShell window. First a small server for this folder, then Edge without a window and with an empty profile of its own:

```powershell
$server = Start-Process node -ArgumentList 'browser/server.js' -PassThru -WindowStyle Hidden
```

```powershell
$edge = Start-Process "C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe" -PassThru -ArgumentList '--headless=new', '--remote-debugging-port=9341', "--user-data-dir=`"$env:TEMP\bench-edge`"", '--no-first-run', 'about:blank'
```

Look at the bench as a laptop, as a phone and in dark mode. The pictures go to a temporary folder, its name is printed at the end:

```powershell
node browser/look.js
```

Stop both at the end:

```powershell
Stop-Process -Id $edge.Id, $server.Id
```

`browser/hand.js` has the hands for own checks: click a hole by its name, press a control by its words, drag, tap, take a picture. `node browser/page-test.js laptop` (or `phone`) runs `test-bench-page.js`; a file name after it runs another test.

### What the check of `duet-work` found

Marks: **fixed** = fixed and tested. **new code** = changed in the new screen, still to be checked by hand. **open** = not touched yet.

1. open: `test-bench-page.js` fails in a real browser, 3 of 17 at both sizes. It leaves three projects behind.
2. open: that test sends made-up events and calls inner functions. It is not "as a person would".
3. new code: there was no switch that turns damage off, although the plan had a tick for it.
4. new code: at the slowest speed a gate delay was on the screen for only 10 ms.
5. fixed: 1 MΩ and 4.7 MΩ became 1000 Ω, and 2 MHz became 1 Hz, when a project was opened again.
6. new code: "Away" of the probe worked in 12 of 20 clicks.
7. new code: Esc did nothing after a choice in the drawer. Ctrl+Z did nothing after the Delete button.
8. new code: a chip could only be placed with the pointer between rows 9 and 10.
9. new code: the printed column numbers were one off, the row letters were missing.
10. new code: deleting the open project brought it back.
11. new code: undo turned back a switch that was flipped later. A click on the body of a switch did nothing.
12. new code: "Why isn't it working?" lost its answer when the named part was clicked.
13. new code: a project that could not be read was opened as empty and saved over.
14. new code: in the workshop, a touch button could rebuild the bench and delete the owner's additions.
15. new code: coming back from the Notes lost the view and started a stopped bench.
16. new code: 7 of the 78 wires of probe 6 could not be seen (two colours were missing).
17. new code: weak and strong LEDs looked the same. Lamps on the probe boxes looked dark when lit.
18. new code: wires ran behind boxes and over names, names stuck out, parts overlapped.
19. new code, phone: holes too small to hit, a pinch added a wire, one finger could not move the view, the panel was too wide, "Notes" was cut off, the lamps were out of sight while touching.
20. new code: an old error stayed in the message line.
21. new code: the pinout was cut off at the bottom.
22. new code: on a laptop, Run and Stop stood at the very bottom edge.
23. open: Notes page. Noise "up to about 0.16 V" is wrong, that is one standard deviation. "Buttons bounce for up to 5 ms" is wrong for this simulation: it is random, 1.5 ms on average and 6.2 ms at most. The sources of the bench have no links.
24. new code: a high output reads 3.77 V on its own, not "about 3.7 V".
25. new code: Export said "in your downloads" where downloads are blocked. A failed save said nothing.
26. fixed: boxes could be put on top of boards.
27. new code: sliders acted only on release, refused numbers stayed in the field, labels were hard to read in dark mode, the colour rings were wrong below 10 Ω and from 99.6 to 99.9, small parts had no names, nothing told how to bend a wire, no keys for run and step.
28. new code: "null" was printed in two places.
29. new code: part 1 of the probe did not show the voltages and currents that explain each lamp.
30. new code: the guides spoke of a red and a black rail. The board has + in red and − in blue.
31. new code: a tiny movement counted as a drag, and the wheel zoomed too fast.

**Good in `duet-work`:** wires coloured by level; the truth table check of guided build 2; an LED without a resistor gets warm, smokes, dies and stays dead; meter readings; pinout and live gates; export makes a real file; no errors in the console; the probe currents.

### Only on `open-bench`

The newest commit there (`843e1f8`) has unfinished work that is not in `duet-work`: a second drawing of the bench on a canvas (`src/bench-draw.js`) and another `src/bench-ui.js`. It never ran in a browser. The useful ideas are already in `verify-duet`. Do not merge it: both branches have a file with the same name.

---

**Everything below was written for `duet-work` and gets corrected in step 2.** Known to be wrong there: "No test fails" (see findings 1 and 2). Three.js comes from cdn.jsdelivr.net, not from cdnjs. Probe versions 5 and 6 on the fast clock need 1.3 to 1.5 seconds of computing for one second on the bench, so the bench runs slower than real time there, and says so.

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
- Nothing else. The private page on claude.ai is still the older version, without the bench.

## Rules for whoever goes on

- Commit and push after every step, to the branch the owner names (now `verify-duet`). Never push to `main`.
- Write down what you expect before you run a circuit. If the result differs, say so and keep both.
- Plain English, short sentences, every new term explained once. Own drawings and own words.
- Probes read the simulated state. The original probe is a real circuit and may disturb what it touches. The everyday probe is ideal and never does. The page has to say so.
