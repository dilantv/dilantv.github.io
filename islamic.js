/* DilanTV — calendrier hégirien / dates arabes, partagé par la PWA iOS.
 *
 * Algorithme tabulaire koweïtien (identique à l'application Android) avec
 * correction d'observation de -3 à +3 jours. Les fêtes restent indicatives :
 * l'annonce officielle du pays peut décaler d'un jour.
 */
(function (global) {
  "use strict";

  var MONTHS_FR = ["Muharram", "Safar", "Rabi al-Awwal", "Rabi al-Thani", "Jumada al-Ula", "Jumada al-Akhira", "Rajab", "Sha'ban", "Ramadan", "Shawwal", "Dhu al-Qi'dah", "Dhu al-Hijjah"];
  var MONTHS_AR = ["محرم", "صفر", "ربيع الأول", "ربيع الثاني", "جمادى الأولى", "جمادى الآخرة", "رجب", "شعبان", "رمضان", "شوال", "ذو القعدة", "ذو الحجة"];
  var WEEKDAYS_FR = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
  var WEEKDAYS_AR = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"];
  var GREG_MONTHS_FR = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  var GREG_MONTHS_AR = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

  function gregorianToJdn(y, m, d) {
    var a = Math.floor((14 - m) / 12), y2 = y + 4800 - a, m2 = m + 12 * a - 3;
    return d + Math.floor((153 * m2 + 2) / 5) + 365 * y2 + Math.floor(y2 / 4) - Math.floor(y2 / 100) + Math.floor(y2 / 400) - 32045;
  }
  function jdnToGregorian(jd) {
    var a = jd + 32044, b = Math.floor((4 * a + 3) / 146097), c = a - Math.floor(146097 * b / 4);
    var d = Math.floor((4 * c + 3) / 1461), e = c - Math.floor(1461 * d / 4), m = Math.floor((5 * e + 2) / 153);
    return [100 * b + d - 4800 + Math.floor(m / 10), m + 3 - 12 * Math.floor(m / 10), e - Math.floor((153 * m + 2) / 5) + 1];
  }
  function hijriFromJdn(jd) {
    var l = jd - 1948440 + 10632, n = Math.floor((l - 1) / 10631);
    l = l - 10631 * n + 354;
    var j = Math.floor((10985 - l) / 5316) * Math.floor(50 * l / 17719) + Math.floor(l / 5670) * Math.floor(43 * l / 15238);
    l = l - Math.floor((30 - j) / 15) * Math.floor(17719 * j / 50) - Math.floor(j / 16) * Math.floor(15238 * j / 43) + 29;
    var m = Math.floor(24 * l / 709), d = l - Math.floor(709 * m / 24);
    return [30 * n + j - 30, m, d];
  }
  function clampOffset(o) { o = parseInt(o, 10) || 0; return Math.max(-3, Math.min(3, o)); }
  function fromGregorian(y, m, d, offset) {
    return hijriFromJdn(gregorianToJdn(y, m, d) + clampOffset(offset));
  }
  function toGregorian(hy, hm, hd, offset) {
    offset = clampOffset(offset);
    var approx = 1948440 + Math.round((hy - 1) * 354.367) + Math.round((hm - 1) * 29.53) + hd;
    for (var jd = approx - 800; jd <= approx + 800; jd++) {
      var h = hijriFromJdn(jd + offset);
      if (h[0] === hy && h[1] === hm && h[2] === hd) return jdnToGregorian(jd);
    }
    return jdnToGregorian(approx);
  }
  function weekdayIndex(y, m, d) {
    return (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 0) % 7; // 0 = dimanche
  }
  function toArabicDigits(n) {
    return String(n).replace(/[0-9]/g, function (c) { return String.fromCharCode(0x0660 + (c.charCodeAt(0) - 48)); });
  }
  function hijriFr(h) { return h ? h[2] + " " + (MONTHS_FR[h[1] - 1] || "") + " " + h[0] + " H" : "—"; }
  function hijriAr(h) { return h ? toArabicDigits(h[2]) + " " + (MONTHS_AR[h[1] - 1] || "") + " " + toArabicDigits(h[0]) + " هـ" : "—"; }
  function gregorianFr(y, m, d) {
    var wd = WEEKDAYS_FR[weekdayIndex(y, m, d)];
    return wd.charAt(0).toUpperCase() + wd.slice(1) + " " + d + " " + (GREG_MONTHS_FR[m - 1] || "") + " " + y;
  }
  function gregorianAr(y, m, d) {
    return WEEKDAYS_AR[weekdayIndex(y, m, d)] + " " + toArabicDigits(d) + " " + (GREG_MONTHS_AR[m - 1] || "") + " " + toArabicDigits(y) + " م";
  }
  function epochDay(y, m, d) { return gregorianToJdn(y, m, d) - 2440588; }
  function daysUntil(g) { return epochDay(g[0], g[1], g[2]) - Math.floor(Date.now() / 86400000); }

  var EVENTS = [
    { fr: "Nouvel an hégirien", ar: "رأس السنة الهجرية", month: 1, day: 1 },
    { fr: "Achoura", ar: "عاشوراء", month: 1, day: 10 },
    { fr: "Isra et Mi'raj", ar: "الإسراء والمعراج", month: 7, day: 27 },
    { fr: "Début du Ramadan", ar: "بداية رمضان", month: 9, day: 1 },
    { fr: "Laylat al-Qadr", ar: "ليلة القدر", month: 9, day: 27 },
    { fr: "Aïd al-Fitr", ar: "عيد الفطر", month: 10, day: 1 },
    { fr: "Arafah", ar: "يوم عرفة", month: 12, day: 9 },
    { fr: "Aïd al-Adha", ar: "عيد الأضحى", month: 12, day: 10 },
    { fr: "Mawlid an-Nabi", ar: "المولد النبوي", month: 3, day: 12 }
  ];
  function upcomingEvents(offset, count, now) {
    now = now || new Date();
    var h = fromGregorian(now.getFullYear(), now.getMonth() + 1, now.getDate(), offset);
    var today = Math.floor(now.getTime() / 86400000);
    var out = [];
    for (var hy = h[0]; hy <= h[0] + 2; hy++) {
      EVENTS.forEach(function (e) {
        var g = toGregorian(hy, e.month, e.day, offset), ep = epochDay(g[0], g[1], g[2]);
        if (ep >= today) out.push({ nameFr: e.fr, nameAr: e.ar, gregorian: g, epochDay: ep, days: ep - today });
      });
    }
    out.sort(function (a, b) { return a.epochDay - b.epochDay; });
    return out.slice(0, count || 5);
  }
  function ramadanInfo(offset, now) {
    now = now || new Date();
    var h = fromGregorian(now.getFullYear(), now.getMonth() + 1, now.getDate(), offset);
    if (h[1] === 9) return { active: true, day: h[2], year: h[0], left: Math.max(0, 30 - h[2]) };
    var target = h[1] > 9 ? h[0] + 1 : h[0];
    var g = toGregorian(target, 9, 1, offset);
    return { active: false, year: target, start: g, days: daysUntil(g) };
  }
  function todayHijri(offset, now) {
    now = now || new Date();
    return fromGregorian(now.getFullYear(), now.getMonth() + 1, now.getDate(), offset);
  }

  var api = { MONTHS_FR: MONTHS_FR, MONTHS_AR: MONTHS_AR, WEEKDAYS_FR: WEEKDAYS_FR, WEEKDAYS_AR: WEEKDAYS_AR,
    fromGregorian: fromGregorian, toGregorian: toGregorian, hijriFr: hijriFr, hijriAr: hijriAr,
    gregorianFr: gregorianFr, gregorianAr: gregorianAr, toArabicDigits: toArabicDigits,
    upcomingEvents: upcomingEvents, ramadanInfo: ramadanInfo, todayHijri: todayHijri,
    daysUntil: daysUntil, epochDay: epochDay, EVENTS: EVENTS };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else global.DilanIslamic = api;
})(typeof window !== "undefined" ? window : this);