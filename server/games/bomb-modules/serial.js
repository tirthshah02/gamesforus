// Reading the serial number, the way the manual describes it.
const digits = serial => [...serial].filter(c => c >= '0' && c <= '9').map(Number);
const lastDigit = serial => digits(serial).at(-1);
module.exports = { digits, lastDigit, isOdd: serial => lastDigit(serial) % 2 === 1 };
