"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Crop,
  Globe,
  Lock,
  Printer,
  QrCode,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Store,
  Trash2,
} from "lucide-react";

type Lang = "en" | "mr";

type SimStep = {
  tab: string;
  title: string;
  desc: string;
};

type ManualStep = {
  title: string;
  body: string;
  points: string[];
};

type Copy = {
  badge: string;
  navQr: string;
  navShop: string;
  heroTitle: string;
  heroSub: string;
  simTitle: string;
  simSub: string;
  customerSees: string;
  shopkeeperSees: string;
  next: string;
  restart: string;
  steps: SimStep[];
  pills: string[];
  manualTitle: string;
  manualSub: string;
  stepWord: string;
  manual: ManualStep[];
  passcodeLabel: string;
  tipTitle: string;
  tipBody: string;
  ctaShop: string;
  ctaQr: string;
  footer: string;
  m: {
    scanToPrint: string;
    pointCamera: string;
    standee: string;
    standeeSub: string;
    fileName: string;
    copies: string;
    bw: string;
    single: string;
    crop: string;
    send: string;
    waiting: string;
    waitingSub: string;
    yourCode: string;
    tellCode: string;
    newOrder: string;
    customer: string;
    printNow: string;
    download: string;
    done: string;
    deleted: string;
    deletedSub: string;
    wiped: string;
    wipedSub: string;
  };
};

