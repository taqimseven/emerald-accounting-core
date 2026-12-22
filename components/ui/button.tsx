import * as React from "react";
import {Slot} from "@radix-ui/react-slot";
import {cva, type VariantProps} from "class-variance-authority";
import {cn} from "@/lib/utils";
export const buttonVariants=cva("inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:pointer-events-none disabled:opacity-45",{variants:{variant:{default:"bg-primary text-white hover:brightness-95",outline:"border border-border bg-card text-foreground hover:bg-secondary",ghost:"text-muted hover:bg-secondary hover:text-foreground",danger:"bg-red-600 text-white hover:bg-red-700"},size:{default:"h-10 px-4",sm:"h-8 px-3 text-xs",icon:"h-9 w-9 p-0"}},defaultVariants:{variant:"default",size:"default"}});
export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement>,VariantProps<typeof buttonVariants>{asChild?:boolean}
export const Button=React.forwardRef<HTMLButtonElement,ButtonProps>(({className,variant,size,asChild=false,...props},ref)=>{const Comp=asChild?Slot:"button";return <Comp ref={ref} className={cn(buttonVariants({variant,size}),className)} {...props}/>});
Button.displayName="Button";
