import test from "node:test";
import assert from "node:assert/strict";
import { staffFormErrors } from "./staffForm.js";

const good = {
  fullName: "Ahmad bin Ali",
  email: "ahmad@school.edu.my",
  password: "12345678",
  icNumber: "040813-13-0993",
  phoneNo: "012-345 6789",
  role: "standard_teacher",
  schoolId: "A",
};
const fields = (change) => Object.keys(staffFormErrors({ ...good, ...change }));

test("a complete form has no errors, and dashes and spaces are allowed", () => {
  assert.deepEqual(fields({}), []);
});

test("an empty form names every field", () => {
  const empty = { fullName: "", email: "", password: "", icNumber: "", phoneNo: "", role: "standard_teacher", schoolId: "" };
  assert.deepEqual(fields(empty).sort(), ["email", "fullName", "icNumber", "password", "phoneNo", "schoolId"]);
});

test("the password must have 8 to 15 characters", () => {
  assert.deepEqual(fields({ password: "1234567" }), ["password"]);
  assert.deepEqual(fields({ password: "12345678" }), []);
  assert.deepEqual(fields({ password: "1".repeat(15) }), []);
  assert.deepEqual(fields({ password: "1".repeat(16) }), ["password"]);
});

test("wrong details are refused", () => {
  assert.deepEqual(fields({ fullName: "   " }), ["fullName"]);
  assert.deepEqual(fields({ email: "ahmad@school" }), ["email"]);
  assert.deepEqual(fields({ icNumber: "04081313099" }), ["icNumber"]);
  assert.deepEqual(fields({ phoneNo: "12345" }), ["phoneNo"]);
});

test("only a Ministry account needs no school", () => {
  assert.deepEqual(fields({ schoolId: "" }), ["schoolId"]);
  assert.deepEqual(fields({ schoolId: "", role: "superadmin" }), []);
});
