import Link from "@/components/app-link";
import type { TermsDocument as Terms } from "@/lib/legal/types";

const longDate = (iso: string) =>
  new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${iso}T00:00:00Z`));

const anchor = (index: number) => `section-${index + 1}`;

/** Renders a published Terms version without altering its wording. */
export function TermsDocument({
  terms,
  current,
}: {
  terms: Terms;
  current: boolean;
}) {
  return (
    <article className="container legal-document" aria-labelledby="terms-title">
      <header className="page-heading">
        <span className="eyebrow">Rose Cleaning</span>
        <h1 id="terms-title">{terms.title}</h1>
        <dl className="legal-meta">
          <div>
            <dt>Effective date</dt>
            <dd>
              <time dateTime={terms.effectiveDate}>
                {longDate(terms.effectiveDate)}
              </time>
            </dd>
          </div>
          <div>
            <dt>Last updated</dt>
            <dd>
              <time dateTime={terms.lastUpdated}>
                {longDate(terms.lastUpdated)}
              </time>
            </dd>
          </div>
          <div>
            <dt>Version</dt>
            <dd>{terms.version}</dd>
          </div>
          <div>
            <dt>Website</dt>
            <dd>
              <a className="text-link" href={terms.website}>
                {terms.website}
              </a>
            </dd>
          </div>
        </dl>
        {!current && (
          <p className="notice" role="note">
            This is an earlier version kept for reference.{" "}
            <Link className="text-link" href="/terms">
              Read the current Terms and Conditions
            </Link>
          </p>
        )}
      </header>
      <div className="prose legal-prose">
        {terms.intro.map((paragraph) => (
          <p key={paragraph}>{paragraph}</p>
        ))}
        <nav aria-labelledby="terms-contents" className="legal-contents">
          <h2 id="terms-contents">Contents</h2>
          <ol>
            {terms.sections.map((section, index) => (
              <li key={section.title}>
                <a className="text-link" href={`#${anchor(index)}`}>
                  {section.title}
                </a>
              </li>
            ))}
          </ol>
        </nav>
        {terms.sections.map((section, index) => (
          <section
            key={section.title}
            id={anchor(index)}
            aria-labelledby={`${anchor(index)}-title`}
            className="legal-section"
          >
            <h2 id={`${anchor(index)}-title`}>
              {index + 1}. {section.title}
            </h2>
            {section.blocks.map((block, blockIndex) =>
              typeof block === "string" ? (
                <p key={blockIndex}>{block}</p>
              ) : "list" in block ? (
                <ul key={blockIndex}>
                  {block.list.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              ) : (
                <address key={blockIndex} className="legal-contact">
                  <strong>{block.contact.name}</strong>
                  <span>
                    Website:{" "}
                    <a className="text-link" href={block.contact.website}>
                      {block.contact.website}
                    </a>
                  </span>
                  <span>
                    Email:{" "}
                    <a
                      className="text-link"
                      href={`mailto:${block.contact.email}`}
                    >
                      {block.contact.email}
                    </a>
                  </span>
                  <span>
                    Telephone:{" "}
                    <a
                      className="text-link"
                      href={`tel:+44${block.contact.telephone.replace(/^0/, "")}`}
                    >
                      {block.contact.telephone}
                    </a>
                  </span>
                </address>
              ),
            )}
          </section>
        ))}
        <p className="legal-updated">
          Last Updated:{" "}
          <time dateTime={terms.lastUpdated}>{longDate(terms.lastUpdated)}</time>
        </p>
      </div>
    </article>
  );
}
