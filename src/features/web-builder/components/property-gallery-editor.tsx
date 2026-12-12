"use client";

import { useMemo, useRef, useState } from "react";
import {
  deleteWebMediaAction,
  reorderWebMediaAction,
  setWebMediaPropertyCoverAction,
  uploadWebMediaFileAction,
} from "@/features/web-builder/actions/web-builder.actions";
import {
  PROPERTY_GALLERY_MAX_PHOTOS,
  WEB_MEDIA_UPLOAD_ACCEPT,
  WEB_MEDIA_UPLOAD_MAX_BYTES,
} from "@/lib/web-builder/web-media-upload-limits";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type GalleryPhoto = {
  id: string;
  url: string;
  alt: string | null;
  sortOrder: number;
};

type PendingPreview = {
  key: string;
  name: string;
  previewUrl: string;
};

type PropertyGalleryEditorProps = {
  propertyName: string;
  propertyId: string;
  propertyLinkId: string;
  coverUrl: string | null;
  photos: GalleryPhoto[];
  canManage: boolean;
  onChanged: (message: string) => Promise<void> | void;
  onError: (message: string) => void;
};

export function PropertyGalleryEditor({
  propertyName,
  propertyId,
  propertyLinkId,
  coverUrl,
  photos,
  canManage,
  onChanged,
  onError,
}: PropertyGalleryEditorProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [activeIndex, setActiveIndex] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<PendingPreview[]>([]);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const ordered = useMemo(
    () => [...photos].sort((a, b) => a.sortOrder - b.sortOrder),
    [photos],
  );
  const count = ordered.length;
  const atLimit = count >= PROPERTY_GALLERY_MAX_PHOTOS;
  const safeIndex = count === 0 ? 0 : Math.min(activeIndex, count - 1);
  const active = ordered[safeIndex] ?? null;
  // Prefer gallery order: #1 is the public cover. Fall back to legacy cover only
  // when the lodging still has no TenantWebMedia photos.
  const heroPreview = ordered[0]?.url ?? active?.url ?? coverUrl;

  async function uploadFiles(files: File[]) {
    if (!canManage || files.length === 0) return;
    const remaining = PROPERTY_GALLERY_MAX_PHOTOS - count;
    if (remaining <= 0) {
      onError(`Máximo ${PROPERTY_GALLERY_MAX_PHOTOS} fotos por alojamiento`);
      return;
    }

    const batch = files.slice(0, remaining);
    const localPreviews: PendingPreview[] = batch.map((file, index) => ({
      key: `${file.name}-${file.size}-${index}-${Date.now()}`,
      name: file.name,
      previewUrl: URL.createObjectURL(file),
    }));
    setPending((prev) => [...prev, ...localPreviews]);
    setBusy(true);

    try {
      for (let i = 0; i < batch.length; i += 1) {
        const file = batch[i]!;
        const local = localPreviews[i]!;
        if (file.size > WEB_MEDIA_UPLOAD_MAX_BYTES) {
          onError(`${file.name}: supera 15 MB`);
          setPending((prev) => prev.filter((row) => row.key !== local.key));
          URL.revokeObjectURL(local.previewUrl);
          continue;
        }

        const formData = new FormData();
        formData.set("file", file);
        formData.set("assign", "property_gallery");
        formData.set("propertyLinkId", propertyLinkId);
        formData.set("propertyId", propertyId);

        const result = await uploadWebMediaFileAction(formData);
        setPending((prev) => prev.filter((row) => row.key !== local.key));
        URL.revokeObjectURL(local.previewUrl);

        if (!result.ok) {
          onError(`${file.name}: ${result.error}`);
          continue;
        }
      }
      await onChanged(`Fotos actualizadas: ${propertyName}`);
      setActiveIndex(0);
    } catch (error) {
      onError(
        error instanceof Error
          ? error.message
          : "No se pudieron subir las fotos",
      );
    } finally {
      setBusy(false);
      setPending((prev) => {
        for (const row of prev) URL.revokeObjectURL(row.previewUrl);
        return [];
      });
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function removePhoto(mediaId: string) {
    if (!canManage) return;
    setBusy(true);
    try {
      const result = await deleteWebMediaAction({ mediaId });
      if (!result.ok) {
        onError(result.error);
        return;
      }
      await onChanged("Foto eliminada · portada sincronizada");
      setActiveIndex(0);
    } finally {
      setBusy(false);
    }
  }

  async function makeCover(mediaId: string) {
    if (!canManage) return;
    setBusy(true);
    try {
      const result = await setWebMediaPropertyCoverAction({
        mediaId,
        propertyLinkId,
      });
      if (!result.ok) {
        onError(result.error);
        return;
      }
      setActiveIndex(0);
      await onChanged("Portada actualizada (foto #1)");
    } finally {
      setBusy(false);
    }
  }

  async function reorderByDrag(fromId: string, toId: string) {
    if (!canManage || fromId === toId) return;
    const ids = ordered.map((row) => row.id);
    const from = ids.indexOf(fromId);
    const to = ids.indexOf(toId);
    if (from < 0 || to < 0) return;

    const next = [...ids];
    const [moved] = next.splice(from, 1);
    if (!moved) return;
    next.splice(to, 0, moved);

    setBusy(true);
    try {
      const updates = next.map((id, index) => ({ id, sortOrder: index }));
      const result = await reorderWebMediaAction({ updates });
      if (!result.ok) {
        onError(result.error);
        return;
      }
      setActiveIndex(to);
      await onChanged("Orden actualizado · #1 = portada en la web");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-md border border-border/80 bg-muted/10 p-2.5">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-foreground">
          Fotos · {count}/{PROPERTY_GALLERY_MAX_PHOTOS}
        </p>
        {count > 0 ? (
          <p className="text-[11px] tabular-nums text-muted-foreground">
            {safeIndex + 1}/{count}
          </p>
        ) : (
          <p className="text-[11px] text-muted-foreground">Sin fotos aún</p>
        )}
      </div>

      <div className="flex gap-2">
        <div className="relative h-24 w-28 shrink-0 overflow-hidden rounded-md border border-border bg-muted/40">
          {heroPreview ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={heroPreview}
              alt={propertyName}
              className="h-full w-full object-cover"
            />
          ) : (
            <div className="flex h-full items-center justify-center px-2 text-center text-[10px] text-muted-foreground">
              Vista previa
            </div>
          )}
          {busy ? (
            <div className="absolute inset-0 flex items-center justify-center bg-black/45 text-[10px] font-medium text-white">
              Subiendo…
            </div>
          ) : null}
        </div>

        <div className="min-w-0 flex-1 space-y-1.5">
          <div
            className={cn(
              "flex h-12 items-center justify-center rounded-md border border-dashed px-2 text-center text-[11px] transition",
              dragOver
                ? "border-foreground bg-muted/40 text-foreground"
                : "border-border text-muted-foreground",
              (!canManage || atLimit || busy) && "opacity-60",
            )}
            onDragEnter={(e) => {
              e.preventDefault();
              if (canManage && !atLimit) setDragOver(true);
            }}
            onDragOver={(e) => {
              e.preventDefault();
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              if (!canManage || atLimit) return;
              void uploadFiles(Array.from(e.dataTransfer.files ?? []));
            }}
          >
            {atLimit
              ? `Límite ${PROPERTY_GALLERY_MAX_PHOTOS} alcanzado`
              : "Arrastra fotos aquí o"}
            {!atLimit ? (
              <button
                type="button"
                className="ml-1 underline underline-offset-2 disabled:no-underline"
                disabled={!canManage || busy}
                onClick={() => inputRef.current?.click()}
              >
                elige archivos
              </button>
            ) : null}
            <input
              ref={inputRef}
              type="file"
              accept={WEB_MEDIA_UPLOAD_ACCEPT}
              multiple
              className="sr-only"
              disabled={!canManage || busy || atLimit}
              onChange={(e) => {
                void uploadFiles(Array.from(e.target.files ?? []));
              }}
            />
          </div>

          <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
            {ordered.map((photo, index) => (
              <div
                key={photo.id}
                draggable={canManage}
                onDragStart={() => setDraggingId(photo.id)}
                onDragEnd={() => setDraggingId(null)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  if (draggingId) void reorderByDrag(draggingId, photo.id);
                  setDraggingId(null);
                }}
                className={cn(
                  "group relative h-12 w-12 shrink-0 overflow-hidden rounded border bg-muted/30",
                  index === safeIndex
                    ? "border-foreground ring-1 ring-foreground/30"
                    : "border-border",
                  draggingId === photo.id && "opacity-50",
                )}
              >
                <button
                  type="button"
                  className="h-full w-full"
                  onClick={() => setActiveIndex(index)}
                  title={`Foto ${index + 1}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={photo.url}
                    alt={photo.alt ?? `${propertyName} ${index + 1}`}
                    className="h-full w-full object-cover"
                  />
                </button>
                <span className="pointer-events-none absolute left-0.5 top-0.5 rounded bg-black/55 px-1 text-[9px] font-medium text-white">
                  {index + 1}
                </span>
                {canManage ? (
                  <>
                    {index !== 0 ? (
                      <button
                        type="button"
                        className="absolute bottom-0.5 left-0.5 hidden rounded bg-black/70 px-1 text-[8px] font-medium text-white group-hover:block"
                        onClick={() => void makeCover(photo.id)}
                        aria-label={`Usar como portada foto ${index + 1}`}
                        title="Usar como portada"
                      >
                        Portada
                      </button>
                    ) : (
                      <span className="pointer-events-none absolute bottom-0.5 left-0.5 rounded bg-emerald-700/90 px-1 text-[8px] font-medium text-white">
                        Portada
                      </span>
                    )}
                    <button
                      type="button"
                      className="absolute right-0.5 top-0.5 hidden h-4 w-4 items-center justify-center rounded bg-black/70 text-[9px] text-white group-hover:flex"
                      onClick={() => void removePhoto(photo.id)}
                      aria-label={`Quitar foto ${index + 1}`}
                    >
                      ×
                    </button>
                  </>
                ) : null}
              </div>
            ))}

            {pending.map((row) => (
              <div
                key={row.key}
                className="relative h-12 w-12 shrink-0 overflow-hidden rounded border border-dashed border-border bg-muted/40"
                title={`Subiendo ${row.name}`}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={row.previewUrl}
                  alt={row.name}
                  className="h-full w-full object-cover opacity-70"
                />
                <div className="absolute inset-0 flex items-center justify-center bg-black/35 text-[9px] font-medium text-white">
                  …
                </div>
              </div>
            ))}
          </div>

          {count > 1 ? (
            <div className="flex items-center gap-1">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 rounded-sm px-2 text-[11px]"
                disabled={safeIndex <= 0}
                onClick={() => setActiveIndex((value) => Math.max(0, value - 1))}
              >
                ←
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 rounded-sm px-2 text-[11px]"
                disabled={safeIndex >= count - 1}
                onClick={() =>
                  setActiveIndex((value) => Math.min(count - 1, value + 1))
                }
              >
                →
              </Button>
              <p className="ml-1 text-[10px] text-muted-foreground">
                Arrastra para reordenar · #1 = portada web (no la de Airbnb)
              </p>
            </div>
          ) : (
            <p className="text-[10px] text-muted-foreground">
              Sube fotos aquí · la #1 será la portada pública · máx. 15 MB
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
