// Prints the SQL that adds or updates the ready books. See README.md in this folder.
import { readdirSync, readFileSync } from "node:fs";

const here = new URL(".", import.meta.url);
const books = readdirSync(here).filter((f) => f.endsWith(".json")).sort().map((f) => JSON.parse(readFileSync(new URL(f, here), "utf8")));
const tag = "$ready_books$";
const data = JSON.stringify(books);
if (data.includes(tag)) throw new Error("A book contains the quoting mark");
console.log(`begin;\n${readFileSync(new URL("load.sql", here), "utf8")}\nselect pg_temp.load_ready_books(${tag}${data}${tag}::jsonb);\ncommit;`);
