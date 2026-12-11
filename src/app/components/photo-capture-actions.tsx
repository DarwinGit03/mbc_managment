"use client";

import { useEffect, useRef, useState } from "react";

export function PhotoCaptureActions({
  uploading,
  onUpload,
}: {
  uploading: boolean;
  onUpload: (file: File) => void | Promise<void>;
}) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cameraError, setCameraError] = useState("");
  const videoRef = useRef<HTMLVideoElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const cameraFallbackRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (videoRef.current && stream) videoRef.current.srcObject = stream;
    return () => stream?.getTracks().forEach((track) => track.stop());
  }, [stream]);

  async function openCamera() {
    setCameraError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      cameraFallbackRef.current?.click();
      return;
    }
    try {
      const cameraStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: "environment" },
          width: { ideal: 1280 },
          height: { ideal: 1280 },
        },
      });
      setStream(cameraStream);
    } catch {
      setCameraError(
        "Camera access was blocked. Allow camera access in your browser, or use Upload a photo instead.",
      );
    }
  }

  function closeCamera() {
    setStream(null);
    setCameraError("");
  }

  async function capturePhoto() {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) return;

    const side = Math.min(video.videoWidth, video.videoHeight);
    const sourceX = (video.videoWidth - side) / 2;
    const sourceY = (video.videoHeight - side) / 2;
    const canvas = document.createElement("canvas");
    canvas.width = 720;
    canvas.height = 720;
    const context = canvas.getContext("2d");
    if (!context) {
      setCameraError("The camera image could not be prepared. Please try again.");
      return;
    }
    context.drawImage(video, sourceX, sourceY, side, side, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.88),
    );
    if (!blob) {
      setCameraError("The camera image could not be saved. Please try again.");
      return;
    }

    const photo = new File([blob], `profile-${Date.now()}.jpg`, { type: "image/jpeg" });
    closeCamera();
    await onUpload(photo);
  }

  function handleSelectedFile(file: File | undefined) {
    if (file) void onUpload(file);
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <input
        ref={uploadInputRef}
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        disabled={uploading}
        onChange={(event) => {
          handleSelectedFile(event.target.files?.[0]);
          event.currentTarget.value = "";
        }}
        type="file"
      />
      <input
        ref={cameraFallbackRef}
        accept="image/*"
        capture="environment"
        className="sr-only"
        disabled={uploading}
        onChange={(event) => {
          handleSelectedFile(event.target.files?.[0]);
          event.currentTarget.value = "";
        }}
        type="file"
      />
      <button
        className="rounded-xl border border-stone-200 px-4 py-2.5 text-sm font-semibold text-emerald-900 hover:bg-emerald-50 disabled:opacity-50"
        disabled={uploading}
        onClick={() => uploadInputRef.current?.click()}
        type="button"
      >
        Upload a photo
      </button>
      <button
        className="rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
        disabled={uploading}
        onClick={() => void openCamera()}
        type="button"
      >
        Take a photo
      </button>
      {cameraError && (
        <p className="basis-full text-sm text-red-700" role="alert">
          {cameraError}
        </p>
      )}
      {stream && (
        <div
          className="fixed inset-0 z-[120] grid place-items-center bg-stone-950/75 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeCamera();
          }}
          role="presentation"
        >
          <section
            aria-labelledby="profile-camera-title"
            aria-modal="true"
            className="w-full max-w-lg rounded-2xl bg-white p-4 shadow-2xl sm:p-6"
            role="dialog"
          >
            <div className="flex items-center justify-between gap-4">
              <h2 className="text-lg font-semibold" id="profile-camera-title">
                Take a profile photo
              </h2>
              <button
                aria-label="Close camera"
                className="rounded-lg px-3 py-2 text-sm font-medium text-stone-600 hover:bg-stone-100"
                onClick={closeCamera}
                type="button"
              >
                Close
              </button>
            </div>
            <video
              autoPlay
              className="mt-4 aspect-square w-full rounded-xl bg-black object-cover"
              muted
              playsInline
              ref={videoRef}
            />
            <p className="mt-2 text-xs text-stone-500">
              Keep the face centered. The saved photo is cropped square.
            </p>
            <div className="mt-4 flex justify-end">
              <button
                className="rounded-xl bg-emerald-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-800"
                onClick={() => void capturePhoto()}
                type="button"
              >
                Capture photo
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
