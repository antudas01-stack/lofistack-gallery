/**
 * Bangladesh public holidays for 2027, as approved by the cabinet on 2 November 2026 and
 * published on 5 November 2026 (Ministry of Public Administration list, reported by Prothom
 * Alo, with the same dates in other reports). Every day of the Eid and Puja breaks is listed.
 *
 * Islamic holidays (moon: true) follow the moon and can move by a day once it is sighted.
 * Chaitra Sankranti is a holiday only in the Rangamati, Khagrachari and Bandarban hill
 * districts (regional: true).
 */

export interface Holiday {
  /** YYYY-MM-DD */
  date: string;
  name: string;
  nameBn?: string;
  /** "general" holidays are fixed by law; "executive" ones are added by government order. */
  kind: "general" | "executive";
  /** Date depends on the moon. */
  moon?: boolean;
  /** Only some districts get this day off. */
  regional?: boolean;
}

export const BD_HOLIDAYS_2027: Holiday[] = [
  { date: "2027-01-24", name: "Shab-e-Barat", nameBn: "শবে বরাত", kind: "executive", moon: true },
  { date: "2027-02-21", name: "Shaheed Day and International Mother Language Day", nameBn: "শহীদ দিবস ও আন্তর্জাতিক মাতৃভাষা দিবস", kind: "general" },
  { date: "2027-03-05", name: "Jumatul Bida", nameBn: "জুমাতুল বিদা", kind: "general", moon: true },
  { date: "2027-03-07", name: "Shab-e-Qadr", nameBn: "শবে কদর", kind: "executive", moon: true },
  { date: "2027-03-08", name: "Eid-ul-Fitr break", nameBn: "ঈদুল ফিতরের ছুটি", kind: "executive", moon: true },
  { date: "2027-03-09", name: "Eid-ul-Fitr break", nameBn: "ঈদুল ফিতরের ছুটি", kind: "executive", moon: true },
  { date: "2027-03-10", name: "Eid-ul-Fitr", nameBn: "ঈদুল ফিতর", kind: "general", moon: true },
  { date: "2027-03-11", name: "Eid-ul-Fitr break", nameBn: "ঈদুল ফিতরের ছুটি", kind: "executive", moon: true },
  { date: "2027-03-12", name: "Eid-ul-Fitr break", nameBn: "ঈদুল ফিতরের ছুটি", kind: "executive", moon: true },
  { date: "2027-03-26", name: "Independence and National Day", nameBn: "স্বাধীনতা ও জাতীয় দিবস", kind: "general" },
  { date: "2027-04-13", name: "Chaitra Sankranti (hill districts)", nameBn: "চৈত্র সংক্রান্তি", kind: "general", regional: true },
  { date: "2027-04-14", name: "Pohela Boishakh (Bangla New Year)", nameBn: "পহেলা বৈশাখ", kind: "executive" },
  { date: "2027-05-01", name: "May Day", nameBn: "মে দিবস", kind: "general" },
  { date: "2027-05-15", name: "Eid-ul-Azha break", nameBn: "ঈদুল আজহার ছুটি", kind: "executive", moon: true },
  { date: "2027-05-16", name: "Eid-ul-Azha break", nameBn: "ঈদুল আজহার ছুটি", kind: "executive", moon: true },
  { date: "2027-05-17", name: "Eid-ul-Azha", nameBn: "ঈদুল আজহা", kind: "general", moon: true },
  { date: "2027-05-18", name: "Eid-ul-Azha break", nameBn: "ঈদুল আজহার ছুটি", kind: "executive", moon: true },
  { date: "2027-05-19", name: "Eid-ul-Azha break", nameBn: "ঈদুল আজহার ছুটি", kind: "executive", moon: true },
  { date: "2027-05-20", name: "Buddha Purnima and Eid-ul-Azha break", nameBn: "বুদ্ধ পূর্ণিমা", kind: "general" },
  { date: "2027-06-16", name: "Ashura", nameBn: "আশুরা", kind: "executive", moon: true },
  { date: "2027-08-05", name: "July Mass Uprising Day", nameBn: "জুলাই গণঅভ্যুত্থান দিবস", kind: "general" },
  { date: "2027-08-15", name: "Eid-e-Miladunnabi", nameBn: "ঈদে মিলাদুন্নবী", kind: "general", moon: true },
  { date: "2027-08-25", name: "Janmashtami", nameBn: "জন্মাষ্টমী", kind: "general" },
  { date: "2027-10-09", name: "Durga Puja (Nabami)", nameBn: "দুর্গাপূজা (নবমী)", kind: "executive" },
  { date: "2027-10-10", name: "Bijoya Dashami", nameBn: "বিজয়া দশমী", kind: "general" },
  { date: "2027-11-07", name: "National Revolution and Solidarity Day", nameBn: "জাতীয় বিপ্লব ও সংহতি দিবস", kind: "general" },
  { date: "2027-12-16", name: "Victory Day", nameBn: "বিজয় দিবস", kind: "general" },
  { date: "2027-12-25", name: "Christmas Day", nameBn: "বড়দিন", kind: "general" },
];
