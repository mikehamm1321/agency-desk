// A message with the agency's phone in it, the number as a tel: link (telParts in lib/quote/copy.ts). Used by the
// calculator and the upload pages for every "call the agency" next step.
import { officePhone, telParts } from "@/lib/quote/copy";

export function TelText({ text, phone }: { text: string; phone: string | null }) {
  return (
    <>
      {telParts(text, officePhone(phone)).map((p, i) =>
        typeof p === "string"
          ? p
          : <a key={i} href={p.tel} className="whitespace-nowrap underline" data-testid="agency-phone">{p.text}</a>,
      )}
    </>
  );
}
