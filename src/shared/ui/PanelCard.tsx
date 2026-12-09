import type { ReactNode } from "react";

type Props = {
  as?: "div" | "section" | "label";
  density?: "compact" | "normal" | "none";
  variant?: "surface" | "outline";
  className?: string;
  children: ReactNode;
};

const DENSITY_CLASSES = {
  compact: "p-1.5",
  normal: "p-2.5",
  none: "p-0",
} as const;

const VARIANT_CLASSES = {
  surface: "bg-transparent",
  outline: "border-y border-[var(--border-subtle)] bg-transparent",
} as const;

export default function PanelCard({
  as = "div",
  density = "compact",
  variant = "surface",
  className = "",
  children,
}: Props) {
  const Element = as;
  return (
    <Element
      className={[
        "min-w-0",
        VARIANT_CLASSES[variant],
        DENSITY_CLASSES[density],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    >
      {children}
    </Element>
  );
}
