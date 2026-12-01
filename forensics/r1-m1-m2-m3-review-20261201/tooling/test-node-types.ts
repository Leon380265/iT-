import fs from "node:fs"; const p: string = process.env.PATH ?? ""; console.log(fs.existsSync(p));
