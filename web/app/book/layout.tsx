import { buildMetadata } from "@/lib/seo/metadata";

export const metadata = buildMetadata({
  title: "Book a Free Site Visit",
  description:
    "Book a free, guided site visit to NAVA Manchanbale — premium plots in North Bengaluru (Chikkaballapur). Pick a weekend slot and our team will host you on site.",
  path: "/book",
  keywords: ["NAVA Manchanbale site visit", "book plot site visit North Bengaluru", "NAVA by Xsquared"],
});

export default function BookLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      {/* eslint-disable-next-line @next/next/no-page-custom-font */}
      <link
        href="https://fonts.googleapis.com/css2?family=Barlow+Semi+Condensed:wght@500;700&family=Poppins:wght@300;400;500&display=swap"
        rel="stylesheet"
      />
      {children}
    </>
  );
}
