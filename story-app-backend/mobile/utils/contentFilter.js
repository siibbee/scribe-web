/**
 * StoryFlow Otomatik Küfür ve Topluluk Kuralları Filtresi
 * Türkçe ve İngilizce küfür, hakaret ve nefret söylemi tespiti.
 */

// Doğrudan orijinal metinde aranan regex kalıpları
const STRICT_PROFANITY_PATTERNS = [
  // Türkçe Kökler
  /\b(a[\s.*_-]*m[\s.*_-]*k|a[\s.*_-]*q|a[\s.*_-]*m[\s.*_-]*q)\b/i,
  /\b(o[\s.*_-]*r[\s.*_-]*o[\s.*_-]*s[\s.*_-]*p[\s.*_-]*u)[\w]*/i,
  /\borospu[\w]*/i,
  /\bp[iıİ*]ç[\w]*/i,
  /\b(s[\s.*_-]*[iİ*][\s.*_-]*k)(?:[iıe][a-z0-9]*)?\b/i, // sik, sikik, sikerim, sikti, sikeyim (ancak sık/sıkıntı hariç)
  /\bsik(?:tir|ik|erim|eyim|tim|iş|eceğim|ici)[\w]*/i,
  /\byarr?ak[\w]*/i,
  /(^|[^a-zçğıİöşü0-9])(g[\s.*_-]*ö[\s.*_-]*t)(?:ten|ü|üm|ün|üne|ünü|e|ler|leri|veren|oğlanı|oğlan)?(?=$|[^a-zçğıİöşü0-9])/i,
  /\bamcık[\w]*/i,
  /\b(a[\s.*_-]*m[\s.*_-]*c[\s.*_-]*[iıİ*][\s.*_-]*k)\b/i,
  /\byavşak[\w]*/i,
  /\bpezevenk[\w]*/i,
  /\bkahpe[\w]*/i,
  /\bibne[\w]*/i,
  /\bgavat[\w]*/i,
  /\bpuşt[\w]*/i,
  /\bsürtük[\w]*/i,
  /\btaşak[\w]*/i,
  /\bdaşşak[\w]*/i,

  // İngilizce Kökler
  /\bfuck[\w]*/i,
  /\b(f[\s.*_-]*u[\s.*_-]*c[\s.*_-]*k)[\w]*/i,
  /\bbitch[\w]*/i,
  /\b(b[\s.*_-]*i[\s.*_-]*t[\s.*_-]*c[\s.*_-]*h)[\w]*/i,
  /\basshole[\w]*/i,
  /\bcunt[\w]*/i,
  /\bwhore[\w]*/i,
  /\bslut[\w]*/i,
  /\bdickhead[\w]*/i,
  /\bpussy[\w]*/i,
  /\bmotherfucker[\w]*/i,
  /\b(n[\s.*_-]*i[\s.*_-]*g[\s.*_-]*g[\s.*_-]*[e|a][\s.*_-]*r?)\b/i,
  /\bfaggot[\w]*/i,
];

// Temizleme harici özel alt metin araması (noktalı/boşluklu yazımları yakalamak için)
const COMPACT_KEYWORDS = [
  'orospu',
  'amcik',
  'yarrak',
  'pezevenk',
  'kahpe',
  'gavat',
  'surtuk',
  'siktir',
  'fuck',
  'bitch',
  'asshole',
  'motherfucker',
];

/**
 * Leetspeak ve boşluk temizleme
 */
function normalizeAndCompact(text) {
  if (!text) return '';
  return text
    .toLowerCase()
    .replace(/[0]/g, 'o')
    .replace(/[1!|]/g, 'i')
    .replace(/[3]/g, 'e')
    .replace(/[@]/g, 'a')
    .replace(/[$]/g, 's')
    .replace(/[+]/g, 't')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/[\s._\-*,]/g, '');
}

/**
 * Metinde küfür veya kural ihlali olup olmadığını denetler.
 * @param {string} text - Kontrol edilecek metin
 * @returns {{ isClean: boolean, detectedPattern?: string }}
 */
function checkProfanity(text) {
  if (!text || typeof text !== 'string') {
    return { isClean: true };
  }

  // 1. Orijinal metinde regex kontrolü
  for (const pattern of STRICT_PROFANITY_PATTERNS) {
    if (pattern.test(text)) {
      return { isClean: false, detectedPattern: pattern.toString() };
    }
  }

  // 2. Noktalama ve boşluklar arasına gizlenmiş kelimelerin tespiti (örn: o.r.o.s.p.u, f u c k)
  const compact = normalizeAndCompact(text);
  for (const kw of COMPACT_KEYWORDS) {
    if (compact.includes(kw)) {
      return { isClean: false, detectedPattern: kw };
    }
  }

  // Özel "a.m.k" ve "s.i.k" türevi kısa gizlemeler için kontrol
  if (/(^|[^a-z0-9])amk($|[^a-z0-9])|amq|a\.m\.k|a\*m\*k|s\*i\*k|s\.i\.k/i.test(text.toLowerCase())) {
    return { isClean: false, detectedPattern: 'amk/sik' };
  }

  return { isClean: true };
}

module.exports = {
  checkProfanity,
  normalizeAndCompact,
};
