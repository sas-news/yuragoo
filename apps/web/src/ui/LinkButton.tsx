// Anchor styled as a Button (2026-11-17): the "Play on Discord" entry is a
// link, not a button — it opens the App Directory in a new tab. Reusing the
// Button variant classes keeps the chamfered teal plate identical.
import type { AnchorHTMLAttributes } from "react";
import { buttonVariantClass, type ButtonProps } from "./Button";
import styles from "./ui.module.css";

export interface LinkButtonProps extends AnchorHTMLAttributes<HTMLAnchorElement> {
  readonly variant?: NonNullable<ButtonProps["variant"]>;
}

export function LinkButton({ variant = "plain", className, children, ...rest }: LinkButtonProps) {
  const merged = [buttonVariantClass(variant), styles.linkButton, className]
    .filter((c) => c !== undefined && c !== "")
    .join(" ");
  return (
    <a className={merged} {...rest}>
      {children}
    </a>
  );
}
