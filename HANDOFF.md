# Handoff

State: 26 December 2026. Branch `verify-duet`, made from `duet-work`. Nothing was merged. There is no `main` yet, and nothing gets pushed to it without the owner's word.

**The work stops here on purpose.** The open bench and parts 1 and 2 of the probe are ready. The owner asked for two additions before the test: the NE555 timer with two circuits, and circuits that can be saved under a name and used again. Both are ready. The owner tests first. Nothing else gets built before that.

## The owner's test

`TEST-GUIDE.html` tells the owner what to do, how to do it and what should happen. Open it with a double click. It is one file with its pictures inside and works without internet, so it can be used during a power cut.

- Tests 1 to 5 are the main ones: build a lamp by hand, ruin it, the original probe, the five better probes, a real phone. They take about 45 minutes. Tests 6 to 15 are extra; 13 and 14 are the NE555, 15 is a saved block.
- Each test gets "Good" or "Problem" and a note. The answers stay in the browser. "Copy my results" makes a text for the chat.
- Every step was followed in Edge, with `index.html` opened as a file, and did what the guide says. Two tests need a person: number 5, because no real phone was available, and number 11, "Something of your own".

When the results come: repair the problems on this branch first. Go on with "Left" only when the owner has written "Approved".

## Done

- The older pages: electronics, gates to memory, the 8-bit computer, Bluetooth, two 3D views, notes. Unchanged, except for the notes, which now cover the bench, too.
- **The open bench.** Breadboards with real rules, wires, 74LS00 02 04 08 32 86, LEDs, resistors, capacitors, diodes, potentiometers, switches, buttons, supplies, clocks. Wrong wiring gives the wrong result of real life, including heat, smoke and dead parts. Undo, copy with wiring, groups, labels, many projects, files, a meter, a probe that never disturbs, explanations only on demand, guided builds 1 to 3.
- **The NE555 timer,** `src/chips/NE555.js`, with guided builds 4 (blinks by itself) and 5 (one pulse per press). Its limits, voltages and currents are those of the TI datasheet SLFS022K, and its times follow the formulas there to about 3 %.
- **My blocks,** in the drawer. A block is one or more whole breadboards with everything plugged into them, kept under a name in this browser and put into any project as a copy with new names. A wire that leaves the boards stays behind.
- **The chips of Ben Eater's 8-bit computer,** all in the drawer: 74LS76 107 138 139 157 161 173 189 245 273 283, 74HC595 and the EEPROM 28C16, whose bytes are typed in on the Part tab. How a chip with a memory is written: `src/chips/README.md`. Still missing for his computer: the 7-segment displays.
- **The probe, parts 1 and 2.** The original two-wire probe from real parts, and five improvements, each a real circuit that can be opened. A question before each step.

`BENCH-PLAN.md` has the full list of what was asked for, with ticks, and where the numbers come from.

## Left, only after the owner says so

1. The other chips, own chips, a logic analyser, the other guided builds (adder to RAM), finished circuits, a 3D view of the bench, the full 8-bit computer on the bench.
2. Parts 3 to 5 of the probe: the everyday probe, three new ideas to choose from, "Find the fault".

## Run the site

`index.html` is complete. Open it with a double click. It needs no internet, except for the 3D views, which load Three.js 0.147 from cdn.jsdelivr.net.

After a change in `src/`, build it again:

```powershell
node build.js
```

## Test

Nothing has to be installed besides Node 22 or newer, and Edge or Chrome for the last one.

```powershell
node test.js
```

```powershell
node test-bench.js
```

```powershell
node test-browser.js
```

- `test.js`: the older pages, 31 groups of checks, a few seconds.
- `test-bench.js`: the simulation behind the bench and the probe, about 30 seconds. Every chip on every input, 29 wiring mistakes with the result written down before the first run, 60 probe readings, layout, speed.
- `test-browser.js`: the finished page in a real browser, about 10 minutes. It starts Edge or Chrome by itself, without a window, and works with real mouse, key and finger input at laptop size (1536 × 730) and phone size (375 × 760). At the end it prints the folder with its pictures. If it finds no browser, put the full path of one into the environment variable `BROWSER`.
- A word after the last two runs only the tests with that word in their name: `node test-browser.js phone`.

Last full run, 26 December 2026: `test.js` and `test-bench.js` passed, and all 39 tests of `test-browser.js` passed in Edge.

To see whether `test-browser.js` can fail at all, the page was broken on purpose in 13 ways, one at a time. It noticed 12. The test that missed one was made stricter, and now it notices all 13.

## Speed

Measured by `test-browser.js` in Edge on the owner's laptop. The circuits are rings of inverters that all swing as fast as they can. That is the worst case: a normal circuit changes far less often.

| Chips | Laptop: one wire more or less | Laptop: pictures per second | Phone size, four times slower: one wire | Phone size, four times slower: pictures per second |
|---|---|---|---|---|
| 10 | 4 ms | 60 | 17 ms | 48 |
| 50 | 20 ms | 60 | 57 ms | 25 |
| 200 | 66 ms | 50 | 182 ms | 30 |

