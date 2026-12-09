import {
  createElement,
  type ComponentProps,
  type ElementType,
  type ReactNode,
} from "react";

type Props<T extends ElementType> = {
  as?: T;
  className?: string;
  children?: ReactNode;
} & Omit<ComponentProps<T>, "as" | "className" | "children">;

export default function ScrollArea<T extends ElementType = "div">({
  as,
  className,
  children,
  ...props
}: Props<T>) {
  return createElement(
    as ?? "div",
    {
      ...props,
      className: ["app-scroll-area", className].filter(Boolean).join(" "),
    },
    children,
  );
}
