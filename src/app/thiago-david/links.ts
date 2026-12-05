const MAMA_MESSAGE =
  "Hola Yudaniela, recibí la invitación al Baby Shower de Thiago David y quiero confirmar mi asistencia. ¡Nos vemos!";

const PAPA_MESSAGE =
  "Hola Cándido, recibí la invitación al Baby Shower de Thiago David y quiero confirmar mi asistencia. ¡Nos vemos!";

export const WHATSAPP_MAMA =
  `https://wa.me/56998975858?text=${encodeURIComponent(MAMA_MESSAGE)}` as const;

export const WHATSAPP_PAPA =
  `https://wa.me/56966411017?text=${encodeURIComponent(PAPA_MESSAGE)}` as const;

export const MAPS_URL =
  "https://maps.app.goo.gl/Q6DeQwSLS79FtMSw8?g_st=iw" as const;
