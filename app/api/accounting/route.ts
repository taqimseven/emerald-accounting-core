import {NextResponse} from "next/server";
import {getDb} from "@/lib/server";
import {mutate,snapshot} from "@/lib/database";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const headers={"Cache-Control":"no-store"};
export async function GET(req:Request){try{const db=await getDb();return NextResponse.json(await snapshot(db,new URL(req.url).searchParams.get("entity")||undefined),{headers})}catch(e){return NextResponse.json({error:e instanceof Error?e.message:"Unable to load accounting data."},{status:400,headers})}}
export async function POST(req:Request){try{const db=await getDb();const entity=await mutate(db,await req.json());return NextResponse.json(await snapshot(db,entity),{headers})}catch(e){return NextResponse.json({error:e instanceof Error?e.message:"Unable to save operation."},{status:400,headers})}}
