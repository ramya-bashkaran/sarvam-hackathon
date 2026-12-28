import next from "eslint-config-next/core-web-vitals";
import typescript from "eslint-config-next/typescript";

const config = [{ ignores: [".next/**", "web/**", "**/.next/**", "next-env.d.ts", "node_modules/**"] }, ...next, ...typescript];
export default config;
