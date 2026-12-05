import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import "./thiago-david.css";

export const metadata: Metadata = {
  title: {
    absolute: "Baby Shower Thiago David",
  },
  description:
    "Te invitamos a celebrar con nosotros la llegada de Thiago David. Domingo 10 de enero de 2027, 16:00 — García Reyes 561, Santiago Centro.",
  robots: {
    index: false,
    follow: false,
  },
  openGraph: {
    title: "Baby Shower Thiago David",
    description:
      "Domingo 10 de enero de 2027, 16:00. García Reyes 561, Santiago Centro / Salón de eventos.",
    images: [
      {
        url: "/thiago-david/tarjeta.jpg",
        width: 682,
        height: 1024,
        alt: "Invitación Baby Shower de Thiago David",
      },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: "#b8dff5",
  width: "device-width",
  initialScale: 1,
  colorScheme: "only light",
};

export default function ThiagoDavidLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return children;
}
