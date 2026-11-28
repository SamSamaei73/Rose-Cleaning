"use client";
import { useState } from "react";
import type { Profile, Address } from "@/lib/types";
import { api, Message } from "./ui";
export function OnboardingForm({
  profile,
  address,
  next,
}: {
  profile: Profile;
  address?: Address;
  next: string;
}) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="card stack"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        const f = new FormData(e.currentTarget);
        try {
          const result = await api<{ redirect: string }>("account/onboarding", {
            profile: { full_name: f.get("full_name"), phone: f.get("phone") },
            address: {
              id: address?.id,
              label: "Home",
              line1: f.get("line1"),
              line2: f.get("line2"),
              city: f.get("city"),
              postcode: f.get("postcode"),
              property_notes: f.get("property_notes"),
              is_default: true,
            },
            next,
          });
          window.location.assign(result.redirect);
        } catch (e) {
          setError((e as Error).message);
          setBusy(false);
        }
      }}
    >
      <Message error={error} />
      <p>{profile.email}</p>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="onboard-name">Full name</label>
          <input
            id="onboard-name"
            name="full_name"
            required
            minLength={2}
            maxLength={120}
            autoComplete="name"
            defaultValue={profile.full_name}
          />
        </div>
        <div className="field">
          <label htmlFor="onboard-phone">Contact phone number</label>
          <input
            id="onboard-phone"
            name="phone"
            type="tel"
            required
            minLength={7}
            maxLength={30}
            autoComplete="tel"
            defaultValue={profile.phone}
          />
        </div>
      </div>
      <div className="field">
        <label htmlFor="onboard-line1">Address line 1</label>
        <input
          id="onboard-line1"
          name="line1"
          autoComplete="address-line1"
          required
          minLength={3}
          maxLength={150}
          defaultValue={address?.line1 || address?.address}
        />
      </div>
      <div className="field">
        <label htmlFor="onboard-line2">Address line 2 (optional)</label>
        <input
          id="onboard-line2"
          name="line2"
          autoComplete="address-line2"
          maxLength={150}
          defaultValue={address?.line2}
        />
      </div>
      <div className="grid-2">
        <div className="field">
          <label htmlFor="onboard-city">Town / city</label>
          <input
            id="onboard-city"
            name="city"
            autoComplete="address-level2"
            required
            minLength={2}
            maxLength={100}
            defaultValue={address?.city}
          />
        </div>
        <div className="field">
          <label htmlFor="onboard-postcode">UK postcode</label>
          <input
            id="onboard-postcode"
            name="postcode"
            autoComplete="postal-code"
            required
            maxLength={12}
            defaultValue={address?.postcode}
          />
        </div>
      </div>
      <div className="field">
        <label htmlFor="onboard-notes">Property notes (optional)</label>
        <textarea
          id="onboard-notes"
          name="property_notes"
          maxLength={1500}
          defaultValue={address?.property_notes}
        />
        <small>
          Keep access codes separate. You can add protected instructions to your
          booking.
        </small>
      </div>
      <button className="btn" disabled={busy}>
        {busy ? "Saving…" : "Save and continue"}
      </button>
    </form>
  );
}
