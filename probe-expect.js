'use strict';
/* What each version of the probe should show at each test point. Written before any of these circuits was run, from Ohm's law and the datasheets.
   Lamps:  1 lit, w weak (0.2 to 2.2 mA), 0 dark, b goes on and off (visibly), h half the light and steady to the eye
   Order:  Probe1 to 3: red, green.  Probe4: HIGH, LOW, not valid.  Probe5: + floating.  Probe6: + pulse, memory (after pressing Clear)
   Probe1 has two wires. Each is tried on its own.

   Hand values: a 74LS output is 3.65 V behind 100 ohm when high, 0.15 V behind 25 ohm when low. Red LED 1.78 V, green 2.0 V, each behind 12 ohm. */
module.exports = {
  points: {
    high: 'a 74LS output that is high', low: 'a 74LS output that is low', open: 'an open 74LS input', air: 'nothing at all', mid: '1.5 V from a 1 kilo-ohm potentiometer',
    fight: 'two outputs that fight, 0.85 V', slow: 'a clock, 2 swings per second', fast: 'a clock, 10,000 swings per second', pulse: 'low, with one pulse of 30 ns per second', latch: 'the set input of a latch, held low by 1 kilo-ohm',
  },
  lamps: {
    //        high      low       open      air       mid       fight     slow      fast      pulse     latch
    Probe1: ['10',     '01',     '00',     '00',     '01',     '01',     'bb',     'hh',     '01',     '01'],
    Probe2: ['10',     '01',     'ww',     'ww',     'w1',     '01',     'bb',     'hh',     '01',     'w1'],
    Probe3: ['10',     '01',     '10',     '10',     '10',     '01',     'bb',     'hh',     '01',     '01'],
    Probe4: ['100',    '010',    '001',    '100',    '001',    '001',    'bb0',    'hh0',    '010',    '010'],
    Probe5: ['1000',   '0100',   '0001',   '0001',   '0010',   '0010',   'bb00',   'hh00',   '0100',   '0100'],
    Probe6: ['100000', '010000', '000100', '000100', '001000', '001000', 'bb00b1', 'hh0011', '0100b1', '010000'],
  },
  // Volts at the high output and at the set input of the latch while the probe touches them (untouched: 3.65 and 0.22), and does touching set the latch?
  load: { Probe1: [3.23, 2.2, true], Probe2: [3.23, 2.04, true], Probe3: [3.65, 0.42, false], Probe4: [3.65, 0.22, false], Probe5: [3.65, 0.29, false], Probe6: [3.65, 0.49, false] },
};
