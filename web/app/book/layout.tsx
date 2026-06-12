import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Xport",
  description: "Schedule a guided site visit at Nava by XSQUARED. Weekends only.",
};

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
