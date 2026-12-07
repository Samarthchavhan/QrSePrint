"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { BookOpen, Crop, Hash, Printer, Upload } from "lucide-react";

const steps = [
  {
    key: "upload",
    Icon: Upload,
    titleEn: "1. Upload Files",
    titleMr: "१. फाईल निवडा",
    textEn: "Select PDF, JPG, or PNG from your phone.",
    textMr: "तुमच्या फोनवरून PDF किंवा फोटो अपलोड करा.",
  },
  {
    key: "crop",
    Icon: Crop,
    titleEn: "2. Crop & Set",
    titleMr: "२. क्रॉप आणि सेट करा",
    textEn: "Adjust corners or rotate before sending.",
    textMr: "पाठवण्यापूर्वी कोपरे आणि रोटेशन नीट सेट करा.",
  },
  {
    key: "code",
    Icon: Hash,
    titleEn: "3. Tell 4-Digit Code",
    titleMr: "३. ४-अंकी कोड सांगा",
    textEn: "Say the code shown on your phone at the counter.",
    textMr: "स्क्रीनवर दिसणारा कोड काउंटरवर सांगा.",
  },
];

export default function QrPosterPage() {
  const [origin, setOrigin] = useState<string>("");

  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);

  const uploadUrl = origin ? `${origin}/upload` : "";
  const qrSrc = uploadUrl
    ? `https://api.qrserver.com/v1/create-qr-code/?size=320x320&data=${encodeURIComponent(
        uploadUrl
      )}`
    : "";

  return (
    <main className="min-h-screen bg-slate-200 print:bg-white">
      <style>{`
        @page { size: A4 portrait; margin: 0; }
        .poster {
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
        .poster * {
          -webkit-print-color-adjust: exact;
          print-color-adjust: exact;
        }
      `}</style>

      <div className="print:hidden border-b border-slate-300 bg-white">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div>
            <p className="text-sm font-bold text-slate-900">
              Krishna Telecom — QRsePrint
            </p>
            <p className="text-xs text-slate-500">
              In the print dialog choose A4 and turn off headers and footers.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/guide"
              className="inline-flex h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-sm font-bold text-slate-800 hover:bg-slate-100"
            >
              <BookOpen className="h-5 w-5" />
              Shopkeeper Manual &amp; Demo
            </Link>
            <button
              type="button"
              onClick={() => window.print()}
              disabled={!uploadUrl}
              className="inline-flex h-11 items-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-bold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              <Printer className="h-5 w-5" />
              Print A4 Standee
            </button>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto p-4 print:overflow-visible print:p-0">
        <section className="poster mx-auto flex h-[297mm] w-[210mm] shrink-0 flex-col items-center bg-white px-[12mm] py-[10mm] shadow-xl print:h-[296mm] print:overflow-hidden print:shadow-none">
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-600 text-white">
              <Printer className="h-7 w-7" />
            </div>
            <span className="text-4xl font-black tracking-tight text-slate-900">
              QRsePrint
            </span>
          </div>

          <h1 className="mt-5 text-center">
            <span className="block text-4xl font-black leading-tight text-slate-900">
              Scan &amp; Print Instantly
            </span>
            <span className="mt-1 block text-3xl font-black leading-tight text-emerald-600">
              स्कॅन करा आणि लगेच प्रिंट घ्या
            </span>
          </h1>

          <div className="mt-6 rounded-[2rem] border-8 border-slate-900 bg-white p-4">
            {qrSrc ? (
              <img
                src={qrSrc}
                alt="QR code to open the upload page"
                width={320}
                height={320}
                className="block h-[320px] w-[320px]"
              />
            ) : (
              <div className="flex h-[320px] w-[320px] items-center justify-center text-sm text-slate-400">
                Generating QR…
              </div>
            )}
          </div>

          <p className="mt-3 text-center text-lg font-bold leading-snug text-slate-800">
            Scan with Phone Camera
            <span className="mx-2 text-slate-400">/</span>
            फोन कॅमेऱ्याने स्कॅन करा
          </p>

          <div className="mt-6 grid w-full grid-cols-3 gap-3">
            {steps.map(({ key, Icon, titleEn, titleMr, textEn, textMr }) => (
              <div
                key={key}
                className="flex flex-col items-center rounded-3xl bg-slate-100 px-3 py-5 text-center"
              >
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-600 text-white">
                  <Icon className="h-7 w-7" />
                </div>
                <p className="mt-3 text-base font-extrabold leading-snug text-slate-900">
                  {titleEn}
                </p>
                <p className="text-base font-extrabold leading-snug text-emerald-700">
                  {titleMr}
                </p>
                <p className="mt-2 text-xs leading-snug text-slate-600">
                  {textEn}
                </p>
                <p className="mt-1 text-xs leading-snug text-slate-600">
                  {textMr}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-auto pt-4 text-center text-xs font-medium leading-snug text-slate-500">
            <p>
              Krishna Telecom · Supports PDF, JPG &amp; PNG · Files are deleted
              after printing
            </p>
            <p className="mt-0.5">प्रिंट झाल्यानंतर फाईल्स आपोआप डिलीट होतात.</p>
          </div>
        </section>
      </div>
    </main>
  );
}