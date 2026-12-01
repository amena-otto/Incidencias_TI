import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parseConversation } from "../src/importer/whatsapp.js";

const source = resolve(process.cwd(), "..", "noviembre.txt");
const parsed = parseConversation(readFileSync(source, "utf8"));
const csv = readFileSync(resolve(process.cwd(), "reports", "excel-noviembre-reference.csv"), "utf8")
  .replace(/^\uFEFF/, "").split(/\r?\n/).filter(Boolean);

function splitCsv(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') { cur += '"'; i += 1; } else quoted = !quoted;
    } else if (ch === "," && !quoted) { out.push(cur); cur = ""; } else cur += ch;
  }
  out.push(cur);
  return out;
}

const rows = csv.slice(1).map(splitCsv);
let missing = 0;
for (const row of rows) {
  const [date, time, docente, mensaje, categoria] = row;
  const [d, m, y] = date.split("/");
  const iso = `${y}-${m}-${d}`;
  const candidates = parsed.messages.filter((msg) =>
    msg.dateString === iso && msg.time === time && msg.sender.toLocaleLowerCase("es").includes(docente.split(" ")[0].toLocaleLowerCase("es")));
  if (!candidates.length) {
    missing += 1;
    console.log(`\n[NO TXT] ${date} ${time} ${docente} | ${categoria} | ${mensaje.slice(0, 90)}`);
    continue;
  }
  const idx = parsed.messages.findIndex((msg) => msg.id === candidates[0].id);
  const around = parsed.messages.slice(idx, Math.min(idx + 4, parsed.messages.length));
  console.log(`\n[${date} ${time}] ${docente} | ${categoria}`);
  for (const msg of around) console.log(`   ${msg.kind === "chat" ? " " : "*"} ${msg.time} ${msg.sender}: ${msg.text.replace(/\n/g, " ").slice(0, 110)}`);
}
console.log(`\nReference rows: ${rows.length} · sin coincidencia: ${missing}`);
