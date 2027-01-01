// Pipe from protected input only. Never pass contact details as arguments.
export async function readPrivateLine(input = process.stdin) {
  if (input.isTTY) throw new Error("Protected input required");
  let value = "";
  input.setEncoding("utf8");
  for await (const chunk of input) {
    value += chunk;
    if (value.length > 256) throw new Error("Invalid input");
  }
  value = value.replace(/\r?\n$/, "");
  if (!value || /[\r\n\0]/.test(value)) throw new Error("Invalid input");
  return value;
}

export function lookupPhone(value) {
  if (!/^(?:\+91)?[6-9][0-9]{9}$/.test(value)) throw new Error("Invalid mobile number");
  return "+91" + value.slice(-10);
}
