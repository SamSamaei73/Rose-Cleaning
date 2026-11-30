"use client";
import { forwardRef } from "react";

export const termsRequiredMessage =
  "Please accept the Terms and Conditions to create your account.";

/**
 * Mandatory, never pre-ticked Terms acceptance. The link opens the published
 * document in a new tab so anything already typed into the form is kept.
 */
export const TermsConsent = forwardRef<
  HTMLInputElement,
  {
    id: string;
    checked: boolean;
    onChange: (checked: boolean) => void;
    error?: string;
    disabled?: boolean;
  }
>(function TermsConsent({ id, checked, onChange, error, disabled }, ref) {
  const errorId = `${id}-error`;
  return (
    <div className="terms-consent">
      <div className="check-label">
        <input
          ref={ref}
          id={id}
          name="termsAccepted"
          type="checkbox"
          checked={checked}
          disabled={disabled}
          aria-required="true"
          aria-label="I have read and agree to the Terms and Conditions"
          aria-invalid={Boolean(error)}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => onChange(event.target.checked)}
        />
        {/* The link sits outside the <label> so activating it never toggles
            the checkbox, and each control works on its own. */}
        <span>
          <label htmlFor={id}>I have read and agree to the</label>{" "}
          <a
            className="text-link"
            href="/terms"
            target="_blank"
            rel="noopener"
          >
            Terms and Conditions
            <span className="sr-only"> (opens in a new tab)</span>
          </a>
          <span aria-hidden="true">.</span>
        </span>
      </div>
      {error && (
        <small id={errorId} className="auth-field-error" role="alert">
          {error}
        </small>
      )}
    </div>
  );
});
