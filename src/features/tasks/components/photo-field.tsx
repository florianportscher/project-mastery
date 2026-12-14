"use client";

import {
  ImagePlusIcon,
  Loader2Icon,
  SmartphoneIcon,
  XIcon,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { QrCode } from "@/features/tasks/components/qr-code";
import type { usePhotos } from "@/features/tasks/hooks/use-photos";
import { useIsMobile } from "@/hooks/use-mobile";

/** How often the computer asks whether the phone has answered. */
const POLL_MS = 3000;

/**
 * Up to four photos with their previews. On a computer, "Use your phone"
 * shows a QR code of this page, and the page checks every few seconds
 * whether the phone has answered.
 */
export function PhotoField({
  photos,
  disabled,
  phone,
}: {
  photos: ReturnType<typeof usePhotos>;
  disabled: boolean;
  /** Offer the QR code (only while the task still awaits an answer). */
  phone: boolean;
}) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const isMobile = useIsMobile();
  const [qr, setQr] = useState(false);

  useEffect(() => {
    if (!qr) return;
    const timer = setInterval(() => router.refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [qr, router]);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        {photos.items.map((item) => (
          <div key={item.preview} className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element -- a local preview. */}
            <img
              src={item.preview}
              alt="Your photo"
              className="size-24 rounded-md border object-cover"
            />
            {item.path === null && !item.failed && (
              <Loader2Icon className="absolute top-1/2 left-1/2 size-5 -translate-x-1/2 -translate-y-1/2 animate-spin" />
            )}
            {item.failed && (
              <span className="absolute inset-x-0 bottom-0 bg-destructive/80 px-1 text-xs text-white">
                Failed
              </span>
            )}
            <button
              type="button"
              aria-label="Remove the photo"
              className="absolute -top-2 -right-2 rounded-full border bg-background p-0.5"
              onClick={() => photos.remove(item.preview)}
            >
              <XIcon className="size-3" />
            </button>
          </div>
        ))}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        hidden
        aria-label="Add a photo"
        onChange={(event) => {
          if (event.target.files) void photos.add(event.target.files);
          event.target.value = "";
        }}
      />
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled || photos.full}
          onClick={() => input.current?.click()}
        >
          <ImagePlusIcon />
          Add a photo
        </Button>
        {phone && !isMobile && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setQr((open) => !open)}
          >
            <SmartphoneIcon />
            {qr ? "Hide the QR code" : "Use your phone"}
          </Button>
        )}
      </div>
      {qr && phone && !isMobile && (
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <QrCode />
          <p>
            Scan it with your phone, sign in there, and send the photo. This
            page shows the feedback once it arrives.
          </p>
        </div>
      )}
    </div>
  );
}
