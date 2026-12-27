import { describe, expect, it } from "vitest";
import { isPrintedOrder, toTypedOrder } from "@/lib/books/tamil";

const TYPED = "கடல் அமைதியாக இருந்தது. அலைகள் மெதுவாக வந்தன, கொஞ்சம் குளிர்ந்த காற்று வீசியது. அவள் கரையை விட்டுப் போனாள். யாரும் பார்க்கவில்லை.";
/** What a PDF stores: every sign that prints on the left comes before its letter. */
const printed = (text: string) => text.normalize("NFD").replace(/([க-ஹ])([\u0bc6-\u0bc8])/gu, "$2$1");

describe("Tamil from PDFs", () => {
  it("repairs vowel signs stored in printed order", () => {
    expect(printed(TYPED)).toContain("அைமதியாக");
    expect(isPrintedOrder(printed(TYPED))).toBe(true);
    expect(toTypedOrder(printed(TYPED))).toBe(TYPED.normalize("NFC"));
  });
  it("leaves properly typed Tamil and other languages alone", () => {
    expect(isPrintedOrder(TYPED)).toBe(false);
    expect(isPrintedOrder("The sea was calm.")).toBe(false);
  });
});
