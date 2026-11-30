"use client";
import { useRef } from "react";
import Link from "@/components/app-link";
import { PhotoFrame } from "./photo-frame";
import Image from "next/image";
import { serviceImage, serviceCatalogue } from "@/lib/service-catalogue";
import { calculateQuote, money } from "@/lib/pricing";
import type { Catalogue } from "@/lib/types";
export function CustomerServices({ catalogue }: { catalogue: Catalogue }) {
  const track = useRef<HTMLDivElement>(null);
  function move(direction: number) {
    track.current?.scrollBy({
      left: direction * 330,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }
  return (
    <div className="stack">
      <div className="actions">
        <button
          type="button"
          className="btn secondary small"
          onClick={() => move(-1)}
          aria-label="Previous services"
        >
          ← Previous
        </button>
        <button
          type="button"
          className="btn secondary small"
          onClick={() => move(1)}
          aria-label="Next services"
        >
          Next →
        </button>
      </div>
      <div
        className="customer-service-carousel"
        ref={track}
        tabIndex={0}
        role="region"
        aria-label="Cleaning services"
        onKeyDown={(e) => {
          if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
            e.preventDefault();
            move(e.key === "ArrowRight" ? 1 : -1);
          }
        }}
      >
        {catalogue.services
          .filter((s) => s.kind === "service" && s.active)
          .map((service) => {
            const photo = serviceCatalogue.find((s) => s.id === service.id);
            const bookable =
              service.bookable ??
              ["regular", "one-off", "deep", "end-of-tenancy"].includes(
                service.id,
              );
            const quote = bookable
              ? calculateQuote(
                  {
                    serviceId: service.id,
                    propertyType: "flat",
                    bedrooms: 1,
                    bathrooms: 1,
                    postcode: "",
                    address: "",
                    extras: [],
                    date: "",
                    windowId: "",
                    pets: "",
                    access: "",
                    notes: "",
                  },
                  catalogue,
                )
              : null;
            return (
              <article className="card stack" key={service.id}>
                <PhotoFrame>
                  <Image
                    src={
                      photo
                        ? serviceImage(photo)
                        : "/images/photography/regular-whatsapp.webp"
                    }
                    alt={photo?.alt || "A home being cleaned"}
                    width={600}
                    height={400}
                    style={{ width: "100%", height: 210, objectFit: "cover" }}
                  />
                </PhotoFrame>
                <h2>{service.name}</h2>
                <p>{service.description}</p>
                <p>
                  <strong>
                    {quote ? money(quote.totalPence) : "Quote on request"}
                  </strong>
                  {quote?.kind === "demo" && (
                    <span className="pill">Sample pricing</span>
                  )}
                </p>
                {quote?.totalPence != null && (
                  <small>
                    Example: 1 bedroom, 1 bathroom. Options and dates may change
                    the total.
                  </small>
                )}
                <Link
                  className="btn"
                  href={
                    bookable
                      ? `/dashboard/services/${service.id}`
                      : service.id === "office-cleaning"
                        ? "/office-quote"
                        : `/contact?service=${encodeURIComponent(service.name)}`
                  }
                >
                  {bookable ? "Select service" : "Request a quote"}
                </Link>
              </article>
            );
          })}
      </div>
    </div>
  );
}
