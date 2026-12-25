defineChip({
  name: 'LM339', about: 'Four comparators',
  pins: 'OUT2 OUT1 VCC IN1- IN1+ IN2- IN2+ IN3- IN3+ IN4- IN4+ GND OUT4 OUT3',
  logic: `OUT1 = CMP(IN1+, IN1-)
          OUT2 = CMP(IN2+, IN2-)
          OUT3 = CMP(IN3+, IN3-)
          OUT4 = CMP(IN4+, IN4-)`,
  family: 'LM339', delay: [300, 300], supply: [0.8, 0.8], most: 36,
  sheet: 'https://www.onsemi.com/pdf/datasheet/lm339-d.pdf',
  note: 'A comparator tells which of two voltages is higher. While the + input is below the - input, the output pulls low. Otherwise it lets go, so it needs a resistor to 5 V. It is slow: 300 ns.',
});
