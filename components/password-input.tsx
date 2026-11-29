"use client";

import { useState, type ComponentProps } from "react";
import { Eye, EyeOff } from "lucide-react";
import styles from "./password-input.module.css";

type PasswordInputProps = Omit<ComponentProps<"input">, "type"> & {
  id: string;
  visibilityLabel?: string;
};

export function PasswordInput({
  id,
  className,
  visibilityLabel = "password",
  ...props
}: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  const Icon = visible ? EyeOff : Eye;

  return (
    <div className={styles.control}>
      <input
        {...props}
        id={id}
        type={visible ? "text" : "password"}
        className={[styles.input, className].filter(Boolean).join(" ")}
      />
      <button
        type="button"
        className={styles.toggle}
        disabled={props.disabled}
        aria-label={`${visible ? "Hide" : "Show"} ${visibilityLabel}`}
        aria-controls={id}
        aria-pressed={visible}
        onClick={() => setVisible((current) => !current)}
      >
        <Icon size={17} aria-hidden="true" />
        <span>{visible ? "Hide" : "Show"}</span>
      </button>
    </div>
  );
}
