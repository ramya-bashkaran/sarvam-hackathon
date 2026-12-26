import next from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";

const config = [
  { ignores: [".next/**", "**/node_modules/**", "next-env.d.ts", ".agents/**", ".bob/**", "web/**", "api/**"] },
  ...next,
  ...typescript,
];
export default config;
