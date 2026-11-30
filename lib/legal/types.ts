export type TermsBlock =
  | string
  | { list: string[] }
  | {
      contact: {
        name: string;
        website: string;
        email: string;
        telephone: string;
      };
    };

export type TermsDocument = {
  /** Stable identifier recorded with every acceptance. */
  version: string;
  title: string;
  /** ISO date the terms take effect (owner-supplied). */
  effectiveDate: string;
  /** ISO date this revision was published on the website. */
  lastUpdated: string;
  website: string;
  intro: string[];
  sections: { title: string; blocks: TermsBlock[] }[];
};
