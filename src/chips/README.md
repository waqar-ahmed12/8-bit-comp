# One file per chip

Copy a file, change the values, run `node build.js`. The chip is then in the drawer, simulated, drawn with its gates, explained, and linked to its datasheet. Then add its truth table, typed from the datasheet, to `SHEET` in `test-bench.js`.

| Field | Meaning |
|---|---|
| `name`, `about` | Printed name, and what is inside in a few words |
| `pins` | Pin names in the order 1, 2, 3 ... as in the datasheet. `VCC` and `GND` are the supply. |
| `logic` | One line per gate: `output = KIND(input, input, ...)`. Kinds: NOT AND NAND OR NOR XOR, CMP for a comparator, CLOCK for an output that swings by itself |
| `delay` | Typical nanoseconds until the output goes high, and until it goes low |
| `supply` | Typical supply current in mA, with all outputs high, and with all outputs low |
| `family` | How its pins behave: `LS` if left out, or `LM339`. The families are at the top of `bench-sim.js`. |
| `row` | `true` if all pins stand in one row, like the clock module (optional) |
| `load` | How many normal LS inputs one input counts for (1 if left out) |
| `sheet` | Link to the manufacturer's datasheet |
| `note` | Something a builder should know (optional) |
