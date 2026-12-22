import {PGlite} from "@electric-sql/pglite";
import path from "node:path";
import {mkdirSync} from "node:fs";
import {initialize} from "./database";
const globalDb=globalThis as typeof globalThis & {emeraldDb?:Promise<PGlite>};
export function getDb(){
 if(!globalDb.emeraldDb){const dir=process.env.ACCOUNTING_DATA_DIR||path.join(process.cwd(),".accounting-data");if(dir!=="memory://")mkdirSync(dir,{recursive:true});globalDb.emeraldDb=initialize(new PGlite(dir)).catch(e=>{delete globalDb.emeraldDb;throw e})}
 return globalDb.emeraldDb;
}
