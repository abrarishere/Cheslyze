import type { ReactNode } from "react";
import Button from "./Button";

type Props = {
  label: string;
  title?: string;
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
  variant?: "primary" | "secondary" | "ghost" | "selected" | "danger";
};

export default function IconButton({
  label,
  title = label,
  children,
  onClick,
  disabled,
  className = "",
  variant = "secondary",
}: Props) {
  return (
    <Button
      type="button"
      variant={variant}
      size="icon"
      aria-label={label}
      title={title}
      onClick={onClick}
      disabled={disabled}
      className={className}
    >
      {children}
    </Button>
  );
}