const COPY: Record<Lang, Copy> = {
  en: {
    badge: "Shopkeeper Manual & Live Demo",
    navQr: "Counter QR Stand",
    navShop: "Shop Dashboard",
    heroTitle: "Print orders without the WhatsApp mess",
    heroSub:
      "Customers scan a QR, upload and crop on their phone, and tell you a 4-digit code. You print in one click.",
    simTitle: "How It Works",
    simSub: "Tap each step to see what the customer sees and what you see.",
    customerSees: "Customer sees",
    shopkeeperSees: "Shopkeeper sees",
    next: "Next step",
    restart: "Start again",
    steps: [
      {
        tab: "Scan Counter QR",
        title: "1. Scan Counter QR",
        desc: "The customer points the phone camera at the QR standee on your counter. The upload page opens instantly. No app and no login.",
      },
      {
        tab: "Crop & Set on Phone",
        title: "2. Crop & Set on Phone",
        desc: "They pick PDF, JPG or PNG files, crop and rotate photos, and choose copies, color and sides, all on their own phone.",
      },
      {
        tab: "1-Click Shop Print",
        title: "3. 1-Click Shop Print",
        desc: "A beep sounds and the order appears live with its 4-digit code. You press Print Now or Download and the file is ready to print.",
      },
      {
        tab: "Auto-Delete Privacy",
        title: "4. Auto-Delete Privacy",
        desc: "After printing, one tap on Done & Delete Files wipes every file of that order from storage, so no Aadhaar or PAN copy is left behind.",
      },
    ],
    pills: [
      "Zero WhatsApp Clutter & Phone Storage Bloat",
      "100% Over-the-Counter Cash/UPI (Zero Commission)",
      "Auto-Delete Privacy for Aadhaar/PAN Prints",
    ],
    manualTitle: "Shopkeeper Operations Manual",
    manualSub: "Four simple steps for you and your shop staff.",
    stepWord: "Step",
    manual: [
      {
        title: "Print and place the /qr standee",
        body: "Open the Counter QR page, print the A4 poster and keep it where customers can see it.",
        points: [
          "Open /qr and press Print Poster.",
          "In the print dialog choose A4 and turn off Headers and footers.",
          "Stick it on the counter, wall or a stand at eye level.",
          "Test it once by scanning with your own phone.",
        ],
      },
      {
        title: "Open /shop and unlock it",
        body: "Keep the Shop Dashboard open on the shop PC or your mobile all day.",
        points: [
          "Open the /shop page in Chrome or Edge.",
          "Enter the Shop Passcode and press Unlock Dashboard.",
          "It stays unlocked after refresh until you press Lock.",
          "Allow pop-ups for the site so Print Now can open its window.",
        ],
      },
      {
        title: "Review the queue, fix photos, print",
        body: "New orders appear instantly with a beep. Each file shows copies, B&W or Color, and Single or Double side.",
        points: [
          "Match the 4-digit code the customer tells you.",
          "Tilted photo? Press Adjust / Rotate to rotate it, then Download it.",
          "Press Print Now to open the print dialog in one click.",
          "Press Download if you prefer to print from Windows Photos or a PDF viewer.",
        ],
      },
      {
        title: "Privacy delete after printing",
        body: "When the customer has their prints, press Done & Delete Files on that order.",
        points: [
          "All files of the order are removed from storage at once.",
          "The order is marked completed and leaves the queue.",
          "Your PC and phone never fill up with customer files.",
          "Never skip this step for Aadhaar, PAN or bank documents.",
        ],
      },
    ],
    passcodeLabel: "Shop Passcode",
    tipTitle: "Pro tip",
    tipBody:
      "Click anywhere on the dashboard once after opening it so the new-order beep is allowed by the browser.",
    ctaShop: "Open Shop Dashboard",
    ctaQr: "Open Counter QR Stand",
    footer: "QRsePrint · Scan, upload and print instantly",
    m: {
      scanToPrint: "Scan to Print",
      pointCamera: "Point your camera at the code",
      standee: "Counter Standee",
      standeeSub: "Scan to Print — No WhatsApp Needed",
      fileName: "aadhaar-card.jpg",
      copies: "2 copies",
      bw: "B&W",
      single: "Single side",
      crop: "Adjust / Crop",
      send: "Send to Print Queue",
      waiting: "Waiting for new orders",
      waitingSub: "New orders appear here instantly",
      yourCode: "Your Order Code",
      tellCode: "Tell this code at the counter",
      newOrder: "NEW",
      customer: "Rahul",
      printNow: "Print Now",
      download: "Download",
      done: "Done & Delete Files",
      deleted: "Files deleted",
      deletedSub: "Your files were removed after printing",
      wiped: "Order completed",
      wipedSub: "All files wiped from storage",
    },
  },
  mr: {
    badge: "दुकानदार मार्गदर्शक व लाईव्ह डेमो",
    navQr: "काउंटर QR स्टँड",
    navShop: "शॉप डॅशबोर्ड",
    heroTitle: "WhatsApp च्या गोंधळाशिवाय प्रिंट ऑर्डर घ्या",
    heroSub:
      "ग्राहक QR स्कॅन करतो, फोनवरच फाईल अपलोड व क्रॉप करतो आणि तुम्हाला ४ अंकी कोड सांगतो. तुम्ही एका क्लिकमध्ये प्रिंट करता.",
    simTitle: "हे कसे काम करते",
    simSub: "प्रत्येक स्टेपवर टॅप करा आणि ग्राहकाला व तुम्हाला काय दिसते ते पाहा.",
    customerSees: "ग्राहकाला दिसते",
    shopkeeperSees: "दुकानदाराला दिसते",
    next: "पुढची स्टेप",
    restart: "पुन्हा सुरू करा",
    steps: [
      {
        tab: "काउंटर QR स्कॅन करा",
        title: "१. काउंटर QR स्कॅन करा",
        desc: "ग्राहक काउंटरवरील QR स्टँडवर फोनचा कॅमेरा धरतो. अपलोड पेज लगेच उघडते. ॲप नको, लॉगिन नको.",
      },
      {
        tab: "फोनवर क्रॉप व सेटिंग",
        title: "२. फोनवर क्रॉप व सेटिंग करा",
        desc: "PDF, JPG किंवा PNG फाईल निवडा, फोटो क्रॉप व रोटेट करा आणि कॉपीज, कलर व साईड्स फोनवरच ठरवा.",
      },
      {
        tab: "एका क्लिकमध्ये प्रिंट",
        title: "३. एका क्लिकमध्ये प्रिंट",
        desc: "बीप वाजतो आणि ४ अंकी कोडसह ऑर्डर लगेच दिसते. Print Now किंवा Download दाबा, फाईल प्रिंटसाठी तयार.",
      },
      {
        tab: "आपोआप डिलीट (प्रायव्हसी)",
        title: "४. आपोआप डिलीट (प्रायव्हसी)",
        desc: "प्रिंट झाल्यावर Done & Delete Files दाबताच त्या ऑर्डरच्या सर्व फाईल्स स्टोरेजमधून पुसल्या जातात. आधार किंवा पॅनची कॉपी मागे राहत नाही.",
      },
    ],
    pills: [
      "WhatsApp चा पसारा नाही, फोनची मेमरी भरत नाही",
      "१००% काउंटरवरच रोख/UPI (कमिशन शून्य)",
      "आधार/पॅन प्रिंटसाठी प्रायव्हसी, फाईल्स डिलीट",
    ],
    manualTitle: "दुकानदार ऑपरेशन्स मॅन्युअल",
    manualSub: "तुमच्यासाठी आणि तुमच्या स्टाफसाठी चार सोप्या स्टेप्स.",
    stepWord: "स्टेप",
    manual: [
      {
        title: "/qr स्टँडी प्रिंट करा आणि लावा",
        body: "काउंटर QR पेज उघडा, A4 पोस्टर प्रिंट करा आणि ग्राहकांना सहज दिसेल अशा जागी लावा.",
        points: [
          "/qr उघडा आणि Print Poster दाबा.",
          "प्रिंट डायलॉगमध्ये A4 निवडा आणि Headers and footers बंद करा.",
          "काउंटरवर, भिंतीवर किंवा स्टँडवर डोळ्यांच्या पातळीला लावा.",
          "स्वतःच्या फोनने स्कॅन करून एकदा तपासा.",
        ],
      },
      {
        title: "/shop उघडा आणि अनलॉक करा",
        body: "शॉप डॅशबोर्ड दिवसभर दुकानाच्या PC वर किंवा मोबाईलवर उघडा ठेवा.",
        points: [
          "Chrome किंवा Edge मध्ये /shop पेज उघडा.",
          "शॉप पासकोड टाका आणि Unlock Dashboard दाबा.",
          "रिफ्रेश केल्यावरही Lock दाबेपर्यंत अनलॉक राहते.",
          "Print Now चालण्यासाठी साईटला पॉप-अप्सची परवानगी द्या.",
        ],
      },
      {
        title: "क्यू तपासा, फोटो नीट करा, प्रिंट करा",
        body: "नवीन ऑर्डर बीपसह लगेच दिसते. प्रत्येक फाईलवर कॉपीज, B&W किंवा Color, आणि Single किंवा Double साईड दिसते.",
        points: [
          "ग्राहकाने सांगितलेला ४ अंकी कोड जुळवून पाहा.",
          "फोटो तिरका असेल तर Adjust / Rotate दाबून फिरवा आणि Download करा.",
          "एका क्लिकमध्ये प्रिंट डायलॉग उघडण्यासाठी Print Now दाबा.",
          "Windows Photos किंवा PDF व्ह्यूअरमधून प्रिंट करायचे असेल तर Download दाबा.",
        ],
      },
      {
        title: "प्रिंटनंतर प्रायव्हसी डिलीट",
        body: "ग्राहकाला प्रिंट्स मिळाल्यावर त्या ऑर्डरवर Done & Delete Files दाबा.",
        points: [
          "त्या ऑर्डरच्या सर्व फाईल्स एकाच वेळी स्टोरेजमधून काढल्या जातात.",
          "ऑर्डर पूर्ण म्हणून नोंदवली जाते आणि रांगेतून निघून जाते.",
          "तुमचा PC आणि फोन ग्राहकांच्या फाईल्सने कधीच भरत नाही.",
          "आधार, पॅन किंवा बँक कागदपत्रांसाठी ही स्टेप कधीही चुकवू नका.",
        ],
      },
    ],
    passcodeLabel: "शॉप पासकोड",
    tipTitle: "खास टीप",
    tipBody:
      "डॅशबोर्ड उघडल्यावर एकदा कुठेही क्लिक करा, म्हणजे नवीन ऑर्डरचा बीप ब्राउझर वाजवू देईल.",
    ctaShop: "शॉप डॅशबोर्ड उघडा",
    ctaQr: "काउंटर QR स्टँड उघडा",
    footer: "QRsePrint · स्कॅन करा, अपलोड करा, लगेच प्रिंट करा",
    m: {
      scanToPrint: "प्रिंटसाठी स्कॅन करा",
      pointCamera: "कोडवर कॅमेरा धरा",
      standee: "काउंटर स्टँडी",
      standeeSub: "प्रिंटसाठी स्कॅन करा, WhatsApp नको",
      fileName: "aadhaar-card.jpg",
      copies: "२ कॉपीज",
      bw: "B&W",
      single: "सिंगल साईड",
      crop: "Adjust / Crop",
      send: "प्रिंट क्यूमध्ये पाठवा",
      waiting: "नवीन ऑर्डरची वाट पाहत आहे",
      waitingSub: "नवीन ऑर्डर इथे लगेच दिसतील",
      yourCode: "तुमचा ऑर्डर कोड",
      tellCode: "हा कोड काउंटरवर सांगा",
      newOrder: "नवीन",
      customer: "राहुल",
      printNow: "Print Now",
      download: "Download",
      done: "Done & Delete Files",
      deleted: "फाईल्स डिलीट झाल्या",
      deletedSub: "प्रिंटनंतर तुमच्या फाईल्स काढून टाकल्या",
      wiped: "ऑर्डर पूर्ण",
      wipedSub: "सर्व फाईल्स स्टोरेजमधून पुसल्या",
    },
  },
};

