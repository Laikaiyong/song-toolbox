import type { ButtonHTMLAttributes, Ref } from "react";

const variants = {
  primary: "rounded-md bg-text text-page hover:opacity-80",
  secondary: "rounded-md bg-raised hover:bg-line",
  outline: "rounded-md border border-line hover:border-current",
  default: "rounded-md hover:bg-raised",
  destructive: "rounded-md text-bad hover:bg-raised",
  tab: "border-b-2 border-transparent px-0! text-soft hover:text-text aria-pressed:border-text aria-pressed:text-text",
  menu: "w-full justify-start rounded-md hover:bg-raised [&>svg]:shrink-0",
};
const sizes = { sm: "h-8 px-3 text-sm", default: "h-10 px-4", lg: "h-12 px-6 text-lg", icon: "h-10 w-10" };

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  ref?: Ref<HTMLButtonElement>;
  variant?: keyof typeof variants;
  size?: keyof typeof sizes;
};

export function Button({ variant = "default", size = "default", className = "", ...props }: Props) {
  return (
    <button
      type="button"
      className={`inline-flex shrink-0 items-center justify-center gap-2 font-medium whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-45 ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    />
  );
}
