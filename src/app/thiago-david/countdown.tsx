"use client";

import { useEffect, useState } from "react";
import {
  pad2,
  readCountdownSnapshot,
  type CountdownSnapshot,
} from "./event-time";

function Digit({
  value,
  slot,
  tick,
}: {
  value: string;
  slot: "days" | "hours" | "minutes" | "seconds";
  tick?: boolean;
}) {
  return (
    <span className={`td-digit td-digit-${slot}`}>
      {/* Localized casilla-colored mask over baked-in PNG digits only */}
      <span className="td-digit-mask" aria-hidden="true" />
      <span
        key={tick ? value : undefined}
        className={`td-digit-value${tick ? " td-digit-tick" : ""}`}
      >
        {value}
      </span>
    </span>
  );
}

export function ThiagoCountdown({
  initial,
}: {
  initial: CountdownSnapshot;
}) {
  const [snap, setSnap] = useState<CountdownSnapshot>(initial);

  useEffect(() => {
    setSnap(readCountdownSnapshot());
    const id = window.setInterval(() => {
      setSnap(readCountdownSnapshot());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  if (snap.phase === "today") {
    return (
      <div className="td-countdown-digits" role="status" aria-live="polite">
        <p className="td-countdown-message">
          ¡Hoy celebramos la llegada de Thiago David!
        </p>
      </div>
    );
  }

  if (snap.phase === "after") {
    return (
      <div className="td-countdown-digits" role="status" aria-live="polite">
        <p className="td-countdown-message">
          ¡Gracias por acompañarnos en este día tan especial!
        </p>
      </div>
    );
  }

  const { days, hours, minutes, seconds } = snap.remaining;

  return (
    <div
      className="td-countdown-digits"
      role="timer"
      aria-live="off"
      aria-label={`Faltan ${days} días, ${hours} horas, ${minutes} minutos y ${seconds} segundos`}
    >
      <Digit value={pad2(days)} slot="days" />
      <Digit value={pad2(hours)} slot="hours" />
      <Digit value={pad2(minutes)} slot="minutes" />
      <Digit value={pad2(seconds)} slot="seconds" tick />
    </div>
  );
}
