import assert from "node:assert/strict";
import test from "node:test";
import { decimalUnits, formatUnits, valueAtPrice } from "../engines/amounts.ts";

test("base units and signed values stay exact beyond Number precision", () => {
  assert.equal(decimalUnits("9007199254740993.000000001", 9), 9007199254740993000000001n);
  assert.throws(() => decimalUnits("0.0000000001", 9), RangeError);
  assert.equal(formatUnits(-15n, 2), "-0.15");
  assert.equal(valueAtPrice(1500000n, 6, 125n), 187n);
});
