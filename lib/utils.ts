import {clsx, type ClassValue} from "clsx";
import {twMerge} from "tailwind-merge";
export function cn(...inputs: ClassValue[]) { return twMerge(clsx(inputs)); }
export function money(n:number){return new Intl.NumberFormat("en-US",{style:"currency",currency:"USD",maximumFractionDigits:0}).format(n)}
export function fmt(n:number){return new Intl.NumberFormat("en-US").format(n)}
export function initials(name:string){return name.trim().split(/\s+/).slice(0,2).map(n=>n[0]?.toUpperCase()).join("")}
export function csvText(rows:(string|number)[][]){
 return rows.map(row=>row.map(value=>{let s=String(value); if(typeof value==="string"&&/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"'}).join(",")).join("\r\n");
}
export function downloadCsv(filename:string,rows:(string|number)[][]){
 const url=URL.createObjectURL(new Blob(["\ufeff"+csvText(rows)],{type:"text/csv;charset=utf-8;"}));
 const a=document.createElement("a");a.href=url;a.download=filename;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function paginate<T>(items:T[], page:number,size:number){const pages=Math.max(1,Math.ceil(items.length/size));const current=Math.max(1,Math.min(page,pages));return {items:items.slice((current-1)*size,current*size),page:current,pages,total:items.length}}
