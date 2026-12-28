/**
 * How Sarvam is asked to write Tamil. `scripts/tamil-samples.mjs` writes the same answers with and without NATURAL,
 * so a fluent speaker can compare them. Turn EVERYDAY on once they prefer it. Changing this file changes every Tamil answer.
 */
const EVERYDAY = false;

export const NATURAL = [
  "Write the way a friendly teacher in Tamil Nadu speaks to a reader: short sentences, everyday words, நீங்கள் for the reader.",
  "Think in Tamil. Don't translate English sentences word for word, and don't use old or bookish forms.",
  "Keep English words that people really use in Tamil, in Tamil script, such as பஸ், போன், ஆபீஸ்.",
  'Write "இந்த அத்தியாயம் சொல்வது இதுதான்", not "இவ்வத்தியாயம் வலியுறுத்துவது யாதெனில்".',
  'Write "அவனுக்கு ரொம்ப வருத்தமாக இருந்தது", not "அவன் மிகுந்த மனவேதனையுற்றான்".',
  'Write "இதை நினைவில் வைத்துக்கொள்ளுங்கள்", not "இதனைத் தாங்கள் கருத்திற்கொள்ளல் வேண்டும்".',
].join(" ");

/** Added after "natural, everyday Tamil, in Tamil script." in an instruction. */
export const tamilStyle = EVERYDAY ? ` ${NATURAL}` : "";
