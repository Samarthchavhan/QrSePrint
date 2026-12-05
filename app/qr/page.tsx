"use client";

import { useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Crop, Hash, Printer, QrCode } from "lucide-react";

const steps = [
  {
    number: 1,
    title: "Scan QR",
    text: "Open your phone camera and point it at the code.",
    Icon: QrCode,
  },
  {
    number: 2,
    title: "Upload & Crop Files",
    text: "Pick your PDF, JPG or PNG files and choose copies, color and sides.",
    Icon: Crop,
  },
  {
    number: 3,
    title: "Tell 4-Digit Code at Counter",
    text: "Say the code shown on your phone and we print it right away.",
    Icon: Hash,
  },
];

export default function QrPosterPage() {
  const [origin, setOrigin] = useState<string>("");

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const uploadUrl = origin ? `${origin}/upload` : "";

  return (
    <main className="min-h-screen bg-slate-200 print:bg-white">
      <style>{`
        @page { size: A4 portrait; margin: 0; }
        .poster, .poster * {
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
      `}</style>

      <div className="print:hidden border-b border-slate-300 bg-white">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <p className="text-sm font-bold text-slate-900">
              Krishna Telecom — QRsePrint · Counter Poster (A4)
            </p>
            <p className="text-xs text-slate-500">
              In the print dialog choose A4 and turn off headers and footers.
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.print()}
            disabled={!uploadUrl}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            <Printer className="h-5 w-5" />
            Print Poster
          </button>
        </div>
      </div>

      <div className="overflow-x-auto p-4 print:overflow-visible print:p-0">
        <section className="poster mx-auto flex h-[297mm] w-[210mm] shrink-0 flex-col items-center bg-white px-[14mm] py-[12mm] shadow-xl print:h-[296mm] print:overflow-hidden print:shadow-none">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-600 text-white">
              <Printer className="h-7 w-7" />
            </div>
            <span className="text-3xl font-black tracking-tight text-slate-900">
              Krishna Telecom — QRsePrint
            </span>
          </div>

          <h1 className="mt-6 text-center text-5xl font-black leading-tight text-slate-900">
            Scan to Print
            <br />
            <span className="text-emerald-600">— No WhatsApp Needed</span>
          </h1>

          <div className="mt-8 rounded-[2rem] border-8 border-slate-900 bg-white p-5">
            {uploadUrl ? (
              <QRCodeSVG
                value={uploadUrl}
                size={340}
                level="H"
                marginSize={1}
                bgColor="#ffffff"
                fgColor="#000000"
              />
            ) : (
              <div className="flex h-[340px] w-[340px] items-center justify-center text-sm text-slate-400">
                Generating QR…
              </div>
            )}
          </div>

          <p className="mt-3 text-base font-semibold text-slate-500">
            {uploadUrl || " "}
          </p>

          <div className="mt-8 grid w-full grid-cols-3 gap-4">
            {steps.map(({ number, title, text, Icon }) => (
              <div
                key={number}
                className="flex flex-col items-center rounded-3xl bg-slate-100 px-4 py-5 text-center"
              >
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-600 text-2xl font-black text-white">
                  {number}
                </div>
                <Icon className="mt-3 h-8 w-8 text-slate-700" />
                <p className="mt-2 text-lg font-extrabold leading-snug text-slate-900">
                  {title}
                </p>
                <p className="mt-1 text-sm leading-snug text-slate-600">
                  {text}
                </p>
              </div>
            ))}
          </div>

          <p className="mt-auto pt-6 text-center text-sm font-medium text-slate-500">
            Krishna Telecom · Supports PDF, JPG and PNG · Your files are deleted
            after printing
          </p>
        </section>
      </div>
    </main>
  );
}