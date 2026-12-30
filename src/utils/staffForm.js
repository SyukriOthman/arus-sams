// Rules for a new staff account, shared by the Headmaster's form and the Ministry's form.
// Test: node --test src/utils/staffForm.test.js

export const PASSWORD_MIN = 6;
export const PASSWORD_MAX = 15;
export const PASSWORD_HINT = `${PASSWORD_MIN} to ${PASSWORD_MAX} characters`;

export const cleanIc = (value) => value.replace(/[\s-]/g, "");
export const cleanPhone = (value) => value.replace(/[\s-]/g, "");

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MALAYSIAN_PHONE = /^(\+?6?01\d{8,9}|0[2-9]\d{7,8})$/;

/** One message per field that is not ready. An empty object means the form can be sent. */
export function staffFormErrors({ fullName, email, password, icNumber, phoneNo, role, schoolId }) {
  const errors = {};
  if (!fullName.trim()) errors.fullName = "Enter the full name.";
  if (!/^\d{12}$/.test(cleanIc(icNumber))) errors.icNumber = "IC number must have 12 digits.";
  if (!MALAYSIAN_PHONE.test(cleanPhone(phoneNo))) {
    errors.phoneNo = "Enter a Malaysian phone number, e.g. 0123456789.";
  }
  if (!EMAIL.test(email.trim())) errors.email = "Enter a valid email address.";
  if (password.length < PASSWORD_MIN || password.length > PASSWORD_MAX) {
    errors.password = `Password must have ${PASSWORD_HINT}.`;
  }
  if (role !== "superadmin" && !schoolId) errors.schoolId = "Select a school.";
  return errors;
}
