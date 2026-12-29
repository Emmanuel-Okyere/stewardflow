"use client";
import { useEffect, useRef, useState } from "react";
import SignaturePadLib from "signature_pad";
import { Eraser, Undo2, PenLine, Type, Upload, Check } from "lucide-react";
import { cleanSignature } from "@/lib/clean-signature";

type Mode = "draw" | "type" | "upload";

/**
 * Captures a signature three ways (draw with finger/mouse, type in a script font, or upload a photo)
 * and writes a trimmed transparent PNG data URL into a hidden input named `name`.
 */
export function SignaturePad({ name = "signature", defaultName = "", drawOnly = false, onSigned }: { onSigned?: (signed: boolean) => void; name?: string; defaultName?: string; drawOnly?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const padRef = useRef<SignaturePadLib | null>(null);
  const [mode, setMode] = useState<Mode>("draw");
  const [value, setValue] = useState("");
  const [typed, setTyped] = useState(defaultName);
  const [ink, setInk] = useState("#14213d");
  const [uploadError, setUploadError] = useState("");

  useEffect(() => onSigned?.(!!value), [value, onSigned]);

  // Drawing pad
  useEffect(() => {
    if (mode !== "draw") return;
    const canvas = canvasRef.current!;
    const pad = new SignaturePadLib(canvas, { penColor: ink, minWidth: 0.9, maxWidth: 2.8, velocityFilterWeight: 0.6 });
    padRef.current = pad;
    const resize = () => {
      const data = pad.toData();
      const ratio = Math.max(window.devicePixelRatio || 1, 1);
      canvas.width = canvas.offsetWidth * ratio;
      canvas.height = canvas.offsetHeight * ratio;
      canvas.getContext("2d")!.scale(ratio, ratio);
      pad.clear();
      pad.fromData(data);
    };
    resize();
    window.addEventListener("resize", resize);
    pad.addEventListener("endStroke", () => setValue(pad.isEmpty() ? "" : trim(canvas)));
    return () => {
      window.removeEventListener("resize", resize);
      pad.off();
    };
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (padRef.current) padRef.current.penColor = ink;
  }, [ink]);

  // Typed signature rendered to canvas
  useEffect(() => {
    if (mode !== "type") return;
    if (!typed.trim()) return setValue("");
    document.fonts.load('64px "Caveat"').then(() => {
      const c = document.createElement("canvas");
      c.width = 900;
      c.height = 240;
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = ink;
      ctx.font = '600 110px "Caveat", cursive';
      ctx.textBaseline = "middle";
      ctx.fillText(typed.trim(), 30, 125, 840);
      setValue(trim(c));
    });
  }, [typed, mode, ink]);

  const onUpload = (f: File | undefined) => {
    setUploadError("");
    if (!f) return;
    if (!f.type.startsWith("image/")) return setUploadError("Please choose a photo or image file.");
    if (f.size > 25 * 1024 * 1024) return setUploadError("That image is very large. Please choose one under 25 MB.");
    const url = URL.createObjectURL(f);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      const cleaned = cleanSignature(img, ink);
      const out = cleaned ? trim(cleaned) : "";
      if (!out) setUploadError("We couldn't find a signature in that image. Sign in dark ink on plain white paper and try again.");
      setValue(out);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setUploadError("That image couldn't be opened. Try a JPG or PNG photo.");
    };
    img.src = url;
  };

  const clear = () => {
    padRef.current?.clear();
    setValue("");
  };
  const undo = () => {
    const pad = padRef.current;
    if (!pad) return;
    const data = pad.toData();
    data.pop();
    pad.fromData(data);
    setValue(pad.isEmpty() ? "" : trim(canvasRef.current!));
  };

  const allTabs: { id: Mode; label: string; Icon: typeof PenLine }[] = [
    { id: "draw", label: "Draw", Icon: PenLine },
    { id: "type", label: "Type", Icon: Type },
    { id: "upload", label: "Upload", Icon: Upload },
  ];

  const tabs = drawOnly ? [] : allTabs;

  return (
    <div>
      <input type="hidden" name={name} value={value} />
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className={drawOnly ? "hidden" : "inline-flex rounded-xl bg-brand-50 p-1"}>
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setMode(t.id);
                setValue("");
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-semibold transition ${
                mode === t.id ? "bg-white text-brand-700 shadow-sm" : "text-muted hover:text-ink"
              }`}
            >
              <t.Icon size={15} /> {t.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5">
          {["#14213d", "#1d4ed8"].map((c) => (
            <button
              key={c}
              type="button"
              aria-label={c === "#14213d" ? "Black ink" : "Blue ink"}
              onClick={() => setInk(c)}
              className={`h-6 w-6 rounded-full ring-offset-2 ${ink === c ? "ring-2 ring-brand-500" : ""}`}
              style={{ background: c }}
            />
          ))}
        </div>
      </div>

      {mode === "draw" && (
        <div className="relative">
          <canvas
            ref={canvasRef}
            className="h-48 w-full touch-none rounded-2xl border-2 border-dashed border-brand-200 bg-[repeating-linear-gradient(0deg,transparent,transparent_31px,#eaf1f5_32px)] sm:h-56"
          />
          <div className="pointer-events-none absolute inset-x-8 bottom-10 border-b border-slate-300" />
          <span className="pointer-events-none absolute bottom-3 left-8 text-xs text-muted">Sign above the line</span>
          <div className="absolute right-3 top-3 flex gap-1">
            <button type="button" onClick={undo} className="btn-secondary !px-2.5 !py-1.5" title="Undo stroke">
              <Undo2 size={15} />
            </button>
            <button type="button" onClick={clear} className="btn-secondary !px-2.5 !py-1.5" title="Clear">
              <Eraser size={15} />
            </button>
          </div>
        </div>
      )}

      {mode === "type" && (
        <div className="space-y-3">
          <input className="input" value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Type your full name" />
          <div className="grid h-40 place-items-center rounded-2xl border-2 border-dashed border-brand-200 bg-white px-4">
            <span style={{ fontFamily: "Caveat, cursive", color: ink }} className="truncate text-6xl font-semibold">
              {typed || "Your signature"}
            </span>
          </div>
        </div>
      )}

      {mode === "upload" && (
        <label className="grid h-48 cursor-pointer place-items-center rounded-2xl border-2 border-dashed border-brand-200 bg-white p-4 text-center hover:bg-brand-50">
          {value ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value} alt="Uploaded signature" className="max-h-36" />
          ) : (
            <span className="text-sm text-muted">
              <Upload className="mx-auto mb-2 text-brand-500" />
              Take a photo of a signature on white paper, or upload an image
            </span>
          )}
          <input type="file" accept="image/*" className="hidden" onChange={(e) => { onUpload(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
      )}
      {mode === "upload" && uploadError && <p className="mt-2 text-xs font-medium text-rose-600">{uploadError}</p>}
      {mode === "upload" && value && (
        <p className="mt-2 flex items-center gap-1 text-xs font-medium text-emerald-600"><Check size={14} /> Signature captured</p>
      )}

      {value && mode !== "upload" && (
        <p className="mt-2 flex items-center gap-1 text-xs font-medium text-emerald-600"><Check size={14} /> Signature captured</p>
      )}
    </div>
  );
}

/** Crop transparent edges so signatures sit nicely on documents */
function trim(src: HTMLCanvasElement) {
  const ctx = src.getContext("2d")!;
  const { width, height } = src;
  const data = ctx.getImageData(0, 0, width, height).data;
  let top = height, left = width, right = 0, bottom = 0;
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (data[(y * width + x) * 4 + 3]! > 10) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
  if (right <= left || bottom <= top) return "";
  const pad = 12;
  const w = right - left + pad * 2;
  const h = bottom - top + pad * 2;
  const out = document.createElement("canvas");
  out.width = w;
  out.height = h;
  out.getContext("2d")!.drawImage(src, left - pad, top - pad, w, h, 0, 0, w, h);
  return out.toDataURL("image/png");
}
