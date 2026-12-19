-- The language a customer gets their papers in: empty = the usual one of the company.
ALTER TABLE "contacts" ADD COLUMN "paper_lang" text DEFAULT '' NOT NULL;