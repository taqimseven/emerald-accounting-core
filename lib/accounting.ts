export const TYPES=["Asset","Liability","Equity","Revenue","Expense"] as const;
export type AccountType=typeof TYPES[number];
export const ACTIVITIES=["operating","investing","financing","noncash","opening"] as const;
export type Activity=typeof ACTIVITIES[number];
export type Entity={id:string;name:string;industry:string;next_no:number};
export type Account={entity_id:string;code:string;name:string;type:AccountType;cash:boolean};
export type Line={code:string;debit:number;credit:number;memo:string};
export type Journal={id:string;entity_id:string;number:number;date:string;description:string;activity:Activity;status:"draft"|"posted";reversal_of:string|null;lines:Line[]};
export type JournalInput={date:string;description:string;activity:Activity;lines:Line[]};
export type Audit={id:number;action:string;detail:string;at:string};
export type Snapshot={entities:Entity[];entity:Entity;accounts:Account[];journals:Journal[];audit:Audit[]};
export const accountTemplate:Omit<Account,"entity_id">[]=[
 {code:"1000",name:"Cash & bank",type:"Asset",cash:true},{code:"1100",name:"Accounts receivable",type:"Asset",cash:false},{code:"1200",name:"Inventory",type:"Asset",cash:false},{code:"1500",name:"Equipment",type:"Asset",cash:false},{code:"1590",name:"Accumulated depreciation",type:"Asset",cash:false},{code:"2000",name:"Accounts payable",type:"Liability",cash:false},{code:"2100",name:"Loans payable",type:"Liability",cash:false},{code:"3000",name:"Owner capital",type:"Equity",cash:false},{code:"3100",name:"Retained earnings",type:"Equity",cash:false},{code:"4000",name:"Sales revenue",type:"Revenue",cash:false},{code:"4100",name:"Service revenue",type:"Revenue",cash:false},{code:"5000",name:"Cost of goods sold",type:"Expense",cash:false},{code:"5100",name:"Salaries & wages",type:"Expense",cash:false},{code:"5200",name:"Operations expense",type:"Expense",cash:false},{code:"5300",name:"Marketing expense",type:"Expense",cash:false},{code:"5400",name:"Depreciation expense",type:"Expense",cash:false},{code:"5500",name:"Interest expense",type:"Expense",cash:false}
];
export function safeSum(values:number[]){let n=0;for(const v of values){n+=v;if(!Number.isSafeInteger(n))throw Error("Amount exceeds safe integer range.")}return n}
export const rp=(n:number)=>"Rp "+Math.abs(n).toLocaleString("id-ID").replace(/^/,"")+(n<0?"":"");
export const amount=(n:number)=>n<0?"("+Math.abs(n).toLocaleString("id-ID")+")":n.toLocaleString("id-ID");
export const currency=(n:number)=>n<0?"(Rp "+Math.abs(n).toLocaleString("id-ID")+")":"Rp "+n.toLocaleString("id-ID");
export const compact=(n:number)=>{const a=Math.abs(n);return (n<0?"−":"")+"Rp "+(a>=1e9?(a/1e9).toFixed(2)+" B":a>=1e6?(a/1e6).toFixed(1)+" M":a.toLocaleString("id-ID"))};
export const journalNo=(n:number)=>"JE-"+String(n).padStart(5,"0");
export function validDate(v:unknown):v is string {return typeof v==="string"&&/^20\d{2}-\d{2}-\d{2}$/.test(v)&&!Number.isNaN(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v}
export function totals(lines:Line[]){const debit=safeSum(lines.map(x=>x.debit)),credit=safeSum(lines.map(x=>x.credit));return {debit,credit,difference:debit-credit,balanced:debit===credit&&debit>0}}
export function validateJournal(raw:unknown,accounts:Account[],posting:boolean):JournalInput{
 if(!raw||typeof raw!=="object")throw Error("Journal is required.");
 const p=raw as JournalInput;if(!validDate(p.date))throw Error("Enter a valid date (2000–2099).");
 if(typeof p.description!=="string"||p.description.trim().length<1||p.description.length>180)throw Error("Description must contain 1–180 characters.");
 if(!ACTIVITIES.includes(p.activity))throw Error("Select a cash flow classification.");
 if(!Array.isArray(p.lines)||p.lines.length<2||p.lines.length>30)throw Error("Provide 2–30 journal lines.");
 const map=new Map(accounts.map(a=>[a.code,a]));
 const lines=p.lines.map(l=>{if(!l||!map.has(l.code))throw Error("Every account must belong to the selected entity.");if(typeof l.memo!=="string"||l.memo.length>120)throw Error("Invalid memo.");if(!Number.isSafeInteger(l.debit)||!Number.isSafeInteger(l.credit)||l.debit<0||l.credit<0||l.debit>1e12||l.credit>1e12||((l.debit>0)===(l.credit>0)))throw Error("Enter a positive whole-rupiah debit OR credit on each line.");return {code:l.code,debit:l.debit,credit:l.credit,memo:l.memo.trim()}});
 const t=totals(lines);if(posting&&!t.balanced)throw Error("Cannot post: total debits and credits must balance.");
 if(p.activity==="opening"&&lines.some(l=>["Revenue","Expense"].includes(map.get(l.code)!.type)))throw Error("Opening balances must use balance sheet accounts only.");
 const cash=safeSum(lines.filter(l=>map.get(l.code)!.cash).map(l=>l.debit-l.credit));
 if(posting&&p.activity==="noncash"&&cash!==0)throw Error("Net change in cash requires operating, investing, financing or opening classification.");
 if(posting&&["operating","investing","financing"].includes(p.activity)&&cash===0)throw Error("No net cash movement: classify this journal as noncash.");
 return {date:p.date,description:p.description.trim(),activity:p.activity,lines};
}
export function reports(accounts:Account[],journals:Journal[],from:string,to:string){
 const posted=journals.filter(j=>j.status==="posted"&&j.date<=to).sort((a,b)=>a.date.localeCompare(b.date)||a.number-b.number);
 const within=posted.filter(j=>j.date>=from),before=posted.filter(j=>j.date<from);
 const movements=(code:string,js:Journal[])=>{const lines=js.flatMap(j=>j.lines.filter(l=>l.code===code));return {debit:safeSum(lines.map(l=>l.debit)),credit:safeSum(lines.map(l=>l.credit))}};
 const statement=accounts.map(a=>{const opening=movements(a.code,before),period=movements(a.code,within),net=opening.debit-opening.credit+period.debit-period.credit;const normal=["Asset","Expense"].includes(a.type)?1:-1;return {...a,opening:opening.debit-opening.credit,debit:period.debit,credit:period.credit,net,closing:net*normal,period:(period.debit-period.credit)*normal}});
 const revenue=safeSum(statement.filter(x=>x.type==="Revenue").map(x=>x.period)),expense=safeSum(statement.filter(x=>x.type==="Expense").map(x=>x.period)),netProfit=revenue-expense;
 const asset=safeSum(statement.filter(x=>x.type==="Asset").map(x=>x.closing)),liability=safeSum(statement.filter(x=>x.type==="Liability").map(x=>x.closing)),equity=safeSum(statement.filter(x=>x.type==="Equity").map(x=>x.closing));
 const earnings=safeSum(statement.filter(x=>["Revenue","Expense"].includes(x.type)).map(x=>-x.net));
 const totalEquity=equity+earnings,cashAccounts=new Set(accounts.filter(a=>a.cash).map(a=>a.code)),cashMovement=(j:Journal)=>safeSum(j.lines.filter(l=>cashAccounts.has(l.code)).map(l=>l.debit-l.credit));
 const openingCash=safeSum(before.map(cashMovement)),closingCash=safeSum(posted.map(cashMovement));
 const flow=ACTIVITIES.map(activity=>({activity,value:safeSum(within.filter(j=>j.activity===activity).map(cashMovement))}));
 const cashNet=safeSum(flow.map(x=>x.value));
 const trial=statement.map(x=>({...x,debitBalance:Math.max(x.net,0),creditBalance:Math.max(-x.net,0)}));
 const trialDebit=safeSum(trial.map(x=>x.debitBalance)),trialCredit=safeSum(trial.map(x=>x.creditBalance));
 const trend=Array.from(new Set(within.map(j=>j.date.slice(0,7)))).sort().map(month=>{const js=within.filter(j=>j.date.startsWith(month));let r=0,e=0;for(const a of accounts){if(a.type!=="Revenue"&&a.type!=="Expense")continue;const m=movements(a.code,js);if(a.type==="Revenue")r+=m.credit-m.debit;else e+=m.debit-m.credit}return {month,revenue:r,expense:e,profit:r-e}});
 return {posted,within,statement,trial,trialDebit,trialCredit,revenue,expense,netProfit,asset,liability,equity,earnings,totalEquity,balanceDifference:asset-liability-totalEquity,openingCash,closingCash,flow,cashNet,cashDifference:openingCash+cashNet-closingCash,trend};
}
export function ledgerFor(code:string,accounts:Account[],journals:Journal[],from:string,to:string){
 const a=accounts.find(x=>x.code===code);if(!a)return {opening:0,lines:[],closing:0};
 const signed=(l:Line)=>["Asset","Expense"].includes(a.type)?l.debit-l.credit:l.credit-l.debit;
 const list=journals.filter(j=>j.status==="posted"&&j.date<=to).sort((a,b)=>a.date.localeCompare(b.date)||a.number-b.number);
 const opening=safeSum(list.filter(j=>j.date<from).flatMap(j=>j.lines.filter(l=>l.code===code).map(signed)));let running=opening;
 const lines=list.filter(j=>j.date>=from).flatMap(j=>j.lines.filter(l=>l.code===code).map(l=>{running+=signed(l);return {...l,date:j.date,number:j.number,description:j.description,balance:running}}));
 return {opening,lines,closing:running};
}