const STEP_ICONS = [QrCode, Crop, Printer, ShieldCheck] as const;
const MANUAL_ICONS = [QrCode, Lock, Printer, Trash2] as const;
const PILL_ICONS = [Smartphone, Store, ShieldCheck] as const;
const SHOP_PASSCODE = "Sai@1234";

function PhoneFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-[16rem] rounded-[2rem] border-4 border-slate-800 bg-slate-50 p-3 shadow-lg">
      <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-slate-300" />
      <div className="min-h-[15rem]">{children}</div>
    </div>
  );
}

function ScreenFrame({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-sm rounded-2xl border border-slate-200 bg-slate-100 p-3 shadow-lg">
      <div className="mb-3 flex items-center gap-1.5">
        <span className="h-2.5 w-2.5 rounded-full bg-red-400" />
        <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
        <span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
        <span className="ml-2 h-4 flex-1 rounded-full bg-white" />
      </div>
      <div className="min-h-[15rem]">{children}</div>
    </div>
  );
}

function CustomerMock({ step, t }: { step: number; t: Copy }) {
  const m = t.m;

  if (step === 0) {
    return (
      <PhoneFrame>
        <div className="flex h-full flex-col items-center justify-center gap-3 pt-4 text-center">
          <div className="relative rounded-2xl bg-slate-900 p-5">
            <QrCode className="h-20 w-20 text-white" />
            <span className="absolute inset-2 rounded-xl border-2 border-emerald-400" />
          </div>
          <p className="text-sm font-bold text-slate-900">{m.scanToPrint}</p>
          <p className="text-xs text-slate-500">{m.pointCamera}</p>
        </div>
      </PhoneFrame>
    );
  }

  if (step === 1) {
    return (
      <PhoneFrame>
        <div className="space-y-2.5">
          <div className="flex items-center gap-2 rounded-xl bg-white p-2 ring-1 ring-slate-200">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100">
              <Smartphone className="h-5 w-5 text-sky-600" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-slate-900">
                {m.fileName}
              </p>
              <span className="mt-1 inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700">
                <Crop className="h-3 w-3" />
                {m.crop}
              </span>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <span className="rounded-full bg-slate-900 px-2 py-1 text-[10px] font-bold text-white">
              {m.copies}
            </span>
            <span className="rounded-full bg-slate-200 px-2 py-1 text-[10px] font-bold text-slate-700">
              {m.bw}
            </span>
            <span className="rounded-full bg-sky-100 px-2 py-1 text-[10px] font-bold text-sky-700">
              {m.single}
            </span>
          </div>
          <div className="flex h-9 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-xs font-bold text-white">
            <Printer className="h-3.5 w-3.5" />
            {m.send}
          </div>
        </div>
      </PhoneFrame>
    );
  }

  if (step === 2) {
    return (
      <PhoneFrame>
        <div className="flex flex-col items-center gap-2 pt-2 text-center">
          <CheckCircle2 className="h-8 w-8 text-emerald-600" />
          <div className="w-full rounded-2xl bg-emerald-600 px-3 py-4">
            <p className="text-[10px] font-semibold uppercase tracking-widest text-emerald-100">
              {m.yourCode}
            </p>
            <p className="mt-1 text-5xl font-black tracking-[0.15em] text-white">
              4821
            </p>
          </div>
          <p className="text-xs text-slate-500">{m.tellCode}</p>
        </div>
      </PhoneFrame>
    );
  }

  return (
    <PhoneFrame>
      <div className="flex flex-col items-center justify-center gap-3 pt-6 text-center">
        <div className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100">
          <ShieldCheck className="h-8 w-8 text-emerald-600" />
        </div>
        <p className="text-sm font-bold text-slate-900">{m.deleted}</p>
        <p className="px-2 text-xs text-slate-500">{m.deletedSub}</p>
      </div>
    </PhoneFrame>
  );
}

