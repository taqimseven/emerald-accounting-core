import {PGlite,type Transaction} from "@electric-sql/pglite";
import {randomUUID} from "node:crypto";
import {accountTemplate,TYPES,validateJournal,validDate,type Account,type Entity,type Journal,type JournalInput,type Audit,type Snapshot} from "./accounting";
type DB=PGlite|Transaction;
const schema=`
CREATE TABLE IF NOT EXISTS entities(id text PRIMARY KEY,name text NOT NULL,industry text NOT NULL,next_no integer NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS accounts(entity_id text REFERENCES entities(id),code text NOT NULL,name text NOT NULL,type text NOT NULL CHECK(type IN ('Asset','Liability','Equity','Revenue','Expense')),cash boolean NOT NULL DEFAULT false CHECK(NOT cash OR type='Asset'),PRIMARY KEY(entity_id,code));
CREATE TABLE IF NOT EXISTS journals(id text PRIMARY KEY,entity_id text NOT NULL REFERENCES entities(id),number integer NOT NULL,date date NOT NULL,description text NOT NULL,activity text NOT NULL CHECK(activity IN ('operating','investing','financing','noncash','opening')),status text NOT NULL CHECK(status IN ('draft','posted')),reversal_of text UNIQUE,UNIQUE(entity_id,number),UNIQUE(entity_id,id),FOREIGN KEY(entity_id,reversal_of) REFERENCES journals(entity_id,id));
CREATE TABLE IF NOT EXISTS journal_lines(entity_id text NOT NULL,journal_id text NOT NULL,ordinal integer NOT NULL,code text NOT NULL,debit bigint NOT NULL CHECK(debit>=0 AND debit<=1000000000000),credit bigint NOT NULL CHECK(credit>=0 AND credit<=1000000000000),memo text NOT NULL,PRIMARY KEY(journal_id,ordinal),FOREIGN KEY(entity_id,journal_id) REFERENCES journals(entity_id,id),FOREIGN KEY(entity_id,code) REFERENCES accounts(entity_id,code),CHECK((debit>0 AND credit=0) OR (credit>0 AND debit=0)));
CREATE TABLE IF NOT EXISTS audit(id serial PRIMARY KEY,entity_id text NOT NULL REFERENCES entities(id),action text NOT NULL,detail text NOT NULL,at timestamptz NOT NULL DEFAULT now());
CREATE OR REPLACE FUNCTION protect_journal() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d numeric; c numeric; n int; cash_delta numeric; pl_lines int;
BEGIN
 IF TG_OP = 'INSERT' THEN IF NEW.status<>'draft' THEN RAISE EXCEPTION 'Insert journal as draft'; END IF; RETURN NEW; END IF;
 IF OLD.status='posted' THEN RAISE EXCEPTION 'Posted journals are immutable'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 IF NEW.status='posted' THEN
 SELECT coalesce(sum(l.debit),0),coalesce(sum(l.credit),0),count(*),coalesce(sum(CASE WHEN a.cash THEN l.debit-l.credit ELSE 0 END),0),count(*) FILTER(WHERE a.type IN ('Revenue','Expense')) INTO d,c,n,cash_delta,pl_lines FROM journal_lines l JOIN accounts a ON a.entity_id=l.entity_id AND a.code=l.code WHERE l.journal_id=OLD.id;
 IF d<>c OR d<=0 OR n<2 THEN RAISE EXCEPTION 'Unbalanced journal'; END IF;
 IF NEW.activity='opening' AND pl_lines>0 THEN RAISE EXCEPTION 'Opening balances must use balance sheet accounts'; END IF;
 IF (NEW.activity='noncash' AND cash_delta<>0) OR (NEW.activity IN ('operating','investing','financing') AND cash_delta=0) THEN RAISE EXCEPTION 'Invalid cash flow classification'; END IF;
 END IF;
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS journal_guard ON journals;
CREATE TRIGGER journal_guard BEFORE INSERT OR UPDATE OR DELETE ON journals FOR EACH ROW EXECUTE FUNCTION protect_journal();
CREATE OR REPLACE FUNCTION protect_line() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF TG_OP<>'INSERT' THEN IF EXISTS(SELECT 1 FROM journals WHERE id=OLD.journal_id AND status='posted') THEN RAISE EXCEPTION 'Posted journal lines are immutable'; END IF; END IF;
 IF TG_OP<>'DELETE' THEN IF EXISTS(SELECT 1 FROM journals WHERE id=NEW.journal_id AND status='posted') THEN RAISE EXCEPTION 'Posted journal lines are immutable'; END IF; RETURN NEW; END IF;
 RETURN OLD;
END $$;
DROP TRIGGER IF EXISTS line_guard ON journal_lines;
CREATE TRIGGER line_guard BEFORE INSERT OR UPDATE OR DELETE ON journal_lines FOR EACH ROW EXECUTE FUNCTION protect_line();
`;
const audit=async(db:DB,entity:string,action:string,detail:string)=>{await db.query("INSERT INTO audit(entity_id,action,detail) VALUES($1,$2,$3)",[entity,action,detail])};
const getAccounts=async(db:DB,entity:string)=>(await db.query<Account>("SELECT * FROM accounts WHERE entity_id=$1 ORDER BY code",[entity])).rows;
async function insertEntity(db:DB,id:string,name:string,industry:string){await db.query("INSERT INTO entities(id,name,industry) VALUES($1,$2,$3)",[id,name,industry]);for(const a of accountTemplate)await db.query("INSERT INTO accounts(entity_id,code,name,type,cash) VALUES($1,$2,$3,$4,$5)",[id,a.code,a.name,a.type,a.cash]);await audit(db,id,"ENTITY_CREATED",name)}
async function insertJournal(db:DB,entity:string,input:JournalInput,posting:boolean,reversal:string|null=null){
 const result=await db.query<{next_no:number}>("UPDATE entities SET next_no=next_no+1 WHERE id=$1 RETURNING next_no-1 AS next_no",[entity]);if(!result.rows.length)throw Error("Entity not found.");
 const id=randomUUID(),number=result.rows[0].next_no;
 await db.query("INSERT INTO journals(id,entity_id,number,date,description,activity,status,reversal_of) VALUES($1,$2,$3,$4,$5,$6,'draft',$7)",[id,entity,number,input.date,input.description,input.activity,reversal]);
 for(const [i,l] of input.lines.entries())await db.query("INSERT INTO journal_lines(entity_id,journal_id,ordinal,code,debit,credit,memo) VALUES($1,$2,$3,$4,$5,$6,$7)",[entity,id,i,l.code,l.debit,l.credit,l.memo]);
 if(posting)await db.query("UPDATE journals SET status='posted' WHERE id=$1 AND entity_id=$2",[id,entity]);
 await audit(db,entity,reversal?"JOURNAL_REVERSED":posting?"JOURNAL_POSTED":"DRAFT_CREATED","JE-"+String(number).padStart(5,"0")+" · "+input.description);
 return id;
}
async function seed(db:DB,id:string,mult:number){
 const line=(code:string,d:number,c:number)=>({code,debit:d*mult,credit:c*mult,memo:""});
 const add=(date:string,description:string,activity:JournalInput["activity"],lines:JournalInput["lines"])=>insertJournal(db,id,{date,description,activity,lines},true);
 await add("2025-12-31","Opening balances","opening",[line("1000",180000000,0),line("1100",45000000,0),line("1200",35000000,0),line("1500",160000000,0),line("2000",0,30000000),line("2100",0,90000000),line("3000",0,300000000)]);
 for(let m=1;m<=6;m++){
  const date="2026-"+String(m).padStart(2,"0"),sale=[88000000,95000000,107000000,98000000,119000000,131000000][m-1];
  const cost=Math.round(sale*.52);
  await add(date+"-04","Customer billing · monthly sales","noncash",[line("1100",sale,0),line("4000",0,sale)]);
  await add(date+"-06","Inventory replenishment","operating",[line("1200",cost,0),line("1000",0,cost)]);
  await add(date+"-08","Cost of sales","noncash",[line("5000",cost,0),line("1200",0,cost)]);
  await add(date+"-16","Customer receipts","operating",[line("1000",sale-5000000,0),line("1100",0,sale-5000000)]);
  await add(date+"-25","Payroll and operating costs","operating",[line("5100",12500000,0),line("5200",6500000+m*250000,0),line("5300",2500000,0),line("1000",0,21500000+m*250000)]);
  await add(date+"-28","Monthly depreciation","noncash",[line("5400",2000000,0),line("1590",0,2000000)]);
 }
 await add("2026-03-15","Equipment acquisition","investing",[line("1500",24000000,0),line("1000",0,24000000)]);
 await add("2026-04-10","Loan principal repayment","financing",[line("2100",12000000,0),line("1000",0,12000000)]);
 await insertJournal(db,id,{date:"2026-06-30",description:"Draft office expense",activity:"operating",lines:[line("5200",1500000,0),line("1000",0,1500000)]},false);
}
export async function initialize(db:PGlite,withSeed=true){await db.exec(schema);if(withSeed)await db.transaction(async tx=>{const n=await tx.query<{n:string}>("SELECT count(*)::text AS n FROM entities");if(Number(n.rows[0].n)>0)return;await insertEntity(tx,"meridian","Meridian Trade","Manufacturing & logistics");await insertEntity(tx,"northstar","Northstar Studio","Digital services");await seed(tx,"meridian",1);await seed(tx,"northstar",2);});return db}
type Header=Omit<Journal,"lines">;
async function getJournals(db:DB,entity:string):Promise<Journal[]>{
 const headers=(await db.query<Header>("SELECT id,entity_id,number,date::text AS date,description,activity,status,reversal_of FROM journals WHERE entity_id=$1 ORDER BY date DESC,number DESC",[entity])).rows;
 const lines=(await db.query<{journal_id:string;code:string;debit:string;credit:string;memo:string}>("SELECT journal_id,code,debit::text,credit::text,memo FROM journal_lines WHERE entity_id=$1 ORDER BY journal_id,ordinal",[entity])).rows;
 return headers.map(j=>({...j,lines:lines.filter(l=>l.journal_id===j.id).map(l=>({code:l.code,debit:Number(l.debit),credit:Number(l.credit),memo:l.memo}))}));
}
export async function snapshot(db:PGlite,entity?:string):Promise<Snapshot>{
 return db.transaction(async tx=>{const entities=(await tx.query<Entity>("SELECT * FROM entities ORDER BY name")).rows;const selected=entity?entities.find(e=>e.id===entity):entities[0];if(!selected)throw Error("Entity not found.");
 return {entities,entity:selected,accounts:await getAccounts(tx,selected.id),journals:await getJournals(tx,selected.id),audit:(await tx.query<Audit>("SELECT id,action,detail,at::text FROM audit WHERE entity_id=$1 ORDER BY id DESC LIMIT 200",[selected.id])).rows};});
}
const text=(s:unknown,max:number)=>{if(typeof s!=="string"||s.trim().length===0||s.length>max)throw Error("Invalid text value.");return s.trim()};
export async function mutate(db:PGlite,raw:unknown):Promise<string>{
 if(!raw||typeof raw!=="object")throw Error("Invalid operation.");
 const p=raw as Record<string,unknown>;
 return db.transaction(async tx=>{
 if(p.action==="entity.create"){const id=randomUUID();await insertEntity(tx,id,text(p.name,80),text(p.industry,80));return id}
 const entity=text(p.entity,80);const e=await tx.query("SELECT id FROM entities WHERE id=$1",[entity]);if(!e.rows.length)throw Error("Entity not found.");
 const accounts=await getAccounts(tx,entity);
 if(p.action==="account.create"){
  const code=text(p.code,12),name=text(p.name,80);if(!/^[0-9]{3,12}$/.test(code)||!TYPES.includes(p.type as Account["type"])||typeof p.cash!=="boolean"||p.cash&&p.type!=="Asset")throw Error("Invalid account code or classification.");
  if(accounts.some(a=>a.code===code))throw Error("Account code already exists in this entity.");
  await tx.query("INSERT INTO accounts(entity_id,code,name,type,cash) VALUES($1,$2,$3,$4,$5)",[entity,code,name,p.type,p.cash]);await audit(tx,entity,"ACCOUNT_CREATED",code+" · "+name);
 }else if(p.action==="account.rename"){
  const code=text(p.code,12),name=text(p.name,80);if(!accounts.some(a=>a.code===code))throw Error("Account not found.");await tx.query("UPDATE accounts SET name=$1 WHERE entity_id=$2 AND code=$3",[name,entity,code]);await audit(tx,entity,"ACCOUNT_RENAMED",code+" · "+name);
 }else if(p.action==="journal.create"){
  if(typeof p.post!=="boolean")throw Error("Invalid posting option.");const input=validateJournal(p.journal,accounts,p.post);await insertJournal(tx,entity,input,p.post);
 }else if(["journal.post","journal.edit","journal.reverse","journal.delete"].includes(String(p.action))){
  const id=text(p.id,80),journal=(await getJournals(tx,entity)).find(j=>j.id===id);if(!journal)throw Error("Journal not found in this entity.");
  if(p.action==="journal.reverse"){
   if(journal.status!=="posted"||journal.reversal_of)throw Error("Only original posted journals can be reversed.");
   if((await tx.query("SELECT id FROM journals WHERE entity_id=$1 AND reversal_of=$2",[entity,id])).rows.length)throw Error("Journal already reversed.");
   if(!validDate(p.date)||p.date<journal.date)throw Error("Reversal date must be on or after the original date.");
   const input=validateJournal({date:p.date,description:"Reversal of JE-"+String(journal.number).padStart(5,"0")+" · "+journal.description.slice(0,145),activity:journal.activity,lines:journal.lines.map(l=>({...l,debit:l.credit,credit:l.debit}))},accounts,true);
   await insertJournal(tx,entity,input,true,id);
  }else{
   if(journal.status!=="draft")throw Error("Posted journals cannot be edited or deleted. Create a reversal.");
   if(p.action==="journal.post"){validateJournal(journal,accounts,true);await tx.query("UPDATE journals SET status='posted' WHERE entity_id=$1 AND id=$2",[entity,id]);await audit(tx,entity,"JOURNAL_POSTED","JE-"+journal.number+" · "+journal.description)}
   else if(p.action==="journal.delete"){await tx.query("DELETE FROM journal_lines WHERE entity_id=$1 AND journal_id=$2",[entity,id]);await tx.query("DELETE FROM journals WHERE entity_id=$1 AND id=$2",[entity,id]);await audit(tx,entity,"DRAFT_DELETED","JE-"+journal.number)}
   else{const input=validateJournal(p.journal,accounts,p.post===true);await tx.query("DELETE FROM journal_lines WHERE entity_id=$1 AND journal_id=$2",[entity,id]);await tx.query("UPDATE journals SET date=$1,description=$2,activity=$3 WHERE entity_id=$4 AND id=$5",[input.date,input.description,input.activity,entity,id]);for(const [i,l] of input.lines.entries())await tx.query("INSERT INTO journal_lines(entity_id,journal_id,ordinal,code,debit,credit,memo) VALUES($1,$2,$3,$4,$5,$6,$7)",[entity,id,i,l.code,l.debit,l.credit,l.memo]);if(p.post===true)await tx.query("UPDATE journals SET status='posted' WHERE entity_id=$1 AND id=$2",[entity,id]);await audit(tx,entity,p.post===true?"JOURNAL_POSTED":"DRAFT_UPDATED","JE-"+journal.number)}
  }
 }else throw Error("Unknown operation.");
 return entity;
 });
}
