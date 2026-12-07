export function uppercaseText(value: string): string {
  return value.toLocaleUpperCase();
}

export function emailValidationMessage(value: string): string {
  const email = value.trim();
  if (!email) return "";
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)
    ? ""
    : "Enter a valid email address, such as name@example.com.";
}

export function phoneValidationMessage(value: string): string {
  if (!value) return "";
  return /^[0-9]+$/.test(value) ? "" : "Numbers only.";
}
