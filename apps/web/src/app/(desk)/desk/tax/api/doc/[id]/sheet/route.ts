// GET /desk/tax/api/doc/<id>/sheet?format=pdf|csv: the CrossLink data sheet of a checked document, tax IDs masked.
import { deskRoute, NO_STORE } from "@/lib/tax-desk/http";
import { SheetFormat } from "@/lib/tax-desk/schemas";
import { sheetFile } from "@/lib/tax-desk/sheet";
import { TaxDeskError } from "@/lib/tax-desk/types";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await params;
  return deskRoute(request, async ({ store, session }) => {
    const format = SheetFormat.safeParse(new URL(request.url).searchParams.get("format") ?? "pdf");
    if (!format.success) throw new TaxDeskError("bad_request");
    const file = await sheetFile(await store.handoffSource(session.actor, id), format.data, session.lang);
    return new Response(file.bytes as BodyInit, {
      headers: { ...NO_STORE, "Content-Type": file.mimeType, "Content-Disposition": `attachment; filename="${file.fileName}"` },
    });
  });
}
