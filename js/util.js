/* Engagé — fonctions utilitaires (dates, montants, texte, téléphone) */
const U = (() => {
  const pad = (n) => String(n).padStart(2, "0");

  /** Date du jour au format AAAA-MM-JJ (heure locale du téléphone). */
  function todayISO(d = new Date()) {
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  }
  function parseISO(iso) {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(y, m - 1, d);
  }
  function addDays(iso, n) {
    const d = parseISO(iso);
    d.setDate(d.getDate() + n);
    return todayISO(d);
  }
  /** Nombre de jours de a vers b (b - a). */
  function diffDays(a, b) {
    return Math.round((parseISO(b) - parseISO(a)) / 86400000);
  }
  function endOfMonth(iso) {
    const d = parseISO(iso);
    return todayISO(new Date(d.getFullYear(), d.getMonth() + 1, 0));
  }
  const JOURS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
  const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
  /** "lun. 14 déc." */
  function fmtDate(iso) {
    if (!iso) return "—";
    const d = parseISO(iso);
    return `${JOURS[d.getDay()]} ${d.getDate()} ${MOIS[d.getMonth()]}`;
  }
  /** "14/12/2026" (pour les messages clients) */
  function fmtDateLong(iso) {
    if (!iso) return "";
    const [y, m, d] = iso.split("-");
    return `${d}/${m}/${y}`;
  }
  function fmtDateTime(isoDT) {
    if (!isoDT) return "—";
    const d = new Date(isoDT);
    return `${fmtDate(todayISO(d))} à ${pad(d.getHours())}h${pad(d.getMinutes())}`;
  }
  /** Libellé relatif : "aujourd'hui", "demain", "dans 3 j", "il y a 2 j" */
  function relDay(iso, today = todayISO()) {
    const n = diffDays(today, iso);
    if (n === 0) return "aujourd'hui";
    if (n === 1) return "demain";
    if (n === -1) return "hier";
    return n > 0 ? `dans ${n} j` : `il y a ${-n} j`;
  }

  /** 12500 -> "12 500 F" */
  function money(n) {
    const v = Math.round(Number(n) || 0);
    return v.toLocaleString("fr-FR").replace(/ | /g, " ") + " F";
  }
  function toNumber(v) {
    if (typeof v === "number") return v;
    const n = Number(String(v || "").replace(/[^\d.-]/g, ""));
    return isNaN(n) ? 0 : n;
  }

  /** Texte sans accents, en minuscules, espaces simples (pour la recherche). */
  function norm(s) {
    return String(s || "")
      .normalize("NFD").replace(/[̀-ͯ]/g, "")
      .toLowerCase().replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();
  }
  function esc(s) {
    return String(s ?? "").replace(/[&<>"']/g, (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  /** Prénom/nom lisible : "NGO BASSANGUEN MARIE" -> "Ngo Bassanguen Marie" */
  function title(s) {
    return String(s || "").toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
  }

  /** Tous les numéros camerounais valides d'une cellule (ex. « 677…/699… »), au format 237XXXXXXXXX. */
  function phones(p) {
    const out = [];
    const norm1 = (d) => {
      if (d.startsWith("00237")) d = d.slice(2);
      if (d.length === 9 && d.startsWith("6")) d = "237" + d;
      return d.length === 12 && d.startsWith("2376") ? d : "";
    };
    const txt = String(p || "");
    for (const part of txt.split(/[\/;,|]|\s(?=(?:\+?237)?\s?6\d{2}\s?\d{2})/)) {
      const n = norm1(part.replace(/\D/g, ""));
      if (n) out.push(n);
    }
    if (!out.length) { // chiffres collés : on découpe
      let d = txt.replace(/\D/g, "");
      while (d.length >= 9) {
        const m = d.match(/^(?:00237|237)?(6\d{8})/);
        if (m) { out.push("237" + m[1]); d = d.slice(m[0].length); } else d = d.slice(1);
      }
    }
    return [...new Set(out)];
  }
  /** Premier numéro camerounais valide, au format 237XXXXXXXXX, ou "" si aucun. */
  function phone(p) { return phones(p)[0] || ""; }
  /** "237677607216" -> "677 60 72 16" */
  function phoneDisplay(p) {
    const d = phone(p);
    if (!d) return "";
    const l = d.slice(3);
    return `${l.slice(0, 3)} ${l.slice(3, 5)} ${l.slice(5, 7)} ${l.slice(7, 9)}`;
  }
  function waLink(p, text) {
    const d = phone(p);
    return d ? `https://wa.me/${d}?text=${encodeURIComponent(text)}` : "";
  }
  function smsLink(p, text) {
    const d = phone(p);
    return d ? `sms:+${d}?body=${encodeURIComponent(text)}` : "";
  }
  function telLink(p) {
    const d = phone(p);
    return d ? `tel:+${d}` : "";
  }

  function uid() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }
  /** Petit hachage (mode démo uniquement : les PIN ne sont jamais stockés en clair). */
  function hash(s) {
    let h = 5381;
    for (const c of String(s)) h = ((h << 5) + h + c.charCodeAt(0)) >>> 0;
    return h.toString(16);
  }
  function loadScript(src) {
    return new Promise((ok, ko) => {
      if (document.querySelector(`script[src="${src}"]`)) return ok();
      const s = document.createElement("script");
      s.src = src; s.onload = ok; s.onerror = () => { const e = new Error("Pas de connexion internet : une partie de l'appli n'a pas pu être chargée."); e.code = "unavailable"; ko(e); };
      document.head.appendChild(s);
    });
  }

  /**
   * Message d'erreur lisible pour un agent : jamais de code, de nom technique ni d'adresse.
   * Les messages déjà écrits pour l'utilisateur (phrase simple en français) sont gardés.
   */
  function messageErreur(e, defaut = "Une erreur s'est produite. Réessayez dans un instant.") {
    const code = String((e && e.code) || "");
    const msg = String((e && e.message) || (typeof e === "string" ? e : "") || "");
    const CODES = {
      "permission-denied": "Action refusée : votre compte n'a pas le droit de faire cela. Demandez à l'administrateur.",
      "unauthenticated": "Votre connexion a expiré. Reconnectez-vous.",
      "unavailable": "Pas de connexion internet. Réessayez quand le réseau revient.",
      "deadline-exceeded": "Le réseau est trop lent. Réessayez dans un instant.",
      "resource-exhausted": "La base est très sollicitée en ce moment. Réessayez dans quelques minutes.",
      "not-found": "Cette information n'existe plus. Rechargez la page.",
      "already-exists": "Cette information existe déjà.",
      "failed-precondition": "Action impossible pour le moment. Rechargez la page puis réessayez.",
      "aborted": "Action interrompue. Réessayez.",
      "cancelled": "Action annulée.",
      "invalid-argument": "Une information saisie n'est pas valable. Vérifiez la saisie."
    };
    const c = code.replace(/^(firestore|auth|messaging|storage)\//, "");
    if (CODES[c]) return CODES[c];
    if (/network|failed to fetch|offline|internet/i.test(msg + code)) return "Pas de connexion internet. Réessayez quand le réseau revient.";
    if (/quota|exceeded the quota/i.test(msg)) return "La mémoire du téléphone est pleine. Libérez de la place puis réessayez.";
    const technique = /firebase|firestore|error:|exception|undefined|null|\[object|typeerror|referenceerror|syntaxerror|rangeerror|https?:\/\/|\.js\b|\bat [\w.<>]+ \(|stack|is not a function|cannot read|unexpected token|json|\{|\}|=>|\bnan\b|missing or insufficient permissions|chargement impossible : /i;
    if (!msg || technique.test(msg) || msg.length > 220) return defaut;
    return msg;
  }

  return { messageErreur, todayISO, parseISO, addDays, diffDays, endOfMonth, fmtDate, fmtDateLong, fmtDateTime, relDay,
           money, toNumber, norm, esc, title, phone, phones, phoneDisplay, waLink, smsLink, telLink, uid, hash, loadScript };
})();
