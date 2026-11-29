import type { BookingDraft, Catalogue, Quote } from "./types";

export function calculateQuote(
  draft: BookingDraft,
  catalogue: Catalogue,
): Quote {
  const service = catalogue.services.find(
    (s) => s.id === draft.serviceId && s.kind === "service" && s.active,
  );
  if (!service)
    throw new Error(
      "This service is not currently offered. Please choose another.",
    );
  const options = service.form_config;
  if (service.bookable === false)
    throw new Error("This service requires a quotation. Please contact Rose.");
  if (
    options?.propertyTypes &&
    !options.propertyTypes.includes(draft.propertyType)
  )
    throw new Error("Choose a supported property type.");
  if (draft.frequency && !options?.frequencies?.includes(draft.frequency))
    throw new Error("Choose an available frequency.");
  if (
    draft.hours != null &&
    (!options?.allowHours ||
      draft.hours < (options.minHours ?? 1) ||
      draft.hours > (options.maxHours ?? 12))
  )
    throw new Error("Choose supported cleaning hours.");
  if (
    options?.extras &&
    draft.extras.some((id) => !options.extras!.includes(id))
  )
    throw new Error("This extra is not offered for the selected service.");
  const extras = draft.extras.map((id) => {
    const extra = catalogue.services.find(
      (s) => s.id === id && s.kind === "extra" && s.active,
    );
    if (!extra)
      throw new Error("An extra has changed. Please review your selection.");
    return extra;
  });
  if (new Set(draft.extras).size !== draft.extras.length)
    throw new Error("Choose each extra once.");
  const { pricing } = catalogue;
  const rate = pricing.services[service.id];
  const priced =
    (pricing.demo || pricing.approved) &&
    rate &&
    draft.bedrooms !== null &&
    draft.bathrooms !== null &&
    extras.every((e) => pricing.extras[e.id]);
  const baseMinutes = priced
    ? draft.hours != null
      ? draft.hours * 60
      : rate.baseMinutes +
        (draft.bedrooms ?? 0) * rate.bedroomMinutes +
        (draft.bathrooms ?? 0) * rate.bathroomMinutes
    : (service.duration_minutes ?? 0);
  const durationMinutes =
    baseMinutes +
    extras.reduce(
      (sum, e) =>
        sum +
        (priced ? pricing.extras[e.id].minutes : (e.duration_minutes ?? 0)),
      0,
    );
  const baseTotal = priced
    ? Math.max(
        rate.minimumPence,
        Math.ceil((baseMinutes * rate.hourlyPence) / 60),
      )
    : null;
  const lines: Quote["lines"] = [
    {
      label: service.name,
      quantity: priced ? baseMinutes / 60 : 1,
      unitPence: priced ? rate.hourlyPence : null,
      totalPence: baseTotal,
    },
    ...extras.map((e) => ({
      label: e.name,
      quantity: 1,
      unitPence: priced ? pricing.extras[e.id].pence : null,
      totalPence: priced ? pricing.extras[e.id].pence : null,
    })),
  ];
  if (priced)
    lines.push(
      ...pricing.adjustments.map((a) => ({
        label: a.label,
        quantity: 1,
        unitPence: a.pence,
        totalPence: a.pence,
      })),
    );
  if (priced) {
    for (const adjustment of pricing.dateAdjustments ?? []) {
      if (
        draft.date &&
        (adjustment.dates?.includes(draft.date) ||
          adjustment.weekdays?.includes(
            new Date(`${draft.date}T12:00:00Z`).getUTCDay(),
          ))
      )
        lines.push({
          label: adjustment.label,
          quantity: 1,
          unitPence: adjustment.pence,
          totalPence: adjustment.pence,
        });
    }
    const frequencyPence = draft.frequency
      ? pricing.frequencyAdjustments?.[draft.frequency]
      : undefined;
    if (frequencyPence != null)
      lines.push({
        label: `${draft.frequency} adjustment`,
        quantity: 1,
        unitPence: frequencyPence,
        totalPence: frequencyPence,
      });
  }
  const totalPence = priced
    ? lines.reduce((sum, l) => sum + (l.totalPence ?? 0), 0)
    : null;
  if (
    totalPence !== null &&
    (!Number.isSafeInteger(totalPence) ||
      totalPence < 0 ||
      totalPence > 10000000)
  )
    throw new Error("Please contact Rose for a tailored quotation.");
  if (durationMinutes > 720)
    throw new Error(
      "This property needs a tailored quotation. Please contact Rose.",
    );
  return {
    version: pricing.version,
    kind: !priced ? "unpriced" : pricing.demo ? "demo" : "approved",
    service: service.name,
    property:
      draft.propertyDetails ||
      (draft.bedrooms === null || draft.bathrooms === null
        ? "Property details to be confirmed"
        : `${draft.bedrooms === 0 ? "Studio" : `${draft.bedrooms}-bedroom`} ${draft.propertyType} · ${draft.bathrooms} bathroom${draft.bathrooms === 1 ? "" : "s"}`),
    durationMinutes,
    teamSize: service.team_size,
    lines,
    totalPence,
    note: !priced ? "Price to be confirmed" : pricing.totalNote,
  };
}
export const money = (pence: number | null) =>
  pence === null
    ? "Price to be confirmed"
    : new Intl.NumberFormat("en-GB", {
        style: "currency",
        currency: "GBP",
        maximumFractionDigits: pence % 100 === 0 ? 0 : 2,
      }).format(pence / 100);