function ShopMock({ step, t }: { step: number; t: Copy }) {
  const m = t.m;

  if (step === 0) {
    return (
      <ScreenFrame>
        <div className="flex flex-col items-center gap-2 rounded-xl bg-white p-4 text-center ring-1 ring-slate-200">
          <div className="flex items-center gap-1.5 text-sm font-extrabold text-slate-900">
            <Store className="h-4 w-4 text-emerald-600" />
            QRsePrint
          </div>
          <p className="text-xs font-bold text-emerald-700">{m.standeeSub}</p>
          <div className="rounded-xl border-4 border-slate-900 p-2">
            <QrCode className="h-20 w-20 text-slate-900" />
          </div>
          <p className="text-[11px] font-semibold text-slate-500">
            {m.standee}
          </p>
        </div>
      </ScreenFrame>
    );
  }

  if (step === 1) {
    return (
      <ScreenFrame>
        <div className="flex min-h-[14rem] flex-col items-center justify-center gap-2 rounded-xl bg-white p-4 text-center ring-1 ring-slate-200">
          <span className="relative flex h-3 w-3">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
            <span className="relative inline-flex h-3 w-3 rounded-full bg-emerald-500" />
          </span>
          <p className="text-sm font-bold text-slate-900">{m.waiting}</p>
          <p className="text-xs text-slate-500">{m.waitingSub}</p>
        </div>
      </ScreenFrame>
    );
  }

  if (step === 2) {
    return (
      <ScreenFrame>
        <div className="rounded-xl bg-white p-3 ring-4 ring-emerald-400">
          <div className="flex items-start justify-between">
            <p className="text-3xl font-black tracking-widest text-emerald-600">
              4821
            </p>
            <div className="text-right">
              <span className="rounded-full bg-emerald-500 px-2 py-0.5 text-[10px] font-bold text-white">
                {m.newOrder}
              </span>
              <p className="mt-0.5 text-xs font-bold text-slate-900">
                {m.customer}
              </p>
            </div>
          </div>
          <div className="mt-2 rounded-lg bg-slate-50 p-2 ring-1 ring-slate-200">
            <p className="truncate text-xs font-semibold text-slate-900">
              {m.fileName}
            </p>
            <div className="mt-1 flex flex-wrap gap-1">
              <span className="rounded-full bg-slate-900 px-1.5 py-0.5 text-[10px] font-bold text-white">
                {m.copies}
              </span>
              <span className="rounded-full bg-slate-200 px-1.5 py-0.5 text-[10px] font-bold text-slate-700">
                {m.bw}
              </span>
              <span className="rounded-full bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-700">
                {m.single}
              </span>
            </div>
            <div className="mt-2 flex gap-1.5">
              <span className="inline-flex h-8 items-center gap-1 rounded-lg bg-emerald-600 px-3 text-[11px] font-bold text-white">
                <Printer className="h-3.5 w-3.5" />
                {m.printNow}
              </span>
              <span className="inline-flex h-8 items-center rounded-lg bg-white px-3 text-[11px] font-semibold text-slate-800 ring-1 ring-slate-300">
                {m.download}
              </span>
            </div>
          </div>
        </div>
      </ScreenFrame>
    );
  }

  return (
    <ScreenFrame>
      <div className="space-y-2.5">
        <div className="flex h-11 items-center justify-center gap-2 rounded-xl bg-slate-900 text-xs font-bold text-white">
          <Trash2 className="h-4 w-4" />
          {m.done}
        </div>
        <div className="flex flex-col items-center gap-1.5 rounded-xl bg-emerald-50 p-4 text-center ring-1 ring-emerald-200">
          <CheckCircle2 className="h-7 w-7 text-emerald-600" />
          <p className="text-sm font-bold text-emerald-800">{m.wiped}</p>
          <p className="text-xs text-emerald-700">{m.wipedSub}</p>
        </div>
      </div>
    </ScreenFrame>
  );
}

