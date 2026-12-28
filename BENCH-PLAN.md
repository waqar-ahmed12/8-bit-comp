# The open bench: plan and progress

An endless workbench inside the existing page (`#bench`). The older pages stay as they are.
Order given by the user: (1) simulation and tests, (2) the bench with guided builds 1 to 3, **then stop and let the user try it**, (3) everything else, only after approval.

## Files

| File | What it does |
|---|---|
| `src/chips/74LSxx.js` | One data file per chip: pins, logic, delays, supply current, datasheet link. Adding a chip = adding one file. |
| `src/bench-sim.js` | Geometry (which hole joins which), voltages and currents, gate delays, noise, bounce, heat. No drawing. |
| `src/bench-help.js` | Turns the simulated state into words: explain, "Why isn't it working?", guided builds and their checks. No drawing. |
| `src/bench-lay.js` | Placing, routing, moving, turning, and the check of project files. No drawing. |
| `src/bench-ui.js` | Drawing, wiring, editing, saving, the side panel. |
| `src/probes.js` | The six versions of the probe as circuits, the box with test points, the questions. |
| `test-bench.js` | `node test-bench.js`: chips on every input, parts, wrong wiring, guided builds, speed. |
| `mistakes.js` | Typical wiring mistakes with the expected result, written before the first run. |
| `probe-expect.js` | What each probe should show at each point, written before the first run. |
| `test-browser.js` | `node test-browser.js`: every page in a real browser, with mouse, keys and finger, at laptop and phone size. |
| `browser/` | What that test uses: starts Edge or Chrome, and the "hands" that click, drag, type and tap. |
| `build.js` | Puts everything into `index.html`. |

## Progress

- [x] 1. Simulation, chips 74LS00 02 04 08 32 86, LED, resistor, switch, button, 5 V supply, tests
- [x] 2. Bench: parts, wires, editing, damage, probe, meter, explanations, saving, guided builds 1 to 3
- [x] 2b. Probe, parts 1 and 2: circuits, readings, and the workshop on the bench
- [x] 2c. Everything from the branch duet-work checked again on verify-duet, and used in a real browser (see `HANDOFF.md`)
- [ ] STOP: the user tries both, with `TEST-GUIDE.html`  <- we are here
- [ ] 3. Everything else, after approval

## What was asked for: the bench

Parts, unlimited
- [x] Endless bench, zoom and pan, as many parts as the computer can carry, a gentle warning when it gets slow
- [x] Breadboards that can be joined. Clicking a hole highlights every hole connected to it
- [x] A searchable drawer (the chips of step 1). Step 3 adds the rest: 74LS 10 11 14 20 21 27 30 47 74 76 85 107 112 138 139 148 151 153 157 161 163 164 165 173 181 189 191 193 244 245 273 283 373 374 377; EEPROM 28C16 and 28C256 with an editor, RAM 62256; batteries, transistors, LED bars, 7-segment and 16x2 LCD displays, DIP switches, buzzer
  - Done early: 74LS76 107 138 139 157 161 173 189 245 273 283, 74HC595 and 28C16, with the bytes typed in as hex on the Part tab
- [ ] (step 3) Make my own chip: select a circuit, name it, choose its pins, use it like a chip, also inside other chips. (Parts with a circuit inside are simulated already)
- [x] Adding a chip needs only one data file: pins, behaviour, datasheet link

Wrong wiring gives wrong results
- [x] Simulated from the actual connections. High, low, floating, conflict, delay, unreliable open inputs, limited outputs, bounce, unstable latches, missing power or ground
- [x] Damage: hot, smoke, dead, until replaced free of charge. The tick "Damage" above the bench turns it off
- [x] A small mistake gives the small, strange error of real life

Help only when asked
- [x] Logic probe and multimeter. (step 3: logic analyser)
- [x] Hovering shows the pinout, clicking opens the gates inside with live values
- [x] "Explain what is happening here" for wires and chips, "Why isn't it working?": hint first, cause when asked again

Building
- [x] Snap to holes, colour wires, bend them neatly, select many, copy with wiring, paste, move, rotate, group, label, delete, undo, redo
- [x] Clock control: stop, single step, slow, fast
- [x] Many projects, autosave, export and import as a file (and "Copy as text" where downloads are blocked)
- [x] Laptop first. Phone: open, run, probe, small changes; tap one hole, then the next, to place a wire (not yet tried on a real phone)
- [x] Flat view. (step 3: 3D view of the same bench)

Ways to start
- [x] Empty bench, no task: the default
- [x] Own circuits saved under a name and used again in any project ("My blocks"), added on request before step 3
- [x] Guided builds, checked by behaviour, not by wiring: 1 LED and resistor, 2 OR gate, 3 SR latch. Added on request before step 3: 4 the 555 that blinks, 5 the 555 with a pulse button. Step 3: 6 adder 74LS283, 7 subtraction 74LS86, 8 register from two 74LS173, 9 two registers on a bus through 74LS245, 10 program counter 74LS161, 11 RAM, then the full computer module by module; finished modules can be dropped in
- [ ] (step 3) Finished circuits to copy and ruin: traffic light, dice, digital clock, the 8-bit computer

Tests
- [x] Pinouts and truth tables from datasheets, every chip on every input. 29 typical mistakes, predicted before the first run
- [ ] (step 3) The full 8-bit computer from these chips on the bench, running 28 + 14
- [x] Speed with 10, 50 and 200 chips, measured in a real browser: see `HANDOFF.md`
- [x] Laptop and phone size, every control used in a real browser, by hand and by script. Not on a real phone
- [x] Every simplification listed on the Notes page. What cannot be simulated honestly says so on the part

## Decisions

- Everything sits on one grid; one step is 2.54 mm. Parts keep the grid points of their legs. What is joined follows only from geometry: a leg is in a hole or it is not.
- Voltages: every part is one or more two-legged elements whose current only rises with voltage. The solver finds the voltages at which no current is left over (Newton steps, sparse elimination). So shorts, fights, floating inputs and missing ground need no special rules.
- Time: events in nanoseconds. A gate that changes re-solves only the small group of nets around it. If the computer cannot keep up, bench time slows down and the page says so.
- Heat runs in bench time and is faster than real life.

## Numbers used, and where they come from

- LS output high: 3.65 V open (VCC - 1.35 V) behind 100 ohm, 35 mA when shorted (TI SDYA009C, table 2; SN74LS00 VOH typ. 3.4 V at 0.4 mA, VCC 4.75 V). Low: 0.15 V + 25 ohm (0.25 V at 4 mA, 0.35 V at 8 mA typ.).
- LS input: 20 kohm to VCC behind a diode, switches at about 1.1 V, open pin rests at about 1.3 V (SDYA009C, section 3; SN74LS00 circuit). 74LS86: twice the load.
- Works from 3.5 V supply upwards (SDYA009C, section 2.2). 7 V is the limit in the datasheet. In the simulation a chip gets hot above 7.5 V and dies from about 9 V.
- LED: 1.9 V at 10 mA, 30 mA limit, 125 C at most, 560 C/W (Kingbright WP7113ID). Resistor: 1/4 W at 70 C, nothing left at 155 C (Yageo CFR). Bounce: random, 1.5 ms on average and 6.2 ms at most (measured by Ganssle, quoted by EE Journal); Omron promises at most 5 ms for its B3F buttons.
- Assumed: what happens above the limits (current above 7 V, sink limit 50 mA, temperatures for smoke and death; an LED smokes from about 70 mA and dies from about 90 mA), noise on open inputs, spread between chips, the voltages of yellow, green, blue and white LEDs.

## The probe (added Dec 25, 2026)

Order given by the user: parts 1 and 2 first, **then stop**; parts 3 to 5 after approval (everyday probe, three new ideas, "Find the fault").

- Part 1: the original probe from real parts, two test wires. Red: tip, 330 ohm, red LED, ground. Green: 5 V, 330 ohm, green LED, tip.
- Part 2: six versions, `Probe1` to `Probe6`, each a real circuit on a breadboard of its own and a part in the drawer: one tip; a 74LS04 as buffer; an LM339 with 0.8 and 2.0 V; a gentle nudge for floating wires; a fast input with a pulse and a memory light.
- `probe-expect.js`: what each version should show at ten test points, written before the first run (sha256 in the final report).
- `src/probes.js`: circuits, test board, questions. The parts lists are counted from the circuits.
- New parts for this: LM339 (one data file), capacitor, diode, potentiometer, clock module, parts with a circuit inside (also needed for "my own chips").

### What was asked for: the probe

- [x] Part 1. The original on the bench from real parts, with real current and voltage. Discover its weaknesses by trying: a floating wire, a voltage in between, a fast clock, and how it loads a weak 74LS output
- [x] Part 2. One problem and one fix at a time, with a question to guess before each: a) one tip, b) a buffer, c) proper levels, checked against a datasheet, d) floating as its own state, e) short pulses stretched, and a memory light. Each version a part to use, each with a parts list. (Questions and workshop on the bench done)
- [ ] Part 3 (after approval). The everyday probe: one key, HIGH, LOW, FLOATING, NOT VALID, CONFLICT or PULSING with the voltage; letters or shapes besides red and green; sound; pinned probes over time; "Who is driving this?", "What does this affect?", compare with a working copy, trigger, magnifier on a phone
- [ ] Part 4 (after approval). Three new probing ideas, two sentences each, to choose from
- [ ] Part 5 (after approval). "Find the fault": 10 broken circuits, count the probes, show the shortest way

### Numbers for the probe

- 74LS levels: low up to 0.8 V, high from 2.0 V (VIL and VIH in the SN74LS00 datasheet). The divider 10 k, 3.9 k, 2.7 k gives 0.813 V and 1.988 V.
- LM339: inputs let 25 nA out, 2 mV offset, 300 ns, output only pulls down, 6 mA safe, 16 mA typical (onsemi LM339/D, TI SLCS006).
- 1N4148: 0.62 to 0.72 V at 5 mA (Vishay 81857).
- The nudge: 120 k from an oscillator with 141 swings per second, 150 k to +5 V, 180 k to ground. A loose wire swings between 1.6 and 3.6 V, a held one stays. Clocks of 133 to 149 swings per second were tried and do not fool it.
- The fast input: one 74LS04 gate, then three more and an XOR gate make a low pulse of about 30 ns at every change.
- An output that is not loaded stands at 3.77 V, not at the 3.65 V of the hand calculation.
