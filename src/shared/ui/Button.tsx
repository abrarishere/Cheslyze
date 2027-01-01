import type { ButtonHTMLAttributes } from "react";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "ghost" | "selected" | "danger";
  size?: "sm" | "md" | "icon" | "nav";
};

const VARIANT_CLASSES = {
  primary: "ui-button--primary",
  secondary: "ui-button--secondary",
  ghost: "ui-button--ghost",
  selected: "ui-button--selected",
  danger: "ui-button--danger",
} as const;

const SIZE_CLASSES = {
  sm: "ui-button--sm",
  md: "ui-button--md",
  icon: "ui-button--icon",
  nav: "ui-button--nav",
} as const;

export default function Button({
  variant = "secondary",
  size = "sm",
  className = "",
  type = "button",
  ...props
}: Props) {
  return (
    <button
      {...props}
      type={type}
      className={[
        "ui-button",
        VARIANT_CLASSES[variant],
        SIZE_CLASSES[size],
        className,
      ]
        .filter(Boolean)
        .join(" ")}
    />
  );
}