An empty bench runs at 60 pictures per second. The laptop works out 1.7 to 3.7 million gate changes per second. These rings need far more, so bench time slows down to less than 1 % there, and the page says so. When other programs are busy, all of this can take twice as long. "Four times slower" is a brake in the test browser, not a real phone.

## Known problems

- **Not tested:** a real phone, a screen reader, other browsers than Edge. The phone tests use a phone-sized window with real touch input, on a laptop.
- Probe versions 5 and 6 on the fast clock need more computing than this laptop has: bench time runs at about half speed there, and the page says so.
- "Export as a file" may be blocked where the page runs inside another page. "Copy as text" is the way out.
- What the simulation leaves out is listed on the Notes page under "What is simplified".

## Only on the laptop

- `../.claude/launch.json`, one folder above this one, starts a small server for this page from the Claude app. Not needed elsewhere.
- Nothing else.

## The bench in one paragraph

`benchPart(root)` in `src/bench-ui.js` keeps a list of items (the same format as in files and in `bench-lay.js`), a `Bench` from `bench-sim.js`, and an undo stack of earlier lists. Every edit makes a new list, which is loaded into the simulation and drawn again. While the bench runs, only lamps, heat, contacts, the probe and the meter are updated in each picture. Switches, knobs and the key of the supply work the circuit and are no undo steps. Projects are kept in localStorage under `bench8.bench.*`. The function returns a small handle, `window.bench.openBench`, which `test-browser.js` uses to look at the state and to put down test circuits.

## The check of `duet-work`

### What was right

The engine, the layout rules and the data for the chips needed few repairs. Good on the screen: wires coloured by level, the truth table check of guided build 2, an LED without a resistor that smokes and dies, the readings of the meter, pinout and live gates, export as a real file, an empty console. The currents of all probes were right.

### What was wrong

Its report said that no test fails and that every control was tested as a person would use it. In a real browser 3 of its 17 page tests failed. The test sent made-up events and called inner functions, so it could not see most of the faults below. It is replaced by `test-browser.js`.

All of these are fixed and were checked again in the browser:

1. The page test left three projects behind.
2. No switch turned damage off, although the plan had a tick for it.
3. At the slowest speed a gate delay was on the screen for only 10 ms.
4. 1 MΩ and 4.7 MΩ became 1,000 Ω, and 2 MHz became 1 Hz, when a project was opened again.
5. "Away" of the probe worked in 12 of 20 clicks.
6. Esc did nothing after a choice in the drawer. Ctrl+Z did nothing after the Delete button.
7. A chip could only be placed with the pointer between rows 9 and 10.
8. The printed column numbers were one off, and the row letters were missing.
9. Deleting the open project brought it back.
10. Undo turned back a switch that was flipped later. A click on the body of a switch did nothing.
11. "Why isn't it working?" lost its answer when the named part was clicked.
12. A project that could not be read was opened as empty and saved over.
13. In the workshop, a touch button could rebuild the bench and delete the owner's additions.
14. Coming back from the Notes lost the view and started a stopped bench.
15. 7 of the 78 wires of probe 6 could not be seen: two colours were missing.
16. Weak and strong LEDs looked the same. Lamps on the probe boxes looked dark when lit.
17. Wires ran behind boxes and over names, names stuck out, parts overlapped, boxes could be put on top of boards.
18. Phone: holes too small to hit, a pinch added a wire, one finger could not move the view, the panel was too wide, "Notes" was cut off, the lamps were out of sight while touching.
19. An old error stayed in the message line. The pinout was cut off at the bottom. Run and Stop stood at the very bottom edge of a laptop screen.
20. Notes: noise and bounce were described wrongly, and the sources of the bench had no links.
21. A high output reads 3.77 V on its own, not "about 3.7 V".
22. Export said "in your downloads" even where downloads are blocked. A failed save said nothing.
23. Sliders acted only on release, refused numbers stayed in the field, labels were hard to read in dark mode, the colour rings were wrong below 10 Ω and from 99.6 to 99.9 Ω, small parts had no names, nothing told how to bend a wire, and there were no keys for run and step.
24. "null" was printed in two places.
25. Part 1 of the probe did not show the voltages and currents that explain each lamp.
26. The guides spoke of a red and a black rail. The board has + in red and − in blue.
27. A tiny movement counted as a drag, and the wheel zoomed too fast.

The screen (`src/bench-ui.js`) was written anew for this. The new version had faults of its own, which came out by using it and are fixed as well: the side panel failed for every part that is not a chip, a wire could end in a gap of a rail where there is no hole, a copy could land in rows that the original uses, and on the phone the message was out of sight.

### Only on `open-bench`

The newest commit there (`843e1f8`) has unfinished work that is not in `duet-work`: a second drawing of the bench on a canvas (`src/bench-draw.js`) and another `src/bench-ui.js`. It never ran in a browser. The useful ideas are already in `verify-duet`. Do not merge it: both branches have a file with the same name.

## Rules for whoever goes on

- Commit and push after every step, to the branch the owner names. Never push to `main`.
- Write down what you expect before you run a circuit. If the result differs, say so and keep both.
- Plain English, short sentences, every new term explained once. Own drawings and own words.
- Probes read the simulated state. The original probe is a real circuit and may disturb what it touches. The everyday probe is ideal and never does. The page has to say so.
