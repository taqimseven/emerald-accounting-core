import type {Metadata} from "next";
import "./globals.css";
export const metadata:Metadata={title:"Emerald | Accounting Core",description:"Modern double-entry bookkeeping and multi-entity financial reporting."};
export default function Layout({children}:{children:React.ReactNode}){return <html lang="en" suppressHydrationWarning><body>{children}</body></html>}
