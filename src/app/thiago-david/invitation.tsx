import Image from "next/image";
import { ThiagoCountdown } from "./countdown";
import { readCountdownSnapshot } from "./event-time";
import { MAPS_URL, WHATSAPP_MAMA, WHATSAPP_PAPA } from "./links";
import manifest from "../../../public/thiago-david/layers/manifest.json";

const CARD_WIDTH = 682;
const CARD_HEIGHT = 1024;

const MOTION_CLASS: Record<string, string> = {
  "balloon-left": "td-motion td-motion-balloon-left",
  "balloon-right": "td-motion td-motion-balloon-right",
  "bunting-left": "td-motion td-motion-bunting-left",
  "bunting-right": "td-motion td-motion-bunting-right",
};

const MOTION_LAYERS = manifest.layers
  .filter((layer) => MOTION_CLASS[layer.id])
  .map((layer) => ({
    id: layer.id,
    src: layer.src,
    className: MOTION_CLASS[layer.id],
    width: layer.px.width,
    height: layer.px.height,
    left: layer.left,
    top: layer.top,
    widthPct: layer.width,
  }));

/**
 * Subtle piece motion (balloons + bunting) over patched live base.
 * Canonical tarjeta.jpg/webp untouched. Hotspots + countdown intact.
 */
export function ThiagoInvitation() {
  const countdownInitial = readCountdownSnapshot();

  return (
    <main className="td-page">
      <div className="td-shell">
        <h1 className="td-sr-only">
          Baby Shower de Thiago David — domingo 10 de enero de 2027, 16:00
        </h1>

        <div className="td-card-wrap">
          <div className="td-card-stage td-float">
            <Image
              className="td-card-img"
              src="/thiago-david/tarjeta-live.webp"
              alt="Invitación Baby Shower de Thiago David: domingo 10 de enero, 16:00, García Reyes 561, Santiago Centro, Salón de eventos"
              width={CARD_WIDTH}
              height={CARD_HEIGHT}
              priority
              /* Avoid Next optimizer downscale (w≈640@q75) then CSS upscale → blur */
              unoptimized
              sizes="(max-width: 640px) 100vw, min(92vw, 42rem)"
            />

            <div className="td-motion-layers" aria-hidden="true">
              {MOTION_LAYERS.map((layer) => (
                <Image
                  key={layer.id}
                  className={layer.className}
                  src={`${layer.src}?v=subtle1`}
                  alt=""
                  width={layer.width}
                  height={layer.height}
                  sizes="(max-width: 640px) 40vw, 22vw"
                  unoptimized
                  style={{
                    left: layer.left,
                    top: layer.top,
                    width: layer.widthPct,
                  }}
                />
              ))}
            </div>

            <div className="td-overlay">
              <ThiagoCountdown initial={countdownInitial} />

              <a
                className="td-hotspot td-hotspot-mama"
                href={WHATSAPP_MAMA}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Confirmar asistencia con mamá, Yudaniela Luquez, por WhatsApp"
              >
                Mamá
              </a>
              <a
                className="td-hotspot td-hotspot-papa"
                href={WHATSAPP_PAPA}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Confirmar asistencia con papá, Cándido Arismendi, por WhatsApp"
              >
                Papá
              </a>
              <a
                className="td-hotspot td-hotspot-maps"
                href={MAPS_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="Cómo llegar: García Reyes 561, Santiago Centro, abrir en Google Maps"
              >
                Cómo Llegar
              </a>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
