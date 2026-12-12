"use client";

import { useRef, useState } from "react";
import {
  uploadWebMediaFileAction,
  type WebMediaUploadAssign,
} from "@/features/web-builder/actions/web-builder.actions";
import {
  WEB_MEDIA_UPLOAD_ACCEPT,
  WEB_MEDIA_UPLOAD_MAX_BYTES,
} from "@/lib/web-builder/web-media-upload-limits";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

type OriginalImageUploadProps = {
  label: string;
  assign: WebMediaUploadAssign;
  canManage: boolean;
  propertyLinkId?: string | null;
  propertyId?: string | null;
  previewUrl?: string | null;
  helpText?: string;
  multiple?: boolean;
  disabled?: boolean;
  onUploaded: (result: {
    url: string;
    logoUrl?: string;
    heroImageUrl?: string;
    propertyCoverUrl?: string | null;
    propertyId?: string | null;
  }) => Promise<void> | void;
  onError: (message: string) => void;
  className?: string;
};

export function OriginalImageUpload({
  label,
  assign,
  canManage,
  propertyLinkId,
  propertyId,
  previewUrl,
  helpText,
  multiple = false,
  disabled = false,
  onUploaded,
  onError,
  className,
}: OriginalImageUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  async function handleFiles(fileList: FileList | null) {
    const files = fileList ? Array.from(fileList) : [];
    if (!files.length || !canManage || disabled) return;

    setBusy(true);
    try {
      for (const file of files) {
        if (file.size > WEB_MEDIA_UPLOAD_MAX_BYTES) {
          onError(`${file.name}: supera 15 MB`);
          continue;
        }
        const formData = new FormData();
        formData.set("file", file);
        formData.set("assign", assign);
        if (propertyLinkId) formData.set("propertyLinkId", propertyLinkId);
        if (propertyId) formData.set("propertyId", propertyId);

        const result = await uploadWebMediaFileAction(formData);
        if (!result.ok) {
          onError(result.error);
          continue;
        }
        await onUploaded({
          url: result.data.url,
          logoUrl: result.data.logoUrl,
          heroImageUrl: result.data.heroImageUrl,
          propertyCoverUrl: result.data.propertyCoverUrl,
          propertyId: result.data.propertyId,
        });
      }
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  return (
    <div className={cn("space-y-2", className)}>
      <Label>{label}</Label>
      {previewUrl ? (
        // eslint-disable-next-line @next/next/no-img-element -- admin preview of external/S3 URLs
        <img
          src={previewUrl}
          alt={label}
          className="h-24 w-auto max-w-full rounded-md border border-border object-contain bg-muted/30"
        />
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="secondary"
          className="rounded-sm"
          disabled={!canManage || busy || disabled}
          onClick={() => inputRef.current?.click()}
        >
          {busy ? "Subiendo…" : multiple ? "Subir fotos originales" : "Subir archivo original"}
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept={WEB_MEDIA_UPLOAD_ACCEPT}
          multiple={multiple}
          className="sr-only"
          disabled={!canManage || busy || disabled}
          onChange={(e) => void handleFiles(e.target.files)}
        />
      </div>
      <p className="text-xs text-muted-foreground">
        {helpText ??
          "Se guarda el archivo tal cual (sin recomprimir). JPG, PNG, WebP, GIF, AVIF o SVG · máx. 15 MB."}
      </p>
    </div>
  );
}
