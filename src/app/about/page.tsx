"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

import {
  BookOpen,
  Heart,
  GraduationCap,
  Users,
  LibraryBig,
  Sparkles,
  ArrowRight,
} from "lucide-react";
import Link from "next/link";
import Image from "next/image";

const impactStats = [
  {
    value: "1,05,397",
    label: "students reached",
    detail: "Across all our programmes since 2013",
    icon: Users,
  },
  {
    value: "600+",
    label: "schools reached",
    detail: "Government and rural schools",
    icon: GraduationCap,
  },
  {
    value: "10,600+",
    label: "books distributed",
    detail: "Through Book Mitra and school libraries in 2025–26",
    icon: LibraryBig,
  },
  {
    value: "1,000+",
    label: "digital books",
    detail: "On DigiLibrary, with quizzes",
    icon: BookOpen,
  },
];

const yearlyReach = [
  { year: "2013–18", value: 3354 },
  { year: "2018–19", value: 3871 },
  { year: "2019–20", value: 3056 },
  { year: "2020–21", value: 2830 },
  { year: "2021–22", value: 9617 },
  { year: "2022–23", value: 25897 },
  { year: "2023–24", value: 29094 },
  { year: "2024–25", value: 4214 },
  { year: "2025–26", value: 23464 },
];

const supporters = [
  "SLB India",
  "Sandvik Coromant",
  "BMC Software",
  "AppDirect",
  "ONGC",
  "Concentrix",
  "PNB Housing Finance",
  "PEHEL Foundation",
  "Fidel Softech",
  "BlackBox",
  "Forms + Surfaces",
  "Teach For India",
  "TFIx",
  "Rotary",
];

// function BookShelfIllustration() {
//   const books = [
//     "bg-[#c21f32] h-16",
//     "bg-[#f0b82e] h-14",
//     "bg-[#1d2b49] h-20",
//     "bg-[#379b8d] h-16",
//     "bg-[#e98a5b] h-18",
//     "bg-[#7257d9] h-14",
//     "bg-[#c21f32] h-17",
//   ];

//   return (
//     <div
//       aria-label="Illustration of colourful books on library shelves"
//       className="group relative mx-auto w-full max-w-[430px] rounded-[2rem] border-2 border-transparent bg-white p-7 shadow-[0_22px_60px_rgba(90,40,35,0.12)] transition-all duration-500 hover:-translate-y-2 hover:border-[#f0b82e] hover:shadow-[0_30px_70px_rgba(90,40,35,0.2)] active:scale-[0.99] sm:p-10"
//     >
//       <div className="space-y-8">
//         <div className="flex h-24 items-end gap-2 border-b-[9px] border-[#80563d] px-1">
//           {books.map((book, index) => (
//             <span
//               key={index}
//               className={`block w-7 rounded-t-sm transition-transform duration-300 group-hover:-translate-y-2 ${book}`}
//               style={{ transform: `rotate(${index % 2 ? 0 : -3}deg)` }}
//             />
//           ))}
//         </div>
//         <div className="flex h-24 items-end gap-2 border-b-[9px] border-[#80563d] px-1">
//           {["#379b8d", "#f0b82e", "#1d2b49", "#e98a5b"].map(
//             (color, index) => (
//               <span
//                 key={color}
//                 className="block w-7 rounded-t-sm"
//                 style={{
//                   height: `${55 + (index % 3) * 13}px`,
//                   backgroundColor: color,
//                 }}
//               />
//             ),
//           )}
//           <span className="ml-3 flex h-14 w-16 items-center justify-center rounded-xl border-2 border-[#c21f32] text-xs font-extrabold text-[#c21f32]">
//             Read!
//           </span>
//           <span className="block h-20 w-7 rounded-t-sm bg-[#7257d9]" />
//         </div>
//       </div>
//       <div className="absolute -right-3 -top-3 rounded-2xl bg-[#f8d9d1] p-3 text-[#bd1e2d] shadow-sm">
//         <Heart size={22} fill="currentColor" />
//       </div>
//     </div>
//   );
// }
function StudentReadingImage() {
  return (
    <div className="group relative mx-auto w-full max-w-[540px] overflow-hidden rounded-[2rem] shadow-[0_22px_60px_rgba(90,40,35,0.15)] transition-all duration-500 hover:-translate-y-2 hover:shadow-2xl">
      <div className="relative aspect-[4/3] w-full">
        <Image
          src="/StudRedBook.jpeg"
          alt="Students reading books"
          fill
          priority
          sizes="(max-width: 768px) 100vw, 50vw"
          className="object-cover transition-transform duration-700 group-hover:scale-105"
        />
      </div>
    </div>
  );
}

