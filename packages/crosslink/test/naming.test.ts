import { describe, expect, it } from "vitest";
import { MAX_NAME, archiveFileName, archiveFileNames, asciiFold } from "../src/index.ts";

const SAFE = /^[A-Za-z0-9_.-]+$/;

describe("archiveFileName", () => {
  it("Last_First_Form_Issuer_Year.ext", () => {
    expect(archiveFileName({ last: "Last", first: "First", formType: "W-2", issuer: "Sample Employer", taxYear: 2026, ext: "pdf" }))
      .toBe("Last_First_W-2_SampleEmployer_2026.pdf");
    expect(archiveFileName({ last: "Oyelaran", first: "Caleb", formType: "SSA-1099", issuer: "Social Security Administration", taxYear: "2026" }))
      .toBe("Oyelaran_Caleb_SSA-1099_SocialSecurityAdministration_2026.pdf");
  });

  it("folds accents and letters outside ASCII", () => {
    expect(archiveFileName({ last: "Avendaño Zúñiga", first: "Raúl", formType: "1095-A", issuer: "Quillon Care Plan Inc.", taxYear: 2026 }))
      .toBe("AvendanoZuniga_Raul_1095-A_QuillonCarePlanInc_2026.pdf");
    expect(asciiFold("Straße Øster Łódź Æsir")).toBe("Strasse Oster Lodz AEsir");
    expect(archiveFileName({ last: "Ibáñez", first: "Begoña", formType: "W-2", issuer: "Brindlewood Bakery & Café", taxYear: 2026 }))
      .toBe("Ibanez_Begona_W-2_BrindlewoodBakeryCafe_2026.pdf");
  });

  it("drops punctuation, slashes, dots and anything that could escape a folder", () => {
    const n = archiveFileName({ last: "O'Brien-Smith", first: "J. R.", formType: "1099-NEC", issuer: "../../etc/passwd; rm -rf /", taxYear: 2026, ext: ".PDF" });
    expect(n).toBe("OBrien-Smith_JR_1099-NEC_etcpasswdrm-rf_2026.pdf");
    expect(n).toMatch(SAFE);
    expect(archiveFileName({ last: "--Lee--", first: "Ann", formType: "ID", issuer: null, taxYear: null })).toBe("Lee_Ann_ID.pdf");
    expect(archiveFileName({ last: "王", first: "", formType: "W-2", taxYear: "26" })).toBe("Client_W-2.pdf");
  });

  it("refuses an unsafe extension", () => {
    expect(() => archiveFileName({ last: "A", first: "B", formType: "W-2", ext: "pdf/../x" })).toThrow(/bad file extension/);
    expect(() => archiveFileName({ last: "A", first: "B", formType: "W-2", ext: "" })).toThrow(/bad file extension/);
    expect(archiveFileName({ last: "A", first: "B", formType: "W-2", ext: "JPG" })).toBe("A_B_W-2.jpg");
  });

  it("stays within 120 characters, shortening the issuer first", () => {
    const long = archiveFileName({
      last: "Wolfeschlegelsteinhausenbergerdorffwelchevoralternwarengewissenhaft",
      first: "Hubert Blaine Maximilian Alexander",
      formType: "1099-MISC", issuer: "The Extremely Long Name Of A Payer Company That Goes On And On Incorporated", taxYear: 2026,
    });
    expect(long.length).toBeLessThanOrEqual(MAX_NAME);
    expect(long).toMatch(SAFE);
    expect(long).toMatch(/_1099-MISC_.*2026\.pdf$/);
    expect(long.startsWith("Wolfeschlegel")).toBe(true);
    const huge = archiveFileName({ last: "A".repeat(300), first: "B".repeat(300), formType: "W-2", issuer: "C".repeat(300), taxYear: 2026 });
    expect(huge.length).toBeLessThanOrEqual(MAX_NAME);
    expect(huge).toMatch(/_W-2_.*2026\.pdf$/);
  });

  it("resolves collisions with _2, _3, ignoring case, still within 120 characters", () => {
    const p = { last: "Martinez", first: "German", formType: "W-2", issuer: "Ashgrove", taxYear: 2026 };
    expect(archiveFileNames([p, p, { ...p, last: "MARTINEZ", first: "GERMAN", issuer: "ASHGROVE" }])).toEqual([
      "Martinez_German_W-2_Ashgrove_2026.pdf", "Martinez_German_W-2_Ashgrove_2026_2.pdf", "MARTINEZ_GERMAN_W-2_ASHGROVE_2026_3.pdf",
    ]);
    expect(archiveFileName(p, ["martinez_german_w-2_ashgrove_2026.PDF"])).toBe("Martinez_German_W-2_Ashgrove_2026_2.pdf");
    const big = { last: "A".repeat(200), first: "B", formType: "W-2", issuer: "C", taxYear: 2026 };
    const names = archiveFileNames([big, big, big]);
    expect(new Set(names.map((n) => n.toLowerCase())).size).toBe(3);
    for (const n of names) expect(n.length).toBeLessThanOrEqual(MAX_NAME);
  });
});
