import "./globals.css";

export const metadata = {
  title: "Fam — your people, in one place",
  description:
    "Messages, photos, a shared calendar, and a weekly check-in for your family — no matter what phone anyone has.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