export default function AboutPage() {
  const [counts, setCounts] = useState({
    readers: "10K+",
    books: "700+",
  });

  useEffect(() => {
    let active = true;

   
async function fetchStats() {
  try {
    // Check whether Supabase client is initialized
    if (!supabase) {
      console.error("Supabase client is not initialized");

      if (!active) return;

      setCounts({
        readers: "10K+",
        books: "700+",
      });

      return;
    }

    const { count: userCount, error: userError } = await supabase
      .from("users")
      .select("*", { count: "exact", head: true });

    const { count: bookCount, error: bookError } = await supabase
      .from("books")
      .select("*", { count: "exact", head: true });

    if (userError) {
      console.error("About page user count error:", userError);
    }

    if (bookError) {
      console.error("About page book count error:", bookError);
    }

    if (!active) return;

    setCounts({
      readers: userCount !== null && !userError ? `${userCount}` : "10K+",
      books: bookCount !== null && !bookError ? `${bookCount}` : "700+",
    });
  } catch (error) {
    console.error("Unable to load About page statistics:", error);

    if (!active) return;

    setCounts({
      readers: "10K+",
      books: "700+",
    });
  }
}


    fetchStats();

    return () => {
      active = false;
    };
  }, []);

  const maxReach = Math.max(...yearlyReach.map((item) => item.value));

  return (
    <main className="min-h-screen overflow-hidden bg-white text-[#1d2b49] motion-reduce:[&_*]:transition-none">
      {/* Hero */}
      <section className="bg-[#fff3ef]">
        <div className="mx-auto grid max-w-7xl items-center gap-12 px-5 py-16 sm:px-8 lg:grid-cols-2 lg:gap-16 lg:px-12 lg:py-20">
          <div>
            <p className="mb-5 inline-flex text-sm font-bold tracking-wide text-[#bd1e2d] transition-colors duration-300 hover:text-[#379b8d]">
               DigiLibrary · Story Powered Learning
            </p>
            <h1 className="max-w-2xl text-4xl font-extrabold leading-[1.12] tracking-tight transition-colors duration-300 hover:text-[#bd1e2d] sm:text-5xl lg:text-6xl">
              Helping every child fall in love with reading
            </h1>
            <p className="mt-6 max-w-xl text-base leading-8 text-slate-600">
            DigiLibrary, an initiative of ThinkSharp Foundation, makes quality books accessible to students in schools. It enables students to explore stories, read at their own pace, take interactive quizzes, and develop a lasting love for reading—anytime, anywhere.
            </p>

            <div className="mt-8 grid max-w-xl grid-cols-3 gap-3">
              <div className="rounded-2xl border-2 border-transparent bg-white px-4 py-5 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-[#f2c34b] hover:shadow-lg active:scale-95">
                <p className="text-3xl font-extrabold text-[#bd1e2d]">
                  {counts.readers}
                </p>
                <p className="mt-1 text-xs leading-5 text-slate-600">
                  Young Readers
                </p>
              </div>

              <div className="rounded-2xl border-2 border-transparent bg-white px-4 py-5 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-[#f2c34b] hover:shadow-lg active:scale-95">
                <p className="text-3xl font-extrabold text-[#bd1e2d]">
                  {counts.books}
                </p>
                <p className="mt-1 text-xs leading-5 text-slate-600">
                  Digital Books Available
                </p>
              </div>
               <div className="rounded-2xl border-2 border-transparent bg-white px-4 py-5 shadow-sm transition-all duration-300 hover:-translate-y-1 hover:border-[#f2c34b] hover:shadow-lg active:scale-95">
    <p className="text-3xl font-extrabold text-[#bd1e2d]">
      Weekly
    </p>
    <p className="mt-1 text-xs leading-5 text-slate-600">
      New Stories Added
    </p>
  </div>
            </div>
            <Link
              href="/dashboard"
              className="mt-8 inline-flex items-center gap-2 rounded-full bg-[#bd1e2d] px-6 py-3 font-bold text-white shadow-md transition-all duration-300 hover:-translate-y-1 hover:bg-[#9f1725] hover:shadow-xl active:translate-y-0 active:scale-95 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#f2c34b]"
            >
              Start reading <ArrowRight size={18} />
            </Link>
          </div>
          <StudentReadingImage/>
        </div>
      </section>

      {/* Who we are */}
      <section className="mx-auto grid max-w-7xl gap-10 px-5 py-16 sm:px-8 lg:grid-cols-2 lg:gap-16 lg:px-12 lg:py-24">
        <div>
          <p className="mb-3 text-sm font-bold text-[#bd1e2d]">Who we are</p>
          <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
            About ThinkSharp Foundation
          </h2>
          <p className="mt-6 leading-8 text-slate-600">
            ThinkSharp Foundation, established in 2011, is a non-profit
            organization dedicated to ensuring that every child has access to
            excellent education. Our team, composed of passionate young
            professionals, is committed to enhancing
            educational resources in underserved regions. We focus on academic
            development, personal growth, and skill-building. Our ultimate goal
            is to reach every needy school and empower them with modern
            educational tools, fostering a brighter future for all students.
          </p>
        </div>

        <div className="grid gap-5">
          <article className="rounded-3xl border-2 border-transparent bg-[#1d2b49] p-7 text-white shadow-lg transition-all duration-300 hover:-translate-y-1 hover:border-[#f2c34b] hover:shadow-xl active:scale-[0.99] sm:p-9">
            <div className="mb-4 flex items-center gap-3">
              <Sparkles className="text-[#f2c34b]" size={23} />
              <h3 className="text-2xl font-extrabold text-[#f2c34b]">
                Our vision
              </h3>
            </div>
            <p className="leading-7 text-white/85">
              To bridge the rural–urban education divide, so every child has
              the right to an excellent education, whatever their economic
              background or location.
            </p>
          </article>
          <article className="rounded-3xl border-2 border-transparent bg-[#fff3ef] p-7 transition-all duration-300 hover:-translate-y-1 hover:border-[#bd1e2d] hover:shadow-xl active:scale-[0.99] sm:p-9">
            <div className="mb-4 flex items-center gap-3">
              <Heart className="text-[#bd1e2d]" size={23} />
              <h3 className="text-2xl font-extrabold text-[#bd1e2d]">
                Our mission
              </h3>
            </div>
            <p className="leading-7 text-slate-700">
              To raise the quality of rural education, during and after school
              hours, through digital tools, libraries, STEM tools, games and
              financial support, working hand in hand with village communities,
              teachers and government.
            </p>
          </article>
        </div>
      </section>

      {/* Literacy impact */}
      <section className="bg-[#fffaf8]">
        <div className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:px-12 lg:py-24">
          <p className="mb-3 text-sm font-bold text-[#bd1e2d]">
            Our work in literacy
          </p>
          <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">
            Our impact so far
          </h2>
          <p className="mt-5 max-w-3xl leading-8 text-slate-600">
            Through our Book Mitra programme, hanging library kits with
            level-wise books sit right inside classrooms, so reading becomes
            part of every school day. DigiLibrary carries that same idea onto
            screens, online or offline.
          </p>

          <div className="mt-10 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {impactStats.map(({ value, label, detail, icon: Icon }) => (
              <article
                key={label}
                className="group rounded-2xl border-2 border-[#f0d9d3] bg-white p-6 shadow-sm transition-all duration-300 hover:-translate-y-2 hover:border-[#bd1e2d] hover:shadow-xl active:scale-[0.98]"
              >
                <Icon className="mb-5 text-[#bd1e2d] transition-transform duration-300 group-hover:scale-110 group-hover:rotate-3" size={25} />
                <p className="text-3xl font-extrabold text-[#bd1e2d]">
                  {value}
                </p>
                <h3 className="mt-2 font-bold text-[#1d2b49]">{label}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-500">
                  {detail}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Annual reach chart */}
      {/* <section className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:px-12 lg:py-20">
        <div className="rounded-3xl border border-transparent bg-[#faf9f8] p-5 transition-all duration-300 hover:border-[#f0d9d3] hover:shadow-lg sm:p-8 lg:p-10">
          <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-end">
            <div>
              <p className="text-sm font-bold text-[#bd1e2d]">
                Growing together
              </p>
              <h2 className="mt-2 text-2xl font-extrabold sm:text-3xl">
                Students reached across all our programmes, by year
              </h2>
            </div>
            <p className="text-sm text-slate-500">
              Book Mitra’s expansion drove the 2025–26 rise
            </p>
          </div>

          <div className="mt-10 grid h-64 grid-cols-9 items-end gap-2 border-b border-slate-300 px-1 sm:gap-4">
            {yearlyReach.map((item, index) => (
              <div
                key={item.year}
                className="flex h-full min-w-0 flex-col items-center justify-end"
              >
                <span className="mb-2 text-[10px] font-bold text-slate-600 sm:text-xs">
                  {item.value.toLocaleString("en-IN")}
                </span>
                <div
                  className={`w-full max-w-14 cursor-pointer rounded-t-md transition-all duration-300 hover:brightness-110 hover:shadow-lg ${
                    index === yearlyReach.length - 1
                      ? "bg-[#bd1e2d]"
                      : "bg-[#efb7b1]"
                  }`}
                  style={{
                    height: `${Math.max(8, (item.value / maxReach) * 72)}%`,
                  }}
                  title={`${item.year}: ${item.value.toLocaleString("en-IN")} students`}
                  aria-label={`${item.year}: ${item.value.toLocaleString("en-IN")} students`}
                />
                <span className="mt-3 whitespace-nowrap text-[9px] text-slate-600 sm:text-xs">
                  {item.year}
                </span>
              </div>
            ))}
          </div>
          <p className="mt-6 text-xs leading-5 text-slate-500">
            Total since 2013: 1,05,397 students. Source: ThinkSharp Foundation
            Annual Report 2025–26.
          </p>
        </div>
      </section> */}

      {/* Partners */}
      <section className="bg-[#bd1e2d] text-white">
        <div className="mx-auto max-w-7xl px-5 py-16 sm:px-8 lg:px-12 lg:py-20">
          <h2 className="text-5xl font-extrabold tracking-tight sm:text-6xl">
            Thank you!
          </h2>
          <p className="mt-4 text-lg font-semibold text-white/90">
            DigiLibrary is made possible by our partners and supporters.
          </p>

          <div className="group mt-9 rounded-3xl border-2 border-transparent bg-white p-6 text-[#1d2b49] shadow-xl transition-all duration-300 hover:-translate-y-1 hover:border-[#f2c34b] hover:shadow-2xl active:scale-[0.99] sm:flex sm:items-center sm:gap-7 sm:p-8">
            {/* <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-2xl border border-dashed border-[#d7b5af] bg-[#fff3ef] p-3 text-center text-xs font-semibold text-slate-500">
              Pratham Books logo
            </div> */}

<a
  href="https://prathambooks.org/our-work/"
  target="_blank"
  rel="noopener noreferrer"
  className="flex h-24 w-36 shrink-0 items-center justify-center rounded-2xl border-2 border-transparent bg-[#fff3ef] p-3 transition-all duration-300 hover:scale-105 hover:border-[#bd1e2d] hover:shadow-lg active:scale-95 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#f2c34b]"
>
  <img
    src="/PrathamBook-Logo.jpg"
    alt="Pratham Books Logo"
    className="max-h-20 w-full object-contain"
  />
</a>

            <div className="mt-5 sm:mt-0">
              <p className="text-sm font-bold text-[#bd1e2d]">
                Our knowledge partner
              </p>
              <h3 className="mt-1 text-3xl font-extrabold">Pratham Books</h3>
              <p className="mt-3 leading-7 text-slate-600">
                Thank you for sharing your wonderful collection of children’s
                stories, and for helping us bring joyful reading to thousands
                more students.
              </p>
            </div>
          </div>
           <div className="group mt-9 rounded-3xl border-2 border-transparent bg-white p-6 text-[#1d2b49] shadow-xl transition-all duration-300 hover:-translate-y-1 hover:border-[#379b8d] hover:shadow-2xl active:scale-[0.99] sm:flex sm:items-center sm:gap-7 sm:p-8">
            {/* <div className="flex h-24 w-24 shrink-0 items-center justify-center rounded-2xl border border-dashed border-[#d7b5af] bg-[#fff3ef] p-3 text-center text-xs font-semibold text-slate-500">
              Pratham Books logo
            </div> */}

             <a
  href="https://storyweaver.org.in/"
  target="_blank"
  rel="noopener noreferrer"
  className="flex h-24 w-36 shrink-0 items-center justify-center rounded-2xl border-2 border-transparent bg-white p-3 transition-all duration-300 hover:scale-105 hover:border-[#379b8d] hover:shadow-lg active:scale-95 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#f2c34b]"
>
  <img
    src="/storyweaver-logo.svg"
    alt="StoryWeaver Logo"
    className="max-h-20 w-full object-contain"
  />
</a>

            <div className="mt-5 sm:mt-0">
              <p className="text-sm font-bold text-[#bd1e2d]">
                Our knowledge partner
              </p>
              <h3 className="mt-1 text-3xl font-extrabold">StoryWeaver</h3>
              <p className="mt-3 leading-7 text-slate-600">
                Thank you for sharing your wonderful collection of children’s
                stories, and for helping us bring joyful reading to thousands
                more students.
              </p>
            </div>
          </div>

          <p className="mt-8 max-w-4xl font-semibold leading-7 text-white/95">
            To every donor, sponsor, partner, volunteer, school and teacher who
            stands with us: thank you. Every book a child opens here is possible
            because of you.
          </p>

          {/* <div className="mt-6 flex flex-wrap gap-2">
            {supporters.map((name) => (
              <span
                key={name}
                className="cursor-default rounded-full border border-transparent bg-white px-4 py-2 text-xs font-bold text-[#1d2b49] transition-all duration-300 hover:-translate-y-1 hover:border-[#f2c34b] hover:bg-[#fff3ef] hover:text-[#bd1e2d] hover:shadow-md active:scale-95"
              >
                {name}
              </span>
            ))}
         
          </div> */}

<div className="mt-8">
  <a
    href="https://www.thinksharpfoundation.org/about-us.php"
    target="_blank"
    rel="noopener noreferrer"
    className="inline-flex items-center gap-2 rounded-full border border-black bg-black px-5 py-3 text-sm font-black uppercase tracking-wide text-white shadow-md transition-all duration-300 hover:-translate-y-1 hover:border-gray-800 hover:bg-gray-800 hover:shadow-xl active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#bd1e2d]"
  >
    Learn more about ThinkSharp Foundation
    <ArrowRight size={16} />
  </a>
</div>
          <div className="mt-10 border-t border-white/25 pt-5 text-xs leading-6 text-white/80">
              <p className="text-sm text-white/70">
  © {new Date().getFullYear()} ThinkSharp Foundation. All rights reserved.
</p>
          </div>
        </div>
      </section>

    </main>
  );
}
