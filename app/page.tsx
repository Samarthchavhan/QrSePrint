import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  PhoneCall,
  Printer,
  QrCode,
  ShieldCheck,
  Store,
} from "lucide-react";

const cards = [
  {
    href: "/s/krishna-telecom/shop",
    Icon: Store,
    titleEn: "Open Shop Queue",
    titleMr: "दुकान स्क्रीन उघडा",
    subtitle: "View customer prints & 1-click Print Now (Passcode: Sai@1234)",
    primary: true,
  },
  {
    href: "/s/krishna-telecom/qr",
    Icon: QrCode,
    titleEn: "Print Counter QR",
    titleMr: "काउंटर QR प्रिंट करा",
    subtitle: "A4 Marathi + English poster to stick on counter",
    primary: false,
  },
  {
    href: "/guide",
    Icon: BookOpen,
    titleEn: "Shopkeeper Manual & Demo",
    titleMr: "वापरण्याची पद्धत",
    subtitle: "Step-by-step Marathi & English visual guide",
    primary: false,
  },
];

const walkthrough = [
  {
    number: 1,
    text: "Counter par QR poster chipkao (/qr).",
  },
  {
    number: 2,
    text: "Customer phone se scan karke photo/PDF crop karke bhejega aur 4-digit code batayega.",
  },
  {
    number: 3,
    text: 'Shop screen (/shop) par code dekh kar "Print Now" dabao — print hote hi file auto-delete!',
  },
];

export default function HomePage() {
  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <div className="mx-auto w-full max-w-md px-4 pb-12 pt-10 sm:max-w-xl">
        <section className="text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200">
            <ShieldCheck className="h-3.5 w-3.5" />
            Zero WhatsApp Clutter · Auto-Delete Privacy
          </span>

          <div className="mt-5 flex items-center justify-center gap-3">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-600 text-white shadow-lg shadow-emerald-600/20">
              <Printer className="h-7 w-7" />
            </div>
            <h1 className="text-5xl font-black tracking-tight">QRsePrint</h1>
          </div>

          <p className="mt-4 text-lg font-bold leading-snug text-slate-800">
            Scan, Crop &amp; Print in 30 Seconds
          </p>
          <p className="mt-0.5 text-lg font-bold leading-snug text-emerald-700">
            स्कॅन करा, क्रॉप करा आणि ३० सेकंदात प्रिंट घ्या
          </p>
        </section>

        <section className="mt-8 space-y-3">
          {cards.map(({ href, Icon, titleEn, titleMr, subtitle, primary }) => (
            <Link
              key={href}
              href={href}
              className={`group flex items-center gap-4 rounded-2xl border p-4 transition ${
                primary
                  ? "border-emerald-600 bg-emerald-600 text-white shadow-lg shadow-emerald-600/20 hover:bg-emerald-700"
                  : "border-slate-200 bg-white text-slate-900 hover:border-emerald-300"
              }`}
            >
              <span
                className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl ${
                  primary
                    ? "bg-white/20 text-white"
                    : "bg-emerald-50 text-emerald-600"
                }`}
              >
                <Icon className="h-6 w-6" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-base font-extrabold leading-snug">
                  {titleEn} / {titleMr}
                </span>
                <span
                  className={`mt-0.5 block text-sm leading-snug ${
                    primary ? "text-emerald-50" : "text-slate-500"
                  }`}
                >
                  {subtitle}
                </span>
              </span>
              <ArrowRight
                className={`h-5 w-5 shrink-0 transition group-hover:translate-x-0.5 ${
                  primary ? "text-white" : "text-slate-400"
                }`}
              />
            </Link>
          ))}
        </section>

        <section className="mt-8 rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <PhoneCall className="h-5 w-5" />
            </span>
            <h2 className="text-base font-extrabold">
              30-Second Phone Call Walkthrough
            </h2>
          </div>

          <ol className="mt-4 space-y-3">
            {walkthrough.map(({ number, text }) => (
              <li key={number} className="flex items-start gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-emerald-600 text-sm font-black text-white">
                  {number}
                </span>
                <p className="text-sm font-medium leading-relaxed text-slate-700">
                  {text}
                </p>
              </li>
            ))}
          </ol>
        </section>

        <p className="mt-8 text-center text-xs text-slate-500">
          QRsePrint · Scan, upload and print instantly
        </p>
      </div>
    </main>
  );
}