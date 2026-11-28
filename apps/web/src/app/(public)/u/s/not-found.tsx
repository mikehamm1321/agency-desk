// Every link that does not work ends here: one message in English and Spanish, nothing that says which case it was.
import type { Metadata } from "next";
import { LinkGone } from "@/components/upload/LinkGone";

export const metadata: Metadata = { title: "Link no longer works · Enlace que ya no funciona", referrer: "no-referrer" };

export default function UploadLinkNotFound() {
  return <LinkGone />;
}
