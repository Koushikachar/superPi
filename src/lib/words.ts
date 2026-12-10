/** Amounts in words for invoices. Plain functions, safe in the browser too. */
const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"], TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
const two = (n: number) => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? " " + ONES[n % 10] : ""}`), three = (n: number) => `${n >= 100 ? `${ONES[Math.floor(n / 100)]} Hundred${n % 100 ? " " : ""}` : ""}${n % 100 ? two(n % 100) : ""}`;
/** 1234.5 -> "Indian Rupees One Thousand Two Hundred Thirty Four and Fifty Paise Only" (lakh / crore system). */
export function rupeesInWords(amount: number, cur = "Indian Rupees"): string {
  const p = Math.round(Math.abs(amount) * 100), r = Math.floor(p / 100), ps = p % 100; if (!p) return `${cur} Zero Only`;
  const parts: string[] = [], cr = Math.floor(r / 1e7), la = Math.floor((r % 1e7) / 1e5), th = Math.floor((r % 1e5) / 1e3), rest = r % 1e3;
  if (cr) parts.push(`${three(cr)} Crore`); if (la) parts.push(`${two(la)} Lakh`); if (th) parts.push(`${two(th)} Thousand`); if (rest) parts.push(three(rest));
  return `${cur}${r ? " " + parts.join(" ") : ""}${ps ? `${r ? " and" : ""} ${two(ps)} Paise` : ""} Only`;
}