export default function GuidePage() {
  const [lang, setLang] = useState<Lang>("en");
  const [active, setActive] = useState<number>(0);

  const t = COPY[lang];
  const ActiveIcon = STEP_ICONS[active];
  const isLast = active === t.steps.length - 1;

  return (
    <main className="min-h-screen bg-slate-50 text-slate-900">
      <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-600 text-white">
              <Printer className="h-5 w-5" />
            </div>
            <span className="text-xl font-extrabold tracking-tight">
              QRsePrint
            </span>
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200">
              <BookOpen className="h-3.5 w-3.5" />
              {t.badge}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div
              className="flex items-center gap-1 rounded-xl bg-slate-100 p-1"
              role="group"
              aria-label="Language"
            >
              <Globe className="ml-1.5 h-4 w-4 text-slate-500" />
              <button
                type="button"
                onClick={() => setLang("en")}
                aria-pressed={lang === "en"}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  lang === "en"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                English
              </button>
              <button
                type="button"
                onClick={() => setLang("mr")}
                aria-pressed={lang === "mr"}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  lang === "mr"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                मराठी (Marathi)
              </button>
            </div>
            <Link
              href="/qr"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-slate-900 px-3 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <QrCode className="h-4 w-4" />
              {t.navQr}
            </Link>
            <Link
              href="/shop"
              className="inline-flex h-9 items-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <Store className="h-4 w-4" />
              {t.navShop}
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-4 pb-16 pt-10">
        <section className="text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-xs font-bold text-emerald-700 ring-1 ring-slate-200">
            <Sparkles className="h-3.5 w-3.5" />
            QRsePrint
          </span>
          <h1 className="mx-auto mt-4 max-w-2xl text-3xl font-black leading-tight tracking-tight sm:text-4xl">
            {t.heroTitle}
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-base text-slate-600">
            {t.heroSub}
          </p>
        </section>

        <section className="mt-10">
          <div className="mb-5 flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-emerald-600" />
            <h2 className="text-2xl font-extrabold">{t.simTitle}</h2>
          </div>
          <p className="mb-4 text-sm text-slate-500">{t.simSub}</p>

          <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
            {t.steps.map((step, index) => {
              const Icon = STEP_ICONS[index];
              const selected = index === active;
              return (
                <button
                  key={step.tab}
                  type="button"
                  onClick={() => setActive(index)}
                  aria-current={selected ? "step" : undefined}
                  className={`flex items-center gap-2.5 rounded-2xl border p-3 text-left transition ${
                    selected
                      ? "border-emerald-600 bg-emerald-600 text-white shadow-md"
                      : "border-slate-200 bg-white text-slate-800 hover:border-emerald-300"
                  }`}
                >
                  <span
                    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                      selected
                        ? "bg-white/20 text-white"
                        : "bg-emerald-50 text-emerald-600"
                    }`}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <span className="text-xs font-bold leading-snug">
                    {index + 1}. {step.tab}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-4 rounded-2xl border border-slate-200 bg-white p-5 sm:p-6">
            <div className="flex items-start gap-3">
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
                <ActiveIcon className="h-5 w-5" />
              </span>
              <div>
                <h3 className="text-lg font-extrabold">
                  {t.steps[active].title}
                </h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-600">
                  {t.steps[active].desc}
                </p>
              </div>
            </div>

            <div className="mt-6 grid gap-6 md:grid-cols-2">
              <div>
                <p className="mb-3 flex items-center justify-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                  <Smartphone className="h-4 w-4" />
                  {t.customerSees}
                </p>
                <CustomerMock step={active} t={t} />
              </div>
              <div>
                <p className="mb-3 flex items-center justify-center gap-1.5 text-xs font-bold uppercase tracking-wider text-slate-500">
                  <Store className="h-4 w-4" />
                  {t.shopkeeperSees}
                </p>
                <ShopMock step={active} t={t} />
              </div>
            </div>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setActive(isLast ? 0 : active + 1)}
                className="inline-flex h-11 items-center gap-2 rounded-xl bg-emerald-600 px-5 text-sm font-bold text-white hover:bg-emerald-700"
              >
                {isLast ? t.restart : t.next}
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="mt-4 grid gap-3 md:grid-cols-3">
            {t.pills.map((pill, index) => {
              const Icon = PILL_ICONS[index];
              return (
                <div
                  key={pill}
                  className="flex items-start gap-3 rounded-2xl border border-slate-200 bg-white p-4"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                    <Icon className="h-5 w-5" />
                  </span>
                  <p className="text-sm font-bold leading-snug text-slate-800">
                    {pill}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        <section className="mt-14">
          <div className="mb-2 flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-emerald-600" />
            <h2 className="text-2xl font-extrabold">{t.manualTitle}</h2>
          </div>
          <p className="mb-5 text-sm text-slate-500">{t.manualSub}</p>

          <div className="grid gap-4 md:grid-cols-2">
            {t.manual.map((item, index) => {
              const Icon = MANUAL_ICONS[index];
              return (
                <article
                  key={item.title}
                  className="rounded-2xl border border-slate-200 bg-white p-5"
                >
                  <div className="flex items-center gap-3">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white">
                      <Icon className="h-5 w-5" />
                    </span>
                    <div>
                      <p className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                        {t.stepWord} {index + 1}
                      </p>
                      <h3 className="text-base font-extrabold leading-snug">
                        {item.title}
                      </h3>
                    </div>
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-slate-600">
                    {item.body}
                  </p>
                  <ul className="mt-3 space-y-2">
                    {item.points.map((point) => (
                      <li key={point} className="flex items-start gap-2 text-sm">
                        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                        <span className="text-slate-700">{point}</span>
                      </li>
                    ))}
                  </ul>
                  {index === 1 && (
                    <div className="mt-4 flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-4 py-3 ring-1 ring-slate-200">
                      <span className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-500">
                        <Lock className="h-4 w-4" />
                        {t.passcodeLabel}
                      </span>
                      <code className="rounded-lg bg-white px-3 py-1.5 text-sm font-bold text-slate-900 ring-1 ring-slate-200">
                        {SHOP_PASSCODE}
                      </code>
                    </div>
                  )}
                </article>
              );
            })}
          </div>

          <div className="mt-4 flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-4">
            <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
            <div>
              <p className="text-sm font-bold text-emerald-800">
                {t.tipTitle}
              </p>
              <p className="mt-0.5 text-sm text-emerald-700">{t.tipBody}</p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-3">
            <Link
              href="/shop"
              className="inline-flex h-12 items-center gap-2 rounded-2xl bg-emerald-600 px-6 text-sm font-bold text-white shadow-lg shadow-emerald-600/20 hover:bg-emerald-700"
            >
              <Store className="h-5 w-5" />
              {t.ctaShop}
              <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/qr"
              className="inline-flex h-12 items-center gap-2 rounded-2xl border border-slate-200 bg-white px-6 text-sm font-bold text-slate-800 hover:bg-slate-100"
            >
              <QrCode className="h-5 w-5" />
              {t.ctaQr}
            </Link>
          </div>
        </section>

        <footer className="mt-14 border-t border-slate-200 pt-6 text-center text-xs text-slate-500">
          {t.footer}
        </footer>
      </div>
    </main>
  );
}