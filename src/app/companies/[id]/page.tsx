import { notFound } from "next/navigation";

/**
 * There is no company API (GET /api/v1/companies 404s), so these pages only
 * ever showed the demo employers (/companies/c1…c6). Every URL here is a 404
 * until a real company directory exists.
 */
export default function Page() {
  notFound();
}
