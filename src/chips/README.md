# One file per chip

Copy a file, change the values, run `node build.js`. The chip is then in the drawer, simulated, drawn with its gates, explained, and linked to its datasheet. Then add its function table, typed from the datasheet, to `SHEET` (simple gates) or `BLOCKS` (everything else) in `test-bench.js`.

| Field | Meaning |
|---|---|
| `name`, `about` | Printed name, and what is inside in a few words |
| `pins` | Pin names in the order 1, 2, 3 ... as in the datasheet. `VCC` and `GND` are the supply. |
| `logic` | One line per gate: `output = KIND(input, input, ...)`. Kinds: NOT AND NAND OR NOR XOR, CMP for a comparator, CLOCK for an output that swings by itself, TIMER and DRAIN for the output and the discharge pin of a 555 |
| `run` | For a chip that is more than gates. Then a line of `logic` is a block: `output output ... = NAME(input, input, ...)`, with any name you like, and `run` says what the block does. See below. |
| `start`, `holds` | What a block remembers when the supply comes on, and how to say in words what it holds (optional, only with `run`) |
| `low` | Pins that do their job when they are low. They get a line above their name. |
| `delay` | Typical nanoseconds until the output goes high, until it goes low, and, if it can let go, until it lets go and until it is back |
| `supply` | Typical supply current in mA, with all outputs high, and with all outputs low |
| `family` | How its pins behave: `LS` if left out, `BUS` for LS with strong outputs that can let go, `HC`, `ROM`, `LM339` or `NE555`. The families are at the top of `bench-sim.js`. |
| `levels` | Inputs with another switching point: volts, or `[pin, part]` for a part of the voltage at another pin. One `[pin, part]` alone counts for all inputs (optional) |
| `inside` | Resistors inside the chip: `[pin, pin, ohms]` (optional) |
| `least`, `most` | Supply volts it is made for, if not 4.75 to 5.25 (optional) |
| `deep` | Distance of the two rows of pins in holes: 3 if left out, 6 for the wide chips |
| `bytes` | A memory of this size that stays without supply. Its contents are in `item.data`, and the page gets a box to edit them (optional) |
| `row` | `true` if all pins stand in one row, like the clock module (optional) |
| `load` | How many normal LS inputs one input counts for (1 if left out) |
| `sheet` | Link to the manufacturer's datasheet |
| `note` | Something a builder should know (optional) |

## A chip with a memory

```js
logic: `1Q = REGISTER(CLR, CLK, 1D)
        2Q = REGISTER(CLR, CLK, 2D)`,
start: rnd => ({ q: rnd() < 0.5 }),       // rnd() gives a random number from 0 to 1
run([clr, clk], was, mem) {
  if (!clr) mem.q = 0;                    // at once
  else if (clk && !was[1]) mem.q = was[2];  // when the clock goes up
  return [mem.q];
},
```

`run` is called each time an input of the block has changed.

- It gets the levels of the inputs, in the order of the `logic` line: 1 is high, 0 is low.
- `was` has the levels just before this change. For what a clock stores, read the data from `was`.
- `mem` is what this block remembers. It is lost when the supply goes away.
- `item`, the fourth value, is the part on the bench.
- It returns the outputs, in the order of the `logic` line. `null` or nothing means that the output lets go. `[]` lets go of all.
- Called twice with the same inputs, it must change nothing.
- `asNumber([a, b, c])` makes a number from levels, lowest bit first. `asBits(number, count)` is the way back.
