"use client";
import { useState } from "react";
import Link from "@/components/app-link";
import geography from "@/data/london-boroughs.json";
export function CustomerMap({
  counts,
}: {
  counts: { code: string; customers: number }[];
}) {
  const [selected, setSelected] = useState("");
  const values = new Map(counts.map((r) => [r.code, Number(r.customers)]));
  const max = Math.max(1, ...values.values());
  const area = geography.areas.find((a) => a.code === selected);
  const mapped = counts
    .filter((a) => a.code !== "unmapped")
    .reduce((s, a) => s + Number(a.customers), 0);
  return (
    <section className="card customer-map">
      <div className="section-heading">
        <div>
          <h2>Customers across London</h2>
          <p className="small">
            {mapped} mapped customers · Default address · All time
          </p>
        </div>
        <span className="map-key">
          Low <i /> High
        </span>
      </div>
      <svg
        viewBox={`-8 -8 ${geography.width + 16} ${geography.height + 16}`}
        role="group"
        aria-label="London borough customer distribution"
      >
        {geography.areas.map((a) => {
          const count = values.get(a.code) || 0;
          return (
            <a
              href={`/admin/customers?area=${a.code}`}
              key={a.code}
              aria-label={`${a.name}: ${count} customers. View customers.`}
              onFocus={() => setSelected(a.code)}
              onMouseEnter={() => setSelected(a.code)}
            >
              <path
                d={a.path}
                fill={
                  count
                    ? `rgba(228,174,152,${0.3 + (0.6 * count) / max})`
                    : "#434047"
                }
                stroke={selected === a.code ? "#fff2df" : "#202127"}
                strokeWidth={selected === a.code ? 2 : 1.1}
                fillRule="evenodd"
              >
                <title>
                  {a.name}: {count} customers
                </title>
              </path>
            </a>
          );
        })}
      </svg>
      <div className="map-selection">
        <label className="sr-only" htmlFor="borough-select">
          Select London area
        </label>
        <select
          id="borough-select"
          value={selected}
          onChange={(e) => setSelected(e.target.value)}
        >
          <option value="">Select an area</option>
          {geography.areas.map((a) => (
            <option key={a.code} value={a.code}>
              {a.name} · {values.get(a.code) || 0}
            </option>
          ))}
        </select>
        {area && (
          <Link
            className="text-link"
            href={`/admin/customers?area=${area.code}`}
          >
            View {values.get(area.code) || 0} customers →
          </Link>
        )}
      </div>
      <p className="small">
        <Link className="text-link" href="/admin/customers?area=unmapped">
          {values.get("unmapped") || 0} unmapped / outside London
        </Link>{" "}
        · One count per customer.
      </p>
      <details className="map-source">
        <summary>Geographic sources</summary>
        <p>
          GLA official borough boundaries (2017), generalised for display.
          Postcode lookup: ONS August 2026. Missing or unverified postcodes
          remain unmapped.
        </p>
        <a href={geography.source} target="_blank" rel="noreferrer">
          GLA boundaries
        </a>
        {" · "}
        <a
          href="https://www.arcgis.com/home/item.html?id=189f78ab06fd4df4a35fe806d022c563"
          target="_blank"
          rel="noreferrer"
        >
          ONS postcode directory
        </a>
        <p>{geography.licence}</p>
      </details>
    </section>
  );
}
