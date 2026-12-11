const LEAGUES = [
  { id: "eng.1", name: "Англия · Премьер-лига" },
  { id: "esp.1", name: "Испания · Ла Лига" },
  { id: "ger.1", name: "Германия · Бундеслига" },
  { id: "ita.1", name: "Италия · Серия А" },
  { id: "fra.1", name: "Франция · Лига 1" },
  { id: "rus.1", name: "Россия · Премьер-лига (РПЛ)" },
  { id: "uefa.champions", name: "Лига чемпионов" },
  { id: "uefa.europa", name: "Лига Европы" },
  { id: "fifa.world", name: "Чемпионат мира" },
  { id: "uefa.euro", name: "Чемпионат Европы" },
  { id: "uefa.nations", name: "Лига наций УЕФА" }
];
const ESPN = "https://site.api.espn.com/apis/site/v2/sports/soccer";

// Russian football news feeds. Links are retained only for internal deduplication;
// Telegram posts intentionally contain no source URL.
const NEWS_FEEDS = [
  "https://www.championat.com/rss/news/football/",
  "https://www.sport-express.ru/services/materials/news/football/se/",
  "https://www.euro-football.ru/feed"
];
function decodeXml(value) {
  const namedEntities = {
    nbsp: " ", laquo: "«", raquo: "»", ndash: "–", mdash: "—",
    hellip: "…", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
    bull: "•", middot: "·", euro: "€", copy: "©", reg: "®",
    trade: "™", deg: "°", plusmn: "±", times: "×", divide: "÷",
    rsquor: "’", ldquor: "„", lsquor: "‚"
  };
  let text = String(value || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  // Decode repeatedly so double-escaped entities such as &amp;laquo; are handled too.
  for (let pass = 0; pass < 3; pass++) {
    const decoded = text
      .replace(/&#x([0-9a-f]+);/gi, (_, n) => {
        const code = parseInt(n, 16);
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "�";
      })
      .replace(/&#(\\d+);/g, (_, n) => {
        const code = Number(n);
        return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "�";
      })
      .replace(/&([a-z][a-z0-9]+);/gi, (match, name) =>
        Object.prototype.hasOwnProperty.call(namedEntities, name.toLowerCase())
          ? namedEntities[name.toLowerCase()] : match)
      .replace(/&amp;/gi, "&")
      .replace(/&quot;/gi, '"')
      .replace(/&apos;/gi, "'")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">");
    if (decoded === text) break;
    text = decoded;
  }
  return text;
}
function cleanNewsText(value) {
  return decodeXml(value).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}
function imageUrlQuality(url) {
  const value = String(url || "").toLowerCase();
  let score = 0;
  if (/(?:w|width|resize|size)[=_/-]?(?:1200|1600|1920|2048)/.test(value)) score += 30;
  if (/(?:thumb|thumbnail|small|preview|mini|avatar|150x|300x|320x)/.test(value)) score -= 35;
  if (/(?:large|original|full|master|hd)/.test(value)) score += 15;
  return score;
}
function parseSrcset(value) {
  return String(value || "").split(",").map(entry => {
    const parts = entry.trim().split(/\s+/);
    const descriptor = parts[1] || "";
    const amount = Number.parseFloat(descriptor);
    return { url: parts[0], score: Number.isFinite(amount) ? amount : 0 };
  }).filter(x => /^https?:\/\//i.test(x.url)).sort((a, b) => b.score - a.score).map(x => x.url);
}
function parseNewsFeed(xml) {
  const items = [];
  const matches = String(xml || "").match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi) || [];
  for (const raw of matches) {
    const field = name => {
      const match = raw.match(new RegExp("<" + name + "(?:\\s[^>]*)?>([\\s\\S]*?)<\\/" + name + ">", "i"));
      return match ? decodeXml(match[1]) : "";
    };
    const title = cleanNewsText(field("title"));
    const rawDescription = field("description");
    const rawContent = field("content:encoded");
    const description = cleanNewsText(rawContent).length > cleanNewsText(rawDescription).length
      ? cleanNewsText(rawContent) : cleanNewsText(rawDescription);
    const link = cleanNewsText(field("link"));
    const guid = cleanNewsText(field("guid")) || link || title;
    const date = Date.parse(field("pubDate") || field("dc:date") || "");
    const imageCandidates = [];
    const addImage = (value, priority = 0) => {
      let url = decodeXml(value || "").trim().replace(/^\/\//, "https://");
      if (url.startsWith("http://")) url = "https://" + url.slice(7);
      if (!/^https:\/\//i.test(url) || /\.svg(?:[?#]|$)/i.test(url)) return;
      if (!imageCandidates.some(x => x.url === url)) imageCandidates.push({ url, priority });
    };
    for (const tag of ["media:content", "media:thumbnail", "enclosure"]) {
      const re = new RegExp("<" + tag + "\\b([^>]*)>", "gi");
      let match;
      while ((match = re.exec(raw))) {
        const attrs = match[1];
        const urlMatch = attrs.match(/\burl\s*=\s*["']([^"']+)["']/i);
        const typeMatch = attrs.match(/\btype\s*=\s*["']([^"']+)["']/i);
        const width = Number((attrs.match(/\bwidth\s*=\s*["']?(\d+)/i) || [])[1] || 0);
        const height = Number((attrs.match(/\bheight\s*=\s*["']?(\d+)/i) || [])[1] || 0);
        if (urlMatch && (!typeMatch || /^image\//i.test(typeMatch[1]) || tag !== "enclosure")) {
          addImage(urlMatch[1], (width * height ? Math.min(40, width * height / 30000) : 0) + imageUrlQuality(urlMatch[1]));
        }
      }
    }
    const html = decodeXml(rawDescription + " " + rawContent);
    const imgMatches = html.match(/<img\b[^>]*>/gi) || [];
    for (const img of imgMatches) {
      const srcset = img.match(/\bsrcset\s*=\s*["']([^"']+)["']/i);
      if (srcset) parseSrcset(srcset[1]).forEach((url, index) => addImage(url, 20 - index));
      const src = img.match(/\b(?:src|data-src|data-original)\s*=\s*["']([^"']+)["']/i);
      if (src) addImage(src[1], 0);
    }
    imageCandidates.sort((x, y) => y.priority - x.priority);
    const imageUrls = imageCandidates.map(x => x.url);
    if (title && guid) items.push({ title, description, guid, link, imageUrl: imageUrls[0] || "", imageUrls, publishedAt: Number.isFinite(date) ? date : Date.now() });
  }
  return items;
}
function isFootballNews(item, articleText = "") {
  const text = (String(item && item.title || "") + " " +
    String(item && item.description || "") + " " + String(articleText || "")).toLowerCase();

  // Reject hockey explicitly before checking generic sports vocabulary:
  // "match", "club", "player" and "championship" also occur in hockey coverage.
  const hockeyTerms = /хокке\w*|кхл|вхл|мхл|нхл|\bnhl\b|\bkhl\b|шайб\w*|буллит\w*|силов\w*\s+при[её]м\w*|хоккейной\s+лиги|\bpower play\b|\bfaceoff\b/i;
  if (hockeyTerms.test(text)) return false;

  return /футбол|футбольн|soccer|\bfootball\b|\bфк\b|\bfc\b|\bгол\b|\bголы\b|\bматч\b|\bматча\b|\bматчей\b|\bклуб\b|\bкоманд\b|\bигрок\b|\bтренер\b|сборн\w*|чемпионат|премьер-лиг|лига чемпионов|лига европ|кубок|трансфер|нападающ|защитник|полузащитник|вратар|пенальти|еврокуб/i.test(text);
}
// Editorial priority: roughly two thirds of posts from England, Spain and the
// Champions League; the remaining slot is reserved for other football leagues.
// Club aliases help classify stories that do not name the competition explicitly.
function footballNewsPriority(item) {
  const text = (String(item && item.title || "") + " " +
    String(item && item.description || "")).toLowerCase();
  const priorityTerms = /чемпионат\s+мира|кубок\s+мира|world\s+cup|fifa\s+world\s+cup|чемпионат\s+европы|евро-?20\d{2}|uefa\s+euro|european\s+championship|лига\s+наций|nations\s+league|англи[яи]|премьер-лиг[аеы]\s*англ|ла\s*лиг[аеы]|испанск\w*\s+чемпионат|лига\s+чемпионов|champions\s+league|premier\s+league|la\s+liga|манчестер\s+сити|манчестер\s+юнайтед|манчестер\s+ютд|ливерпул\w*|арсенал\w*|челси|тоттенхэм|ньюкасл|астон\s+вилл|реал\s+мадрид|барселон\w*|атлетико\s+мадрид|жирон\w*|севиль\w*|бильбао|реал\s+сосьедад|бетис|вильярреал|валенси\w*|осасун\w*|эспаньол/i;
  return priorityTerms.test(text) ? 0 : 1;
}

function footballNewsHashtags(item, summary) {
  const sourceText = String(item && item.title || "") + " " +
    String(item && item.description || "") + " " + String(summary || "");
  const text = sourceText.toLowerCase();
  const tags = [];
  const add = (pattern, tag) => {
    if (pattern.test(text) && !tags.includes(tag) && tags.length < 8) tags.push(tag);
  };

  // Extract adjacent name tokens with a sliding window. This deliberately checks
  // overlapping pairs, so a role word before a person's name cannot hide the name.
  const excludedNameWords = new Set([
    "бывший", "бывшая", "главный", "главная", "тренер", "футболист", "полузащитник",
    "нападающий", "защитник", "вратарь", "игрок", "эксперт", "корреспондент",
    "сетевого", "издания", "россии", "российский", "английский", "испанский",
    "премьер", "лига", "чемпионат", "кубок", "матч", "сезон", "команда", "команды",
    "клуб", "футбольный", "спортивный", "сборная", "директор", "президент",
    "менеджер", "капитан", "нападающего", "полузащитника", "защитника"
  ]);
  const nameTokens = sourceText.match(/[А-ЯЁA-Z][а-яёa-z-]{2,}/g) || [];
  const seenPeople = new Set();
  for (let i = 0; i + 1 < nameTokens.length && tags.length < 8; i++) {
    const first = nameTokens[i];
    const last = nameTokens[i + 1];
    if (excludedNameWords.has(first.toLowerCase()) || excludedNameWords.has(last.toLowerCase())) continue;
    // Avoid turning sentence starts and generic capitalized phrases into person tags.
    if (!/^[А-ЯЁ][а-яё-]+$/.test(first) || !/^[А-ЯЁ][а-яё-]+$/.test(last)) continue;
    const hashtag = "#" + first.replace(/[^А-ЯЁа-яёA-Za-z0-9]/g, "") +
      last.replace(/[^А-ЯЁа-яёA-Za-z0-9]/g, "");
    if (hashtag.length < 6 || seenPeople.has(hashtag.toLowerCase())) continue;
    seenPeople.add(hashtag.toLowerCase());
    tags.push(hashtag);
  }

  // Club aliases, including one-word club names, are detected independently of people.
  add(/зенит[а-я]*/i, "#Зенит");
  add(/балтик[а-я]*/i, "#Балтика");
  add(/ростов[а-я]*/i, "#Ростов");
  add(/ковентри|coventry/i, "#Ковентри");
  add(/бавари[яюи]|bayern\s+munich|fc\s+bayern/i, "#Бавария");
  add(/манчестер\s+сити|manchester\s+city/i, "#МанчестерСити");
  add(/манчестер\s+юнайтед|манчестер\s+юн\w*|manchester\s+united/i, "#МанчестерЮнайтед");
  add(/реал\s+мадрид|real\s+madrid/i, "#РеалМадрид");
  add(/барселон\w*|barcelona/i, "#Барселона");
  add(/ливерпул\w*|liverpool/i, "#Ливерпуль");
  add(/арсенал\w*|arsenal/i, "#Арсенал");
  add(/челси|chelsea/i, "#Челси");
  add(/тоттенхэм|тоттенхем|tottenham/i, "#Тоттенхэм");
  add(/ньюкасл|newcastle/i, "#Ньюкасл");
  add(/лестер|leicester/i, "#Лестер");
  add(/эвертон|everton/i, "#Эвертон");

  add(/рпл|российск\w*\s+премьер-лиг/i, "#РПЛ");
  add(/золот\w*\s+мяч|ballon\s+d.?or/i, "#ЗолотойМяч");
  add(/лига\s+чемпионов|champions\s+league/i, "#ЛигаЧемпионов");
  add(/лига\s+европы|europa\s+league/i, "#ЛигаЕвропы");
  add(/чемпионат\s+мира|кубок\s+мира|world\s+cup/i, "#ЧемпионатМира");
  add(/премьер-лиг[аеы]\s*англ|англи[яи]|premier\s+league/i, "#АПЛ");
  add(/ла\s*лиг[аеы]|испанск\w*\s+чемпионат|la\s+liga/i, "#ЛаЛига");
  add(/бундеслиг|bundesliga/i, "#Бундеслига");
  add(/серия\s+а|serie\s+a/i, "#СерияА");
  add(/трансфер\w*|переход\w*|подписал\w*\s+контракт/i, "#Трансферы");

  return tags.join(" ");
}
function newsDayKey(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Moscow", year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}
function newsSummary(description, title) {
  let text = description.replace(/https?:\/\/\S+/g, "").trim();
  if (!text || text.toLowerCase() === title.toLowerCase()) return "";
  text = text.replace(/^(читать далее|подробнее)\s*/i, "");
  const sentences = text.split(/(?<=[.!?])\s+/).filter(Boolean);
  return (sentences.slice(0, 2).join(" ") || text).slice(0, 420).trim();
}
function htmlNewsText(html) {
  return decodeXml(String(html || "")
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<(?:br|\/p|\/div|\/li|\/h[1-6]|\/section|\/article)>/gi, "\n")
    .replace(/<[^>]*>/g, " "))
    .replace(/&nbsp;/gi, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .replace(/\s+/g, " ")
    .trim();
}
function articleBodyFromHtml(html) {
  const scripts = html.match(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi) || [];
  const structured = [];
  const collect = value => {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) { value.forEach(collect); return; }
    if (typeof value.articleBody === "string") structured.push(value.articleBody);
    if (value["@graph"]) collect(value["@graph"]);
    if (value.mainEntity) collect(value.mainEntity);
    if (value.mainEntityOfPage) collect(value.mainEntityOfPage);
  };
  for (const script of scripts) {
    const raw = script.replace(/^<script\b[^>]*>/i, "").replace(/<\/script>$/i, "");
    try { collect(JSON.parse(raw)); } catch (_) {}
  }
  const candidates = structured.map(htmlNewsText).filter(text => text.length >= 300);
  if (candidates.length) return candidates.sort((a, b) => b.length - a.length)[0];

  const blocks = [];
  const containers = html.match(/<(?:article|main)\b[^>]*>[\s\S]*?<\/(?:article|main)>/gi) || [];
  for (const container of containers) {
    const paragraphs = container.match(/<p\b[^>]*>[\s\S]*?<\/p>/gi) || [];
    const text = paragraphs.map(htmlNewsText).filter(x => x.length > 45).join(" ");
    if (text.length > 0) blocks.push(text);
  }

  // Some publishers put article text in layout-specific divs rather than semantic containers.
  const pageParagraphs = html.match(/<p\b[^>]*>[\s\S]*?<\/p>/gi) || [];
  const pageText = [...new Set(pageParagraphs
    .map(htmlNewsText)
    .filter(x => x.length > 55)
    .filter(x => !/^(подписаться|читайте также|читайте нас|реклама|все новости|похожие новости|©|источник:)/i.test(x)))].join(" ");
  if (pageText.length > 0) blocks.push(pageText);

  // Try article-specific div containers used by publishers without semantic article tags.
  const articleDivs = html.match(/<div\b[^>]*class=["'][^"']*(?:article|story|content|material|text)[^"']*["'][^>]*>[\s\S]*?<\/div>/gi) || [];
  for (const container of articleDivs) {
    const paragraphs = container.match(/<p\b[^>]*>[\s\S]*?<\/p>/gi) || [];
    const text = [...new Set(paragraphs.map(htmlNewsText).filter(x => x.length > 55))].join(" ");
    if (text.length > 0) blocks.push(text);
  }

  return blocks.sort((a, b) => b.length - a.length)[0] || "";
}
function summarizeArticleText(value) {
  // Accept only a substantial extracted article body; never relabel a short RSS teaser as a full article.
  const text = String(value || "").replace(/\s+/g, " ").trim();
  const sentences = text.match(/[^.!?]+[.!?]+(?:["»”)]*)/g) || [];
  const useful = sentences.map(x => x.trim()).filter(x => x.length > 35);
  if (text.length < 350 || useful.length < 3) return "";
  return text;
}
function summarizeRssFallback(value, title) {
  const text = String(value || "").replace(/https?:\/\/\S+/g, "").replace(/\s+/g, " ").trim();
  if (text.length < 90 || text.toLowerCase() === String(title || "").toLowerCase()) return "";
  const sentences = (text.match(/[^.!?]+[.!?]+(?:["»”)]*)/g) || [])
    .map(x => x.trim()).filter(x => x.length >= 35);
  // RSS feeds often provide concise editorial teasers instead of full article text.
  // Publish a sufficiently informative teaser rather than dropping every fresh item.
  const summary = (sentences.length ? sentences.slice(0, 3).join(" ") : text).slice(0, 420).trim();
  return summary.length >= 90 ? summary : "";
}
async function extractNewsArticle(item) {
  const rssImages = [...(item.imageUrls || []), item.imageUrl].filter(Boolean);
  if (!item.link || !/^https:\/\//i.test(item.link)) return { summary: "", imageUrls: [...new Set(rssImages)] };
  try {
    const response = await fetch(item.link, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; FootballLive/1.0)", "Accept": "text/html,application/xhtml+xml" },
      redirect: "follow", signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) return { summary: "", imageUrls: [...new Set(rssImages)] };
    const html = (await response.text()).slice(0, 1800000);
    const highQuality = [];
    const addPageImage = (value, priority) => {
      try {
        const url = new URL(decodeXml(value), response.url || item.link).href;
        if (/^https:\/\//i.test(url) && !/\.svg(?:[?#]|$)/i.test(url) && !highQuality.some(x => x.url === url)) {
          highQuality.push({ url, priority: priority + imageUrlQuality(url) });
        }
      } catch (_) {}
    };
    const tags = html.match(/<meta\b[^>]*>/gi) || [];
    for (const tag of tags) {
      const property = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i);
      const content = tag.match(/\bcontent\s*=\s*["']([^"']+)["']/i);
      if (!property || !content) continue;
      if (/^(og:image|og:image:url)$/i.test(property[1])) addPageImage(content[1], 100);
      else if (/^twitter:image(?::src)?$/i.test(property[1])) addPageImage(content[1], 85);
    }
    const linkTags = html.match(/<link\b[^>]*>/gi) || [];
    for (const tag of linkTags) {
      if (!/\brel\s*=\s*["'][^"']*image_src/i.test(tag)) continue;
      const href = tag.match(/\bhref\s*=\s*["']([^"']+)["']/i);
      if (href) addPageImage(href[1], 80);
    }
    const imgTags = html.match(/<img\b[^>]*>/gi) || [];
    for (const tag of imgTags) {
      const srcset = tag.match(/\bsrcset\s*=\s*["']([^"']+)["']/i);
      if (srcset) parseSrcset(srcset[1]).forEach((url, index) => addPageImage(url, 70 - index));
      const src = tag.match(/\b(?:data-src|data-original|src)\s*=\s*["']([^"']+)["']/i);
      if (src) addPageImage(src[1], 5);
    }
    highQuality.sort((x, y) => y.priority - x.priority);
    const imageUrls = [...new Set([...highQuality.map(x => x.url), ...rssImages])].slice(0, 12);
    const articleText = articleBodyFromHtml(html);
    return { summary: summarizeArticleText(articleText), imageUrls };
  } catch (error) {
    console.error("Could not extract full football article", item.guid, error);
    return { summary: "", imageUrls: [...new Set(rssImages)] };
  }
}
async function diagnoseFootballNews(env) {
  const feeds = [];
  const cutoff = Date.now() - 36 * 60 * 60 * 1000;
  for (const url of NEWS_FEEDS) {
    const report = { url, ok: false, httpStatus: null, bytes: 0, items: 0, recent: 0, usableRssBodies: 0, samples: [], error: null };
    try {
      const response = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; FootballLive/1.0)", "Accept": "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8" }
      });
      report.httpStatus = response.status;
      if (!response.ok) throw new Error("RSS HTTP " + response.status);
      const xml = await response.text();
      report.bytes = xml.length;
      const items = parseNewsFeed(xml);
      report.items = items.length;
      report.recent = items.filter(item => item.publishedAt <= Date.now() + 5 * 60 * 1000 && item.publishedAt >= cutoff).length;
      report.usableRssBodies = items.filter(item => summarizeRssFallback(item.description, item.title)).length;
      report.samples = items.slice(0, 5).map(item => ({
        title: item.title,
        ageHours: Math.round((Date.now() - item.publishedAt) / 360000) / 10,
        descriptionChars: item.description.length,
        hasImage: !!item.imageUrl,
        hasLink: !!item.link
      }));
      report.ok = true;
    } catch (error) {
      report.error = error.message;
    }
    feeds.push(report);
  }
  let db = { latestPublishedAt: null, todayCount: 0 };
  let selection = { recent: 0, unique: 0, usableSummary: 0, football: 0, notPublished: 0, samples: [] };
  try {
    const latest = await env.DB.prepare("SELECT published_at FROM news_posts ORDER BY published_at DESC LIMIT 1").first();
    const count = await env.DB.prepare("SELECT COUNT(*) AS total FROM news_posts WHERE day_key = ?").bind(newsDayKey()).first();
    db = { latestPublishedAt: latest && latest.published_at || null, todayCount: Number(count && count.total || 0) };
    const collected = [];
    for (const feed of NEWS_FEEDS) {
      const response = await fetch(feed, { headers: { "User-Agent": "FootballLive/0.1", "Accept": "application/rss+xml, application/xml, text/xml" } });
      if (response.ok) collected.push(...parseNewsFeed(await response.text()));
    }
    const seen = new Set();
    const candidates = collected
      .filter(item => item.publishedAt <= Date.now() + 5 * 60 * 1000 && item.publishedAt >= cutoff)
      .sort((a, b) => b.publishedAt - a.publishedAt)
      .filter(item => {
        const key = item.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    selection.recent = collected.filter(item => item.publishedAt <= Date.now() + 5 * 60 * 1000 && item.publishedAt >= cutoff).length;
    selection.unique = candidates.length;
    for (const item of candidates) {
      const summary = summarizeRssFallback(item.description, item.title);
      const football = isFootballNews(item, summary);
      const exists = await env.DB.prepare("SELECT news_key FROM news_posts WHERE news_key = ?").bind(item.guid).first();
      if (summary) selection.usableSummary++;
      if (football) selection.football++;
      if (!exists) selection.notPublished++;
      if (selection.samples.length < 12) selection.samples.push({
        title: item.title,
        ageHours: Math.round((Date.now() - item.publishedAt) / 360000) / 10,
        rssChars: item.description.length,
        summaryChars: summary.length,
        football,
        alreadyPublished: !!exists,
        priority: footballNewsPriority(item)
      });
    }
  } catch (error) {
    selection.error = error.message;
  }
  return {
    checkedAt: new Date().toISOString(),
    policy: { dailyLimit: 25, requirePhoto: true, requireFullArticle: true, maxAgeHours: 36, minimumIntervalMinutes: 15 },
    feeds, db, selection
  };
}
function buildSinglePostCaption(title, articleText, hashtags) {
  const cleanTitle = String(title || "").replace(/\s+/g, " ").trim();
  const cleanBody = String(articleText || "").replace(/\s+/g, " ").trim();
  const footer = '<i><a href="https://t.me/LiveScoreFB">PRO Футбол</a></i>';
  const safeTitle = cleanTitle.slice(0, 180);
  const titleHtml = "<b>" + escapeHtml(safeTitle) + "</b>";
  const tagsHtml = escapeHtml(hashtags || "");
  const sentences = cleanBody.match(/[^.!?]+[.!?]+(?:["»”)]*)|[^.!?]+$/g) || [cleanBody];
  const chosen = [];
  for (const sentence of sentences) {
    const candidate = [...chosen, sentence.trim()].filter(Boolean).join(" ");
    const caption = [titleHtml, "", escapeHtml(candidate), "", tagsHtml, "", footer].join("\n");
    if (caption.length > 1000) break;
    chosen.push(sentence.trim());
  }
  let body = chosen.join(" ");
  if (!body) {
    const fixed = [titleHtml, "", "", tagsHtml, "", footer].join("\n");
    const room = Math.max(0, 1000 - fixed.length - 3);
    body = cleanBody.slice(0, room).trim();
  } else if (body.length < cleanBody.length) {
    body = body.replace(/[\s.,;:!?-]+$/, "") + "…";
  }
  let caption = [titleHtml, "", escapeHtml(body), "", tagsHtml, "", footer].join("\n");
  while (caption.length > 1024 && body.length) {
    body = body.slice(0, Math.max(0, body.length - (caption.length - 1000))).trimEnd();
    caption = [titleHtml, "", escapeHtml(body), "", tagsHtml, "", footer].join("\n");
  }
  if (caption.length > 1024) throw new Error("Telegram caption exceeds 1024 characters");
  return caption;
}
async function publishFootballNews(env) {
  // Quiet hours are Moscow time: do not publish from 02:00 inclusive to 07:00 exclusive.
  const moscowHour = Number(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Moscow", hour: "2-digit", hourCycle: "h23"
  }).format(new Date()));
  if (moscowHour >= 2 && moscowHour < 7) {
    return { published: 0, reason: "quiet_hours_moscow_02_07" };
  }

  const latest = await env.DB.prepare("SELECT published_at FROM news_posts ORDER BY published_at DESC LIMIT 1").first();
  if (latest && Date.now() - Date.parse(latest.published_at) < 15 * 60 * 1000) {
    return { published: 0, reason: "minimum_news_interval" };
  }
  const today = newsDayKey();
  const count = await env.DB.prepare("SELECT COUNT(*) AS total FROM news_posts WHERE day_key = ?").bind(today).first();
  let remaining = Math.max(0, 25 - Number(count && count.total || 0));
  if (!remaining) return { published: 0, reason: "daily_limit" };

  const collected = [];
  for (const url of NEWS_FEEDS) {
    try {
      const response = await fetch(url, { headers: { "User-Agent": "FootballLive/0.1", "Accept": "application/rss+xml, application/xml, text/xml" }, signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error("RSS HTTP " + response.status);
      const xml = await response.text();
      collected.push(...parseNewsFeed(xml));
    } catch (error) {
      console.error("Football news feed failed", url, error);
    }
  }

  const cutoff = Date.now() - 36 * 60 * 60 * 1000;
  const seenTitles = new Set();
  console.log("Football news RSS items collected", collected.length);
  const candidates = collected
    .filter(item => item.publishedAt <= Date.now() + 5 * 60 * 1000 && item.publishedAt >= cutoff)
    .sort((a, b) => b.publishedAt - a.publishedAt)
    .filter(item => {
      const titleKey = item.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
      if (seenTitles.has(titleKey)) return false;
      seenTitles.add(titleKey);
      return true;
    });

  // Two priority posts (England, Spain, Champions League) for every one
  // post from other leagues. Fall back if the preferred group has no valid story.
  const prioritySlot = (Number(count && count.total || 0) + 1) % 3 !== 0;
  const preferredCandidates = candidates.filter(item => footballNewsPriority(item) === (prioritySlot ? 0 : 1));
  const fallbackCandidates = candidates.filter(item => footballNewsPriority(item) !== (prioritySlot ? 0 : 1));
  const orderedCandidates = [...preferredCandidates, ...fallbackCandidates];

  let published = 0;
  for (const item of orderedCandidates) {
    if (published >= 1) break; // Never publish more than one news item in a polling window; 15-minute minimum between posts.
    const exists = await env.DB.prepare("SELECT news_key FROM news_posts WHERE news_key = ?").bind(item.guid).first();
    if (exists) continue;
    // Always try to extract the actual article first. Short RSS teasers are not full news.
    let article = await extractNewsArticle(item);
    let summary = article.summary || "";
    // RSS is an acceptable fallback only when it contains a genuinely substantial body.
    if (!summary && (item.description || "").length >= 700) {
      const rssText = String(item.description).replace(/\s+/g, " ").trim();
      const rssSentences = rssText.match(/[^.!?]+[.!?]+(?:["»”)]*)/g) || [];
      if (rssSentences.length >= 4) summary = rssText;
    }
    if (!isFootballNews(item, summary)) {
      console.log("Skipping non-football news item", item.guid);
      continue;
    }
    if (!summary) {
      console.log("Skipping incomplete article; full text could not be extracted", JSON.stringify({ guid: item.guid, title: item.title, rssChars: (item.description || "").length, publishedAt: item.publishedAt }));
      continue;
    }
    const caption = buildSinglePostCaption(item.title, summary, footballNewsHashtags(item, summary));
    let messageId;
    const imageUrls = article.imageUrls || [];
    let photoSent = false;
    // One news item is exactly one Telegram post: photo plus a compact article caption.
    for (const imageUrl of imageUrls) {
      try {
        messageId = await telegramPhoto(env, imageUrl, caption);
        photoSent = true;
        console.log("Football news photo and full caption published", { guid: item.guid, imageHost: new URL(imageUrl).hostname, captionChars: caption.length });
        break;
      } catch (photoError) {
        console.error("Football news image candidate failed", { guid: item.guid, imageUrl, error: photoError.message });
      }
    }
    if (!photoSent) {
      console.error("Skipping news item: no usable photo could be published", { guid: item.guid, candidates: imageUrls.length, captionChars: caption.length });
      continue;
    }
    await env.DB.prepare(
      "INSERT OR IGNORE INTO news_posts (news_key, title, day_key, message_id, published_at) VALUES (?, ?, ?, ?, ?)"
    ).bind(item.guid, item.title, today, messageId, new Date().toISOString()).run();
    published++;
  }
  return { published, available: candidates.length };
}

// Manual schedule publication trigger.
const json = (data, status = 200) => new Response(JSON.stringify(data, null, 2), { status, headers: { "content-type": "application/json; charset=utf-8" } });
async function getJson(url) {
  const r = await fetch(url, { headers: { "User-Agent": "FootballLive/0.1" }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error("Source HTTP " + r.status + ": " + url);
  return r.json();
}
const teamName = c => c && c.team && (c.team.displayName || c.team.name) || "Команда";
const scoreOf = c => Number.isFinite(Number(c && c.score)) ? Number(c.score) : 0;
const statusOf = e => e && e.status && e.status.type && (e.status.type.detail || e.status.type.shortDetail || e.status.type.name) || "Неизвестно";
// Accept only events whose ESPN UID belongs to the exact requested league.
function isExpectedLeagueEvent(event, board) {
  const leagueId = board && board.leagues && board.leagues[0] && board.leagues[0].id;
  return !!(leagueId && event && typeof event.uid === "string" && event.uid.includes("~l:" + leagueId + "~"));
}
const minuteOf = p => { const raw = p && (p.clock && (typeof p.clock === "string" ? p.clock : p.clock.displayValue || p.clock.value) || p.displayClock || p.minute); return raw ? String(raw).replace(/:00$/, "").replace(/\u0027$/, "") : ""; };
function goalPlays(summary, competition) {
  const isConfirmedGoal = play => {
    if (!play || play.shootout === true) return false;
    const type = play.type;
    const typeText = typeof type === "string" ? type :
      type && [type.text, type.name, type.type, type.slug].filter(Boolean).join(" ");
    const text = [
      typeText, play.text, play.shortText, play.short_text,
      play.alternativeText, play.alternative_text,
      play.scoringType && (play.scoringType.text || play.scoringType.name)
    ].filter(Boolean).join(" ").toLowerCase();
    const isGoalLabel = /\bgoal\b|own goal|penalty scored|penalty goal|гол|автогол|забитый пенальти/i.test(text);
    return play.scoringPlay === true && isGoalLabel;
  };

  const keyEvents = summary && Array.isArray(summary.keyEvents) ? summary.keyEvents : [];
  const fromKeyEvents = keyEvents.filter(isConfirmedGoal);
  if (fromKeyEvents.length) return fromKeyEvents;

  const details = competition && Array.isArray(competition.details) ? competition.details : [];
  const fromDetails = details.filter(isConfirmedGoal);
  if (fromDetails.length) return fromDetails;

  const competitions = summary && summary.header && Array.isArray(summary.header.competitions)
    ? summary.header.competitions : [];
  for (const item of competitions) {
    const found = (Array.isArray(item.details) ? item.details : []).filter(isConfirmedGoal);
    if (found.length) return found;
  }

  const commentary = summary && Array.isArray(summary.commentary) ? summary.commentary : [];
  return commentary.filter(item => {
    if (!item || item.scoringPlay !== true) return false;
    return isConfirmedGoal({
      ...item,
      type: item.playType || item.play_type || item.type,
      text: item.playText || item.play_text || item.text,
      shortText: item.playShortText || item.play_short_text || item.shortText
    });
  });
}
function lineupFor(summary, competitor) {
  const sources = [
    ...(Array.isArray(summary && summary.rosters) ? summary.rosters : []),
    ...(Array.isArray(summary && summary.lineups) ? summary.lineups : [])
  ];
  const teamId = String(competitor && competitor.id || "");
  const entry = sources.find(item => {
    const id = item && (item.team && item.team.id || item.teamId || item.team && item.team.uid);
    return id != null && String(id) === teamId;
  });
  if (!entry) return [];
  const players = entry.roster || entry.players || entry.athletes || [];
  if (!Array.isArray(players)) return [];
  return players.filter(player => player && (player.starter === true || player.starter === "true" || player.isStarter === true))
    .map(player => ({
      name: player.athlete && (player.athlete.displayName || player.athlete.fullName || player.athlete.name) ||
        player.displayName || player.fullName || player.name || "",
      position: player.position && (player.position.abbreviation || player.position.name || player.position.displayName) || player.positionName || ""
    }))
    .filter(player => player.name)
    .slice(0, 11);
}
function lineupBlock(team, players) {
  if (players.length !== 11) return "";
  const groups = [
    { label: "Вратарь", test: p => /^(gk|g|goalkeeper)$/i.test(p.position) || /goalkeeper|вратар/i.test(p.position) },
    { label: "Защита", test: p => /^(d|df|def)$/i.test(p.position) || /defend/i.test(p.position) },
    { label: "Полузащита", test: p => /^(m|mf|mid)$/i.test(p.position) || /midfield/i.test(p.position) },
    { label: "Атака", test: p => /^(f|fw|fw?d|att)$/i.test(p.position) || /forward|striker|attack/i.test(p.position) }
  ];
  const assigned = new Set();
  const lines = ["<b>" + escapeHtml(team).toUpperCase() + "</b>"];
  for (const group of groups) {
    const names = players.filter(p => !assigned.has(p) && group.test(p));
    if (names.length) {
      names.forEach(p => assigned.add(p));
      lines.push(group.label + ": " + names.map(p => escapeHtml(p.name)).join(", "));
    }
  }
  const remaining = players.filter(p => !assigned.has(p));
  if (remaining.length) lines.push("Другие позиции: " + remaining.map(p => escapeHtml(p.name)).join(", "));
  return lines.join("\n");
}
function scorerOf(p) {
  const participant = p && p.participants && p.participants[0];
  const a = participant && participant.athlete;
  const involved = p && p.athletesInvolved && p.athletesInvolved[0];
  return a && (a.displayName || a.fullName || a.name) ||
    involved && (involved.displayName || involved.fullName || involved.name || involved.shortName) ||
    p && p.athlete && (p.athlete.displayName || p.athlete.fullName) ||
    p && p.player && p.player.displayName ||
    "Автор гола не указан";
}
function goalTeamId(play, home, away) {
  const team = play && (play.team || (play.participants && play.participants[0] && play.participants[0].team));
  const raw = play && (play.teamId || (play.team && play.team.id)) || (team && team.id);
  if (raw != null && String(raw) === String(home.id)) return "home";
  if (raw != null && String(raw) === String(away.id)) return "away";
  if (play && play.homeAway === "home") return "home";
  if (play && play.homeAway === "away") return "away";
  return "";
}
function goalKey(id, play, home, away) {
  const minute = minuteOf(play).replace(/[^0-9+]/g, "") || "unknown";
  const side = goalTeamId(play, home, away) || "unknown";
  const seq = play && (play.sequenceNumber || play.sequence || play.period && play.period.number);
  // Do not include scorer or array index: ESPN can enrich/reorder the same event after first publication.
  return id + ":goal:" + minute + ":" + side + (seq != null ? ":" + String(seq) : "");
}
function goalScoreAt(goals, index, home, away) {
  let homeScore = 0, awayScore = 0;
  for (let i = 0; i <= index; i++) {
    const side = goalTeamId(goals[i], home, away);
    const value = Number(goals[i] && goals[i].scoreValue);
    const increment = Number.isFinite(value) && value > 0 ? Math.min(value, 2) : 1;
    if (side === "home") homeScore += increment;
    else if (side === "away") awayScore += increment;
  }
  return { homeScore, awayScore };
}

function competitionLabel(name) {
  const icons = {
    "Англия · Премьер-лига": "🇬🇧",
    "Испания · Ла Лига": "🇪🇸",
    "Германия · Бундеслига": "🇩🇪",
    "Италия · Серия А": "🇮🇹",
    "Франция · Лига 1": "🇫🇷",
    "Лига чемпионов": "🏆",
    "Лига Европы": "🏆",
    "Чемпионат мира": "🌍",
    "Чемпионат Европы": "🇪🇺",
    "Лига наций УЕФА": "🏆"
  };
  return (icons[name] || "🏆") + " <b>" + escapeHtml(name) + "</b>";
}
function teamLabel(name) {
  return "<b>" + escapeHtml(name) + "</b>";
}
function matchHashtag(home, away) {
  const clean = value => String(value || "").replace(/[^\p{L}\p{N}_]/gu, "");
  return "#" + clean(home) + clean(away);
}
function leagueHashtag(name) {
  const tags = {
    "Англия · Премьер-лига": "#PremierLeague",
    "Испания · Ла Лига": "#LaLiga",
    "Германия · Бундеслига": "#Bundesliga",
    "Италия · Серия А": "#SerieA",
    "Франция · Лига 1": "#Ligue1",
    "Лига чемпионов": "#ChampionsLeague",
    "Лига Европы": "#EuropaLeague",
    "Чемпионат мира": "#WorldCup",
    "Чемпионат Европы": "#Euro",
    "Лига наций УЕФА": "#NationsLeague"
  };
  return tags[name] || "#Football";
}
async function telegram(env, text) {
  if (!env.TG_BOT_TOKEN || !env.TG_CHANNEL_ID) throw new Error("Missing TG_BOT_TOKEN or TG_CHANNEL_ID");
  const send = async (body) => {
    const r = await fetch("https://api.telegram.org/bot" + env.TG_BOT_TOKEN + "/sendMessage", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: env.TG_CHANNEL_ID, text: body, parse_mode: "HTML", disable_web_page_preview: true })
    });
    return { response: r, data: await r.json() };
  };
  let result = await send(text);
  if (!result.response.ok || !result.data.ok) {
    // If Telegram cannot render custom emoji for this bot, retain the post as readable HTML text.
    const plainFallback = text.replace(/<tg-emoji[^>]*>(.*?)<\/tg-emoji>/g, "$1");
    if (plainFallback !== text) result = await send(plainFallback);
  }
  if (!result.response.ok || !result.data.ok) throw new Error("Telegram error: " + (result.data.description || result.response.status));
  return result.data.result && result.data.result.message_id || null;
}
function escapeHtml(value) {
  return String(value == null ? "" : value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
async function telegramMatch(env, caption) {
  return telegram(env, caption);
}
async function telegramEdit(env, messageId, text) {
  const r = await fetch("https://api.telegram.org/bot" + env.TG_BOT_TOKEN + "/editMessageText", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: env.TG_CHANNEL_ID, message_id: messageId, text, parse_mode: "HTML", disable_web_page_preview: true })
  });
  const data = await r.json();
  if (!r.ok || !data.ok) {
    if (data.description && /message is not modified/i.test(data.description)) return;
    throw new Error("Telegram edit error: " + (data.description || r.status));
  }
  return data.result && data.result.message_id || messageId;
}
async function telegramPin(env, messageId) {
  const r = await fetch("https://api.telegram.org/bot" + env.TG_BOT_TOKEN + "/pinChatMessage", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: env.TG_CHANNEL_ID, message_id: messageId, disable_notification: true })
  });
  const data = await r.json();
  if (!r.ok || !data.ok) throw new Error("Telegram pin error: " + (data.description || r.status));
}
async function telegramUnpin(env, messageId) {
  const r = await fetch("https://api.telegram.org/bot" + env.TG_BOT_TOKEN + "/unpinChatMessage", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: env.TG_CHANNEL_ID, message_id: messageId })
  });
  const data = await r.json();
  if (!r.ok || !data.ok) throw new Error("Telegram unpin error: " + (data.description || r.status));
}

async function publishSchedule(env, storage = null) {
  const now = new Date();
  const failures = [];
  const moscowDate = date => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Moscow", year: "numeric", month: "2-digit", day: "2-digit" }).format(date).replace(/-/g, "");
  const dateFromKey = key => new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(4, 6)) - 1, Number(key.slice(6, 8)), 12));
  async function fixturesForDate(key) {
    const fixtures = [];
    for (const league of LEAGUES) {
      try {
        const board = await getJson(ESPN + "/" + league.id + "/scoreboard?dates=" + key + "&limit=100");
        for (const event of board.events || []) {
          if (!isExpectedLeagueEvent(event, board)) continue;
          const kickoff = new Date(event.date);
          const cs = event.competitions && event.competitions[0] && event.competitions[0].competitors || [];
          if (!Number.isFinite(kickoff.getTime()) || cs.length < 2 || moscowDate(kickoff) !== key) continue;
          const state = event.status && event.status.type && event.status.type.state;
          if (state === "post") continue;
          const home = cs.find(x => x.homeAway === "home") || cs[0];
          const away = cs.find(x => x.homeAway === "away") || cs[1];
          if (!fixtures.some(x => String(x.id) === String(event.id))) fixtures.push({ id: String(event.id), leagueId: league.id, kickoff: kickoff.toISOString(), league: league.name, home: teamName(home), away: teamName(away), state });
        }
      } catch (e) {
        console.error("Schedule fetch failed", league.id, key, e);
        failures.push({ league: league.name, error: String(e.message || e).slice(0, 180) });
      }
    }
    return fixtures.sort((x, y) => x.kickoff - y.kickoff);
  }
  const todayKey = moscowDate(now);
  let scheduleDateKey = todayKey;
  let fixtures = await fixturesForDate(todayKey);
  let nextFootballDay = false;
  if (!fixtures.length) {
    for (let offset = 1; offset <= 30 && !fixtures.length; offset++) {
      const key = moscowDate(new Date(now.getTime() + offset * 86400000));
      const found = await fixturesForDate(key);
      if (found.length) { scheduleDateKey = key; fixtures = found; nextFootballDay = true; }
    }
  }
  const dateFmt = new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Moscow", weekday: "long", day: "numeric", month: "long" });
  const timeFmt = new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Moscow", hour: "2-digit", minute: "2-digit", hour12: false });
  const heading = dateFmt.format(dateFromKey(scheduleDateKey));
  const header = nextFootballDay
    ? ["⚽ СЕГОДНЯ МАТЧЕЙ НЕТ", "", "Следующий футбольный день — " + heading + " · МСК", "━━━━━━━━━━━━━━━━━━"]
    : ["⚽ МАТЧИ НА СЕГОДНЯ", heading.charAt(0).toUpperCase() + heading.slice(1) + " · МСК", "━━━━━━━━━━━━━━━━━━"];
  if (!fixtures.length) header.push("", "В ближайшие 30 дней матчей не найдено.");
  if (failures.length) header.push("", "⚠️ Не удалось загрузить некоторые турниры.");

  // Keep the daily schedule in one Telegram post whenever it fits the 4096-character limit.
  const footer = ["", "━━━━━━━━━━━━━━━━━━", '<a href="https://t.me/LiveScoreFB">FOOTBALL LIVE</a>'].join("\n");
  const intro = header.join("\n");
  const blocks = fixtures.map(match => {
    const liveLabel = match.state === "in" ? " 🔴 LIVE" : "";
    return [competitionLabel(match.league), "🕒 " + timeFmt.format(match.kickoff) + " · МСК" + liveLabel, teamLabel(match.home) + " — " + teamLabel(match.away)].join("\n");
  });
  const messages = [];
  let current = intro;
  for (const block of blocks) {
    const addition = (current ? "\n\n" : "") + block;
    if (current.length + addition.length + footer.length > 3900 && current !== intro) {
      messages.push(current);
      current = "⚽ ПРОДОЛЖЕНИЕ РАСПИСАНИЯ\n\n" + block;
    } else {
      current += addition;
    }
  }
  messages.push(current + footer);

  const previousIds = storage ? await storage.get("daily-schedule-message-ids") || [] : [];
  for (const previousId of previousIds) {
    try { await telegramUnpin(env, previousId); }
    catch (error) { console.warn("Could not unpin previous daily schedule", previousId, error.message); }
  }

  const messageIds = [];
  for (const message of messages) {
    const sentId = await telegram(env, message);
    if (sentId) messageIds.push(sentId);
  }
  for (const sentId of messageIds) await telegramPin(env, sentId);
  if (storage) {
    await storage.put("daily-schedule-message-ids", messageIds);
    await storage.put("daily-schedule-date", scheduleDateKey);
    await storage.put("daily-schedule-fixtures", fixtures.map(match => ({ ...match, kickoff: new Date(match.kickoff).toISOString() })));
    await storage.delete("daily-results-published");
  }
  return { messageId: messageIds[0] || null, messageIds, pinned: messageIds.length, messages: messages.length, matches: fixtures.length, scheduleDate: scheduleDateKey, nextFootballDay, leaguesWithErrors: failures.length, failures };
}

async function publishDailyResultsIfReady(env, storage) {
  const fixtures = await storage.get("daily-schedule-fixtures") || [];
  const scheduleDate = await storage.get("daily-schedule-date");
  const alreadyPublished = await storage.get("daily-results-published");
  if (!fixtures.length || !scheduleDate || alreadyPublished === scheduleDate) return { published: false, reason: "no_pending_schedule" };

  const byLeague = new Map();
  for (const fixture of fixtures) {
    if (!byLeague.has(fixture.leagueId)) byLeague.set(fixture.leagueId, []);
    byLeague.get(fixture.leagueId).push(fixture);
  }
  const found = new Map();
  for (const [leagueId, leagueFixtures] of byLeague) {
    const board = await getJson(ESPN + "/" + leagueId + "/scoreboard?dates=" + scheduleDate + "&limit=100");
    for (const event of board.events || []) {
      if (leagueFixtures.some(fixture => String(fixture.id) === String(event.id))) found.set(String(event.id), event);
    }
  }

  const completed = [];
  for (const fixture of fixtures) {
    const event = found.get(String(fixture.id));
    const state = event && event.status && event.status.type && event.status.type.state;
    if (!event || state !== "post") return { published: false, reason: "matches_still_pending", completed: completed.length, total: fixtures.length };
    const competitors = event.competitions && event.competitions[0] && event.competitions[0].competitors || [];
    const home = competitors.find(team => team.homeAway === "home") || competitors[0];
    const away = competitors.find(team => team.homeAway === "away") || competitors[1];
    if (!home || !away) return { published: false, reason: "match_score_unavailable", eventId: fixture.id };
    completed.push({
      fixture,
      home: teamName(home),
      away: teamName(away),
      homeScore: scoreOf(home),
      awayScore: scoreOf(away),
      status: statusOf(event)
    });
  }

  const dateLabel = new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Moscow", day: "numeric", month: "long", year: "numeric" })
    .format(new Date(Date.UTC(Number(scheduleDate.slice(0, 4)), Number(scheduleDate.slice(4, 6)) - 1, Number(scheduleDate.slice(6, 8)), 12)));
  const lines = [
    "🏁 <b>ИТОГИ ВСЕХ МАТЧЕЙ</b>",
    dateLabel + " · МСК",
    "━━━━━━━━━━━━━━━━━━"
  ];
  for (const result of completed) {
    lines.push(
      "<b>" + escapeHtml(result.fixture.league) + "</b>",
      teamLabel(result.home) + " — " + teamLabel(result.away),
      "<b>" + result.homeScore + " : " + result.awayScore + "</b>",
      ""
    );
  }
  lines.push("━━━━━━━━━━━━━━━━━━", '<i><a href="https://t.me/LiveScoreFB">PRO Футбол</a></i>');
  const fullMessage = lines.join("\n").trim();
  const chunks = [];
  let chunk = "";
  for (const line of fullMessage.split("\n")) {
    const next = chunk ? chunk + "\n" + line : line;
    if (next.length > 3900 && chunk) {
      chunks.push(chunk);
      chunk = "🏁 <b>ИТОГИ МАТЧЕЙ · ПРОДОЛЖЕНИЕ</b>\n\n" + line;
    } else chunk = next;
  }
  if (chunk) chunks.push(chunk);
  const messageIds = [];
  for (const message of chunks) {
    const id = await telegram(env, message);
    if (id) messageIds.push(id);
  }
  await storage.put("daily-results-published", scheduleDate);
  return { published: true, matches: completed.length, messages: messageIds.length, scheduleDate };
}

async function processLeague(env, league) {
  const board = await getJson(ESPN + "/" + league.id + "/scoreboard");
  const events = board.events || [];
  let checked = 0, published = 0, finalsPublished = 0, liveMatches = 0;

  for (const event of events) {
    if (!isExpectedLeagueEvent(event, board)) continue;
    const comp = event.competitions && event.competitions[0];
    const cs = comp && comp.competitors || [];
    if (cs.length < 2) continue;

    const home = cs.find(c => c.homeAway === "home") || cs[0];
    const away = cs.find(c => c.homeAway === "away") || cs[1];
    const id = String(event.id);
    const hs = scoreOf(home), as = scoreOf(away);
    const state = event.status && event.status.type && event.status.type.state;
    if (state === "in") liveMatches++;
    const previous = await env.DB.prepare("SELECT status, home_score, away_score FROM matches WHERE event_id = ?").bind(id).first();
    const firstSeen = !previous;
    const previousState = previous && previous.status;
    const previousHomeScore = previous ? Number(previous.home_score || 0) : hs;
    const previousAwayScore = previous ? Number(previous.away_score || 0) : as;

    await env.DB.prepare(
      "INSERT INTO matches (event_id, league, home_team, away_team, home_score, away_score, status, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(event_id) DO UPDATE SET home_score=excluded.home_score, away_score=excluded.away_score, status=excluded.status, updated_at=excluded.updated_at"
    ).bind(id, league.name, teamName(home), teamName(away), hs, as, state || "unknown", new Date().toISOString()).run();

    // On first discovery, baseline existing goals; never replay an old match's goal feed.
    if (firstSeen) {
      if (state === "in" || state === "post") {
        try {
          const initialSummary = await getJson(ESPN + "/" + league.id + "/summary?event=" + encodeURIComponent(id));
          const oldGoals = goalPlays(initialSummary, comp);
          for (let i = 0; i < oldGoals.length; i++) {
            const oldKey = goalKey(id, oldGoals[i], home, away);
            await env.DB.prepare(
              "INSERT OR IGNORE INTO published_events (event_key, event_id, event_type, message_id, published_at) VALUES (?, ?, 'goal', NULL, ?)"
            ).bind(oldKey, id, new Date().toISOString()).run();
          }
        } catch (e) {
          console.error("Could not baseline existing goals", id, e);
        }
      }
      continue;
    }

    // Kickoff notification: only a tracked pre-match -> live transition is eligible.
    if (state === "in" && previousState === "pre") {
      const startKey = id + ":start";
      const alreadyStarted = await env.DB.prepare("SELECT event_key FROM published_events WHERE event_key = ?").bind(startKey).first();
      if (!alreadyStarted) {
        let lineupText = "";
        try {
          const lineupSummary = await getJson(ESPN + "/" + league.id + "/summary?event=" + encodeURIComponent(id));
          const homePlayers = lineupFor(lineupSummary, home);
          const awayPlayers = lineupFor(lineupSummary, away);
          if (homePlayers.length === 11 && awayPlayers.length === 11) {
            lineupText = [
              "",
              "📋 <b>СТАРТОВЫЕ СОСТАВЫ</b>",
              lineupBlock(teamName(home), homePlayers),
              "",
              lineupBlock(teamName(away), awayPlayers)
            ].join("\n");
          }
        } catch (e) {
          console.error("Could not load starting lineups", id, e);
        }
        const startMessage = [
          "🚀 <b>МАТЧ НАЧАЛСЯ!</b>",
          "",
          competitionLabel(league.name),
          teamLabel(teamName(home)) + " — " + teamLabel(teamName(away)),
          "⚽ Счёт: 0 : 0",
          lineupText,
          matchHashtag(teamName(home), teamName(away)) + " " + leagueHashtag(league.name)
        ].filter(Boolean).join("\n");
        const messageId = await telegramMatch(env, startMessage);
        await env.DB.prepare(
          "INSERT OR IGNORE INTO published_events (event_key, event_id, event_type, message_id, published_at) VALUES (?, ?, 'start', ?, ?)"
        ).bind(startKey, id, messageId, new Date().toISOString()).run();
      }
    }

    // Final result is sent once. Goals are never replayed after full time.
    if (state === "post") {
      const finalKey = id + ":final";
      const alreadyFinal = await env.DB.prepare("SELECT event_key FROM published_events WHERE event_key = ?").bind(finalKey).first();
      if (!alreadyFinal && previousState !== "post") {
        const finalMessage = [
          "🏁 <b>МАТЧ ОКОНЧЕН</b>",
          "",
          competitionLabel(league.name),
          teamLabel(teamName(home)) + " — " + teamLabel(teamName(away)),
          "<b>Итоговый счёт: " + hs + " : " + as + "</b>",
          "",
          matchHashtag(teamName(home), teamName(away)) + " " + leagueHashtag(league.name)
        ].join("\n");
        const messageId = await telegramMatch(env, finalMessage);
        await env.DB.prepare(
          "INSERT OR IGNORE INTO published_events (event_key, event_id, event_type, message_id, published_at) VALUES (?, ?, 'final', ?, ?)"
        ).bind(finalKey, id, messageId, new Date().toISOString()).run();
        finalsPublished++;
      }
      // Mark any newly-arrived post-match goal records as seen without publishing them.
      try {
        const summary = await getJson(ESPN + "/" + league.id + "/summary?event=" + encodeURIComponent(id));
        for (const play of goalPlays(summary, comp)) {
          const key = goalKey(id, play, home, away);
          await env.DB.prepare(
            "INSERT OR IGNORE INTO published_events (event_key, event_id, event_type, message_id, published_at) VALUES (?, ?, 'goal', NULL, ?)"
          ).bind(key, id, new Date().toISOString()).run();
        }
      } catch (e) {
        console.error("Could not baseline post-match goals", id, e);
      }
      continue;
    }

    if (state !== "in") continue;

    const summary = await getJson(ESPN + "/" + league.id + "/summary?event=" + encodeURIComponent(id));
    checked++;
    const goals = goalPlays(summary, comp);

    // If the live scoreboard rolls back after a goal was published, treat it as a VAR cancellation.
    // Send one correction for the most recent published goal and mark it to prevent duplicates.
    const scoreWentBack = hs < previousHomeScore || as < previousAwayScore;
    if (scoreWentBack) {
      const lastPublishedGoal = await env.DB.prepare(
        "SELECT event_key, message_id FROM published_events WHERE event_id = ? AND event_type IN ('goal', 'goal_pending') ORDER BY published_at DESC LIMIT 1"
      ).bind(id).first();
      if (lastPublishedGoal) {
        const cancelKey = id + ":varcancel:" + lastPublishedGoal.event_key;
        const alreadyCancelled = await env.DB.prepare("SELECT event_key FROM published_events WHERE event_key = ?").bind(cancelKey).first();
        if (!alreadyCancelled) {
          const cancellationMessage = [
            "❌ <b>ГОЛ ОТМЕНЁН VAR</b>",
            "",
            teamLabel(teamName(home)) + " — " + teamLabel(teamName(away)),
            "<b>Текущий счёт: " + hs + " : " + as + "</b>",
            "",
            matchHashtag(teamName(home), teamName(away)) + " " + leagueHashtag(league.name)
          ].join("\n");
          const cancellationMessageId = await telegramMatch(env, cancellationMessage);
          await env.DB.prepare(
            "UPDATE published_events SET event_type = 'goal_cancelled' WHERE event_key = ?"
          ).bind(lastPublishedGoal.event_key).run();
          await env.DB.prepare(
            "INSERT OR IGNORE INTO published_events (event_key, event_id, event_type, message_id, published_at) VALUES (?, ?, 'var_cancel', ?, ?)"
          ).bind(cancelKey, id, cancellationMessageId, new Date().toISOString()).run();
        }
      }
    }

    for (let goalIndex = 0; goalIndex < goals.length; goalIndex++) {
      const play = goals[goalIndex];
      const key = goalKey(id, play, home, away);
      const minute = minuteOf(play);
      const scorer = scorerOf(play);
      const hasScorer = !!scorer && scorer !== "Автор гола не указан";
      const scoreAtGoal = goalScoreAt(goals, goalIndex, home, away);
      const goalHomeScore = scoreAtGoal.homeScore;
      const goalAwayScore = scoreAtGoal.awayScore;
      if (goalHomeScore + goalAwayScore <= 0) continue;

      const side = goalTeamId(play, home, away);
      const scoringTeam = side === "home" ? teamName(home) : side === "away" ? teamName(away) : "Команда";
      const scoreLine = side === "home"
        ? "(" + goalHomeScore + ") : " + goalAwayScore
        : goalHomeScore + " : (" + goalAwayScore + ")";
      const message = [
        "⚽ <b>ГОЛ!</b> " + teamLabel(scoringTeam) + " <b>" + scoreLine + "</b>",
        teamLabel(teamName(home)) + " — " + teamLabel(teamName(away)),
        "Счёт " + goalHomeScore + " : " + goalAwayScore,
        "⏱ " + escapeHtml(minute ? minute + "′" : "Гол"),
        hasScorer ? "🥅 Забил: " + escapeHtml(scorer) : "🥅 Автор гола уточняется",
        matchHashtag(teamName(home), teamName(away)) + " " + leagueHashtag(league.name)
      ].join("\n");

      const exists = await env.DB.prepare("SELECT event_key, event_type, message_id FROM published_events WHERE event_key = ?").bind(key).first();
      if (exists) {
        if (exists.event_type === "goal_pending" && exists.message_id && hasScorer) {
          await telegramEdit(env, exists.message_id, message);
          await env.DB.prepare("UPDATE published_events SET event_type = 'goal' WHERE event_key = ?").bind(key).run();
        }
        continue;
      }

      const messageId = await telegramMatch(env, message);
      await env.DB.prepare(
        "INSERT INTO published_events (event_key, event_id, event_type, message_id, published_at) VALUES (?, ?, ?, ?, ?)"
      ).bind(key, id, hasScorer ? "goal" : "goal_pending", messageId, new Date().toISOString()).run();
      published++;
    }
  }

  return { league: league.id, matches: events.length, liveMatches, summariesChecked: checked, goalsPublished: published, finalsPublished };
}
async function poll(env) {
  if (!env.DB) throw new Error("D1 binding DB is not configured");
  const results = [];
  for (const league of LEAGUES) {
    try { results.push({ ...(await processLeague(env, league)), ok: true }); }
    catch (e) { console.error("League poll failed", league.id, e); results.push({ league: league.id, ok: false, error: e.message }); }
  }
  return results;
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // Telegram smoke test is deliberately handled before all public routes.
    if ((url.pathname === "/test-telegram" || url.pathname === "/test-telegram/") && request.method === "POST") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      try {
        const messageId = await telegram(env, ["🧪 ТЕСТ FOOTBALL LIVE", "", "Новый Telegram-бот подключён и может публиковать сообщения.", "", "Автоматический мониторинг матчей запущен."].join("\\n"));
        return json({ ok: true, telegramMessageId: messageId });
      } catch (e) {
        console.error("Telegram smoke test failed", e);
        return json({ ok: false, error: e.message }, 502);
      }
    }

    if ((url.pathname === "/test-schedule" || url.pathname === "/test-schedule/") && request.method === "POST") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      try {
        const result = await publishSchedule(env);
        return json({ ok: true, telegramMessageId: result.messageId, matches: result.matches, leaguesWithErrors: result.leaguesWithErrors });
      } catch (e) {
        console.error("Schedule test failed", e);
        return json({ ok: false, error: e.message }, 502);
      }
    }
    if (url.pathname === "/news-diagnostics") {
      try {
        const diagnostics = await diagnoseFootballNews(env);
        const stub = env.POLLER && env.POLLER.get(env.POLLER.idFromName("football-live-main"));
        if (stub) {
          const status = await stub.fetch("https://poller/status");
          diagnostics.poller = await status.json();
        }
        const newsStub = env.NEWS_POLLER && env.NEWS_POLLER.get(env.NEWS_POLLER.idFromName("football-live-news"));
        if (newsStub) {
          const status = await newsStub.fetch("https://news-poller/status");
          diagnostics.newsPoller = await status.json();
        }
        return json(diagnostics);
      } catch (error) {
        return json({ ok: false, error: error.message }, 502);
      }
    }
    if (url.pathname === "/health") return json({ ok: true, service: "Football Live", version: "0.2.0-news-diagnostics", newsDiagnostics: "/news-diagnostics" });
    if (url.pathname === "/leagues") return json(LEAGUES);
    if (url.pathname === "/test-source") {
      const results = [];
      for (const league of LEAGUES) {
        try { const d = await getJson(ESPN + "/" + league.id + "/scoreboard"); results.push({ league: league.id, ok: true, events: (d.events || []).length, sample: (d.events || []).slice(0, 2).map(e => ({ id: e.id, name: e.name, status: statusOf(e), competitors: (e.competitions && e.competitions[0] && e.competitions[0].competitors || []).map(c => ({ name: teamName(c), score: c.score })) })) }); }
        catch (e) { results.push({ league: league.id, ok: false, error: e.message }); }
      }
      return json({ source: "ESPN unofficial public JSON", results });
    }
    if (url.pathname === "/test-telegram" && request.method === "POST") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      try {
        const messageId = await telegram(env, ["🧪 ТЕСТ FOOTBALL LIVE", "", "Новый Telegram-бот подключён и может публиковать сообщения.", "", "Автоматический мониторинг матчей запущен."].join("\\n"));
        return json({ ok: true, telegramMessageId: messageId });
      } catch (e) {
        return json({ ok: false, error: e.message }, 502);
      }
    }
    if (url.pathname === "/run" && request.method === "POST") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      return json({ ok: false, disabled: true, reason: "Live match notifications have been permanently disabled" }, 410);
    }
    if (url.pathname === "/start" && request.method === "POST") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      if (!env.POLLER) return json({ error: "Durable Object binding POLLER is not configured" }, 500);
      const stub = env.POLLER.get(env.POLLER.idFromName("football-live-main"));
      const newsStub = env.NEWS_POLLER.get(env.NEWS_POLLER.idFromName("football-live-news"));
      const live = await stub.fetch("https://poller/start", { method: "POST" });
      const news = await newsStub.fetch("https://news-poller/start", { method: "POST" });
      return json({ ok: true, poller: await live.json(), newsPoller: await news.json() });
    }
    if (url.pathname === "/stop" && request.method === "POST") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      const stub = env.POLLER.get(env.POLLER.idFromName("football-live-main"));
      const newsStub = env.NEWS_POLLER.get(env.NEWS_POLLER.idFromName("football-live-news"));
      await stub.fetch("https://poller/stop", { method: "POST" });
      await newsStub.fetch("https://news-poller/stop", { method: "POST" });
      return json({ ok: true, running: false });
    }
    if (url.pathname === "/poller-status") {
      const stub = env.POLLER.get(env.POLLER.idFromName("football-live-main"));
      return stub.fetch("https://poller/status");
    }
    return json({ service: "Football Live", status: "setup_required", endpoints: ["/health", "/leagues", "/test-source", "/news-diagnostics", "POST /run", "POST /start", "POST /stop", "/poller-status", "POST /test-telegram"] });
  }
};

export class Poller {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }

  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (path === "/start") {
      await this.ctx.storage.put("poll-interval-seconds", 60);
      await this.ctx.storage.setAlarm(Date.now() + 1000);
      return json({ ok: true, running: true, mode: "daily_schedule_only", intervalSeconds: 60, liveNotifications: false });
    }
    if (path === "/stop") {
      await this.ctx.storage.deleteAlarm();
      return json({ ok: true, running: false });
    }
    if (path === "/status") {
      const alarm = await this.ctx.storage.getAlarm();
      const intervalSeconds = await this.ctx.storage.get("poll-interval-seconds") || 60;
      const lastNewsCheck = await this.ctx.storage.get("last-news-check") || null;
      const lastNewsResult = await this.ctx.storage.get("last-news-result") || null;
      const alarmStartedAt = await this.ctx.storage.get("alarm-started-at") || null;
      const busy = !!(alarmStartedAt && Date.now() - alarmStartedAt < 10 * 60 * 1000);
      return json({ running: alarm !== null || busy, busy, nextRun: alarm ? new Date(alarm).toISOString() : null, intervalSeconds, lastNewsCheck: lastNewsCheck ? new Date(lastNewsCheck).toISOString() : null, lastNewsResult });
    }
    return json({ error: "Not found" }, 404);
  }

  async alarm() {
    await this.ctx.storage.put("alarm-started-at", Date.now());
    try {
      // Live match notifications are disabled. Keep this lightweight alarm only
      // to preserve the existing once-daily match schedule publication.
      await this.ctx.storage.put("poll-interval-seconds", 60);

      const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Moscow", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
      const get = type => parts.find(part => part.type === type).value;
      const moscowDay = get("year") + get("month") + get("day");
      const alreadyPublished = await this.ctx.storage.get("daily-schedule-day");
      if (get("hour") === "12" && alreadyPublished !== moscowDay) {
        const result = await publishSchedule(this.env, this.ctx.storage);
        await this.ctx.storage.put("daily-schedule-day", moscowDay);
        console.log("Daily schedule published", result);
      }
      const resultsPost = await publishDailyResultsIfReady(this.env, this.ctx.storage);
      if (resultsPost.published) console.log("Daily match results published", resultsPost);
    } catch (error) {
      console.error("Poller alarm failed", error);
    } finally {
      const intervalSeconds = await this.ctx.storage.get("poll-interval-seconds") || 60;
      await this.ctx.storage.setAlarm(Date.now() + intervalSeconds * 1000);
      await this.ctx.storage.delete("alarm-started-at");
    }
  }
}

// Independent news alarm: article collection and Telegram publishing never wait for match polling.
export class NewsPoller {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; }
  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (path === "/start") {
      await this.ctx.storage.setAlarm(Date.now() + 1000);
      return json({ ok: true, running: true, intervalSeconds: 60 });
    }
    if (path === "/stop") {
      await this.ctx.storage.deleteAlarm();
      return json({ ok: true, running: false });
    }
    if (path === "/status") {
      const alarm = await this.ctx.storage.getAlarm();
      const lastCheck = await this.ctx.storage.get("last-news-check") || null;
      const lastResult = await this.ctx.storage.get("last-news-result") || null;
      const started = await this.ctx.storage.get("news-alarm-started-at") || null;
      const busy = !!(started && Date.now() - started < 5 * 60 * 1000);
      return json({ running: alarm !== null || busy, busy, nextRun: alarm ? new Date(alarm).toISOString() : null, intervalSeconds: 60, lastNewsCheck: lastCheck ? new Date(lastCheck).toISOString() : null, lastNewsResult: lastResult });
    }
    return json({ error: "Not found" }, 404);
  }
  async alarm() {
    await this.ctx.storage.put("news-alarm-started-at", Date.now());
    try {
      const lastCheck = await this.ctx.storage.get("last-news-check") || 0;
      if (Date.now() - lastCheck >= 15 * 60 * 1000) {
        // News publishing is independent of football matches; no live-match pause.
        try {
          const result = await publishFootballNews(this.env);
          await this.ctx.storage.put("last-news-result", { ...result, checkedAt: new Date().toISOString() });
          if (result.published) console.log("Independent news poller published", result);
        } catch (error) {
          await this.ctx.storage.put("last-news-result", { published: 0, reason: "error", error: error.message, checkedAt: new Date().toISOString() });
          console.error("Independent news poller failed", error);
        }
        await this.ctx.storage.put("last-news-check", Date.now());
      }
    } catch (error) {
      console.error("News poller alarm failed", error);
    } finally {
      await this.ctx.storage.setAlarm(Date.now() + 60 * 1000);
      await this.ctx.storage.delete("news-alarm-started-at");
    }
  }
}function getImageDimensions(bytes) {
  const u = new Uint8Array(bytes);
  const read32 = i => (u[i] | (u[i + 1] << 8) | (u[i + 2] << 16) | (u[i + 3] << 24)) >>> 0;
  if (u.length >= 24 && u[0] === 137 && u[1] === 80 && u[2] === 78 && u[3] === 71) {
    const view = new DataView(bytes);
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  if (u.length >= 30 && u[0] === 82 && u[1] === 73 && u[2] === 70 && u[3] === 70 && u[8] === 87 && u[9] === 69 && u[10] === 66 && u[11] === 80) {
    const chunk = String.fromCharCode(u[12], u[13], u[14], u[15]);
    if (chunk === "VP8X") return { width: 1 + u[24] + (u[25] << 8) + (u[26] << 16), height: 1 + u[27] + (u[28] << 8) + (u[29] << 16) };
    if (chunk === "VP8 " && u.length >= 30) return { width: ((u[26] | (u[27] << 8)) & 0x3fff), height: ((u[28] | (u[29] << 8)) & 0x3fff) };
    if (chunk === "VP8L" && u.length >= 25) return { width: 1 + (((u[22] & 0x3f) << 8) | u[21]), height: 1 + (((u[24] & 0x0f) << 10) | (u[23] << 2) | ((u[22] & 0xc0) >> 6)) };
  }
  if (u.length > 4 && u[0] === 0xff && u[1] === 0xd8) {
    let i = 2;
    while (i + 9 < u.length) {
      if (u[i] !== 0xff) { i++; continue; }
      const marker = u[i + 1];
      const length = (u[i + 2] << 8) | u[i + 3];
      if ([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)) {
        return { height: (u[i + 5] << 8) | u[i + 6], width: (u[i + 7] << 8) | u[i + 8] };
      }
      if (length < 2) break;
      i += 2 + length;
    }
  }
  return null;
}
async function telegramPhoto(env, photoUrl, caption) {
  if (!env.TG_BOT_TOKEN || !env.TG_CHANNEL_ID) throw new Error("Missing TG_BOT_TOKEN or TG_CHANNEL_ID");
  const imageResponse = await fetch(photoUrl, {
    headers: { "User-Agent": "Mozilla/5.0 (compatible; FootballLive/1.0)", "Accept": "image/avif,image/webp,image/apng,image/*,*/*;q=0.8" },
    redirect: "follow", signal: AbortSignal.timeout(10000)
  });
  if (!imageResponse.ok) throw new Error("Image HTTP " + imageResponse.status);
  const contentType = (imageResponse.headers.get("content-type") || "").split(";")[0].toLowerCase();
  if (!contentType.startsWith("image/") || contentType === "image/svg+xml") throw new Error("URL did not return a supported raster image: " + contentType);
  const bytes = await imageResponse.arrayBuffer();
  if (!bytes.byteLength || bytes.byteLength > 10 * 1024 * 1024) throw new Error("Image size is invalid for Telegram: " + bytes.byteLength);
  if (bytes.byteLength < 30000) throw new Error("Image rejected: file is too small to ensure good quality (" + bytes.byteLength + " bytes)");
  const dimensions = getImageDimensions(bytes);
  if (dimensions && (dimensions.width < 640 || dimensions.height < 360)) {
    throw new Error("Image rejected: resolution is too low (" + dimensions.width + "x" + dimensions.height + ")");
  }
  const extension = contentType.includes("png") ? "png" : contentType.includes("webp") ? "webp" : contentType.includes("gif") ? "gif" : "jpg";
  const form = new FormData();
  form.append("chat_id", env.TG_CHANNEL_ID);
  form.append("caption", caption);
  form.append("parse_mode", "HTML");
  form.append("photo", new Blob([bytes], { type: contentType }), "football-news." + extension);
  const response = await fetch("https://api.telegram.org/bot" + env.TG_BOT_TOKEN + "/sendPhoto", {
    method: "POST",
    body: form, signal: AbortSignal.timeout(15000)
  });
  const data = await response.json();
  if (!response.ok || !data.ok) throw new Error("Telegram photo error: " + (data.description || response.status));
  return data.result && data.result.message_id || null;
}
async function diagnoseFootballNews(env) {
  const feeds = [];
  const cutoff = Date.now() - 36 * 60 * 60 * 1000;
  for (const url of NEWS_FEEDS) {
    const report = { url, ok: false, httpStatus: null, bytes: 0, items: 0, recent: 0, usableRssBodies: 0, samples: [], error: null };
    try {
      const response = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; FootballLive/1.0)", "Accept": "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8" }
      });
      report.httpStatus = response.status;
      if (!response.ok) throw new Error("RSS HTTP " + response.status);
      const xml = await response.text();
      report.bytes = xml.length;
      const items = parseNewsFeed(xml);
      report.items = items.length;
      report.recent = items.filter(item => item.publishedAt <= Date.now() + 5 * 60 * 1000 && item.publishedAt >= cutoff).length;
      report.usableRssBodies = items.filter(item => summarizeRssFallback(item.description, item.title)).length;
      report.samples = items.slice(0, 5).map(item => ({
        title: item.title,
        ageHours: Math.round((Date.now() - item.publishedAt) / 360000) / 10,
        descriptionChars: item.description.length,
        hasImage: !!item.imageUrl,
        hasLink: !!item.link
      }));
      report.ok = true;
    } catch (error) {
      report.error = error.message;
    }
    feeds.push(report);
  }
  let db = { latestPublishedAt: null, todayCount: 0 };
  let selection = { recent: 0, unique: 0, usableSummary: 0, football: 0, notPublished: 0, samples: [] };
  try {
    const latest = await env.DB.prepare("SELECT published_at FROM news_posts ORDER BY published_at DESC LIMIT 1").first();
    const count = await env.DB.prepare("SELECT COUNT(*) AS total FROM news_posts WHERE day_key = ?").bind(newsDayKey()).first();
    db = { latestPublishedAt: latest && latest.published_at || null, todayCount: Number(count && count.total || 0) };
    const collected = [];
    for (const feed of NEWS_FEEDS) {
      const response = await fetch(feed, { headers: { "User-Agent": "FootballLive/0.1", "Accept": "application/rss+xml, application/xml, text/xml" } });
      if (response.ok) collected.push(...parseNewsFeed(await response.text()));
    }
    const seen = new Set();
    const candidates = collected
      .filter(item => item.publishedAt <= Date.now() + 5 * 60 * 1000 && item.publishedAt >= cutoff)
      .sort((a, b) => b.publishedAt - a.publishedAt)
      .filter(item => {
        const key = item.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    selection.recent = collected.filter(item => item.publishedAt <= Date.now() + 5 * 60 * 1000 && item.publishedAt >= cutoff).length;
    selection.unique = candidates.length;
    for (const item of candidates) {
      const summary = summarizeRssFallback(item.description, item.title);
      const football = isFootballNews(item, summary);
      const exists = await env.DB.prepare("SELECT news_key FROM news_posts WHERE news_key = ?").bind(item.guid).first();
      if (summary) selection.usableSummary++;
      if (football) selection.football++;
      if (!exists) selection.notPublished++;
      if (selection.samples.length < 12) selection.samples.push({
        title: item.title,
        ageHours: Math.round((Date.now() - item.publishedAt) / 360000) / 10,
        rssChars: item.description.length,
        summaryChars: summary.length,
        football,
        alreadyPublished: !!exists,
        priority: footballNewsPriority(item)
      });
    }
  } catch (error) {
    selection.error = error.message;
  }
  return {
    checkedAt: new Date().toISOString(),
    policy: { dailyLimit: 25, requirePhoto: true, requireFullArticle: true, maxAgeHours: 36, minimumIntervalMinutes: 15 },
    feeds, db, selection
  };
}
function buildSinglePostCaption(title, articleText, hashtags) {
  const cleanTitle = String(title || "").replace(/\s+/g, " ").trim();
  const cleanBody = String(articleText || "").replace(/\s+/g, " ").trim();
  const footer = '<i><a href="https://t.me/LiveScoreFB">PRO Футбол</a></i>';
  const safeTitle = cleanTitle.slice(0, 180);
  const titleHtml = "<b>" + escapeHtml(safeTitle) + "</b>";
  const tagsHtml = escapeHtml(hashtags || "");
  const sentences = cleanBody.match(/[^.!?]+[.!?]+(?:["»”)]*)|[^.!?]+$/g) || [cleanBody];
  const chosen = [];
  for (const sentence of sentences) {
    const candidate = [...chosen, sentence.trim()].filter(Boolean).join(" ");
    const caption = [titleHtml, "", escapeHtml(candidate), "", tagsHtml, "", footer].join("\n");
    if (caption.length > 1000) break;
    chosen.push(sentence.trim());
  }
  let body = chosen.join(" ");
  if (!body) {
    const fixed = [titleHtml, "", "", tagsHtml, "", footer].join("\n");
    const room = Math.max(0, 1000 - fixed.length - 3);
    body = cleanBody.slice(0, room).trim();
  } else if (body.length < cleanBody.length) {
    body = body.replace(/[\s.,;:!?-]+$/, "") + "…";
  }
  let caption = [titleHtml, "", escapeHtml(body), "", tagsHtml, "", footer].join("\n");
  while (caption.length > 1024 && body.length) {
    body = body.slice(0, Math.max(0, body.length - (caption.length - 1000))).trimEnd();
    caption = [titleHtml, "", escapeHtml(body), "", tagsHtml, "", footer].join("\n");
  }
  if (caption.length > 1024) throw new Error("Telegram caption exceeds 1024 characters");
  return caption;
}
async function publishFootballNews(env) {
  // Quiet hours are Moscow time: do not publish from 02:00 inclusive to 07:00 exclusive.
  const moscowHour = Number(new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Moscow", hour: "2-digit", hourCycle: "h23"
  }).format(new Date()));
  if (moscowHour >= 2 && moscowHour < 7) {
    return { published: 0, reason: "quiet_hours_moscow_02_07" };
  }

  const latest = await env.DB.prepare("SELECT published_at FROM news_posts ORDER BY published_at DESC LIMIT 1").first();
  if (latest && Date.now() - Date.parse(latest.published_at) < 15 * 60 * 1000) {
    return { published: 0, reason: "minimum_news_interval" };
  }
  const today = newsDayKey();
  const count = await env.DB.prepare("SELECT COUNT(*) AS total FROM news_posts WHERE day_key = ?").bind(today).first();
  let remaining = Math.max(0, 25 - Number(count && count.total || 0));
  if (!remaining) return { published: 0, reason: "daily_limit" };

  const collected = [];
  for (const url of NEWS_FEEDS) {
    try {
      const response = await fetch(url, { headers: { "User-Agent": "FootballLive/0.1", "Accept": "application/rss+xml, application/xml, text/xml" }, signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error("RSS HTTP " + response.status);
      const xml = await response.text();
      collected.push(...parseNewsFeed(xml));
    } catch (error) {
      console.error("Football news feed failed", url, error);
    }
  }

  const cutoff = Date.now() - 36 * 60 * 60 * 1000;
  const seenTitles = new Set();
  console.log("Football news RSS items collected", collected.length);
  const candidates = collected
    .filter(item => item.publishedAt <= Date.now() + 5 * 60 * 1000 && item.publishedAt >= cutoff)
    .sort((a, b) => b.publishedAt - a.publishedAt)
    .filter(item => {
      const titleKey = item.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
      if (seenTitles.has(titleKey)) return false;
      seenTitles.add(titleKey);
      return true;
    });

  // Two priority posts (England, Spain, Champions League) for every one
  // post from other leagues. Fall back if the preferred group has no valid story.
  const prioritySlot = (Number(count && count.total || 0) + 1) % 3 !== 0;
  const preferredCandidates = candidates.filter(item => footballNewsPriority(item) === (prioritySlot ? 0 : 1));
  const fallbackCandidates = candidates.filter(item => footballNewsPriority(item) !== (prioritySlot ? 0 : 1));
  const orderedCandidates = [...preferredCandidates, ...fallbackCandidates];

  let published = 0;
  for (const item of orderedCandidates) {
    if (published >= 1) break; // Never publish more than one news item in a polling window; 15-minute minimum between posts.
    const exists = await env.DB.prepare("SELECT news_key FROM news_posts WHERE news_key = ?").bind(item.guid).first();
    if (exists) continue;
    // Always try to extract the actual article first. Short RSS teasers are not full news.
    let article = await extractNewsArticle(item);
    let summary = article.summary || "";
    // RSS is an acceptable fallback only when it contains a genuinely substantial body.
    if (!summary && (item.description || "").length >= 700) {
      const rssText = String(item.description).replace(/\s+/g, " ").trim();
      const rssSentences = rssText.match(/[^.!?]+[.!?]+(?:["»”)]*)/g) || [];
      if (rssSentences.length >= 4) summary = rssText;
    }
    if (!isFootballNews(item, summary)) {
      console.log("Skipping non-football news item", item.guid);
      continue;
    }
    if (!summary) {
      console.log("Skipping incomplete article; full text could not be extracted", JSON.stringify({ guid: item.guid, title: item.title, rssChars: (item.description || "").length, publishedAt: item.publishedAt }));
      continue;
    }
    const caption = buildSinglePostCaption(item.title, summary, footballNewsHashtags(item, summary));
    let messageId;
    const imageUrls = article.imageUrls || [];
    let photoSent = false;
    // One news item is exactly one Telegram post: photo plus a compact article caption.
    for (const imageUrl of imageUrls) {
      try {
        messageId = await telegramPhoto(env, imageUrl, caption);
        photoSent = true;
        console.log("Football news photo and full caption published", { guid: item.guid, imageHost: new URL(imageUrl).hostname, captionChars: caption.length });
        break;
      } catch (photoError) {
        console.error("Football news image candidate failed", { guid: item.guid, imageUrl, error: photoError.message });
      }
    }
    if (!photoSent) {
      console.error("Skipping news item: no usable photo could be published", { guid: item.guid, candidates: imageUrls.length, captionChars: caption.length });
      continue;
    }
    await env.DB.prepare(
      "INSERT OR IGNORE INTO news_posts (news_key, title, day_key, message_id, published_at) VALUES (?, ?, ?, ?, ?)"
    ).bind(item.guid, item.title, today, messageId, new Date().toISOString()).run();
    published++;
  }
  return { published, available: candidates.length };
}

// Manual schedule publication trigger.
const json = (data, status = 200) => new Response(JSON.stringify(data, null, 2), { status, headers: { "content-type": "application/json; charset=utf-8" } });
async function getJson(url) {
  const r = await fetch(url, { headers: { "User-Agent": "FootballLive/0.1" }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error("Source HTTP " + r.status + ": " + url);
  return r.json();
}
const teamName = c => c && c.team && (c.team.displayName || c.team.name) || "Команда";
const scoreOf = c => Number.isFinite(Number(c && c.score)) ? Number(c.score) : 0;
const statusOf = e => e && e.status && e.status.type && (e.status.type.detail || e.status.type.shortDetail || e.status.type.name) || "Неизвестно";
// Accept only events whose ESPN UID belongs to the exact requested league.
function isExpectedLeagueEvent(event, board) {
  const leagueId = board && board.leagues && board.leagues[0] && board.leagues[0].id;
  return !!(leagueId && event && typeof event.uid === "string" && event.uid.includes("~l:" + leagueId + "~"));
}
const minuteOf = p => { const raw = p && (p.clock && (typeof p.clock === "string" ? p.clock : p.clock.displayValue || p.clock.value) || p.displayClock || p.minute); return raw ? String(raw).replace(/:00$/, "").replace(/\u0027$/, "") : ""; };
function goalPlays(summary, competition) {
  const isConfirmedGoal = play => {
    if (!play || play.shootout === true) return false;
    const type = play.type;
    const typeText = typeof type === "string" ? type :
      type && [type.text, type.name, type.type, type.slug].filter(Boolean).join(" ");
    const text = [
      typeText, play.text, play.shortText, play.short_text,
      play.alternativeText, play.alternative_text,
      play.scoringType && (play.scoringType.text || play.scoringType.name)
    ].filter(Boolean).join(" ").toLowerCase();
    const isGoalLabel = /\bgoal\b|own goal|penalty scored|penalty goal|гол|автогол|забитый пенальти/i.test(text);
    return play.scoringPlay === true && isGoalLabel;
  };

  const keyEvents = summary && Array.isArray(summary.keyEvents) ? summary.keyEvents : [];
  const fromKeyEvents = keyEvents.filter(isConfirmedGoal);
  if (fromKeyEvents.length) return fromKeyEvents;

  const details = competition && Array.isArray(competition.details) ? competition.details : [];
  const fromDetails = details.filter(isConfirmedGoal);
  if (fromDetails.length) return fromDetails;

  const competitions = summary && summary.header && Array.isArray(summary.header.competitions)
    ? summary.header.competitions : [];
  for (const item of competitions) {
    const found = (Array.isArray(item.details) ? item.details : []).filter(isConfirmedGoal);
    if (found.length) return found;
  }

  const commentary = summary && Array.isArray(summary.commentary) ? summary.commentary : [];
  return commentary.filter(item => {
    if (!item || item.scoringPlay !== true) return false;
    return isConfirmedGoal({
      ...item,
      type: item.playType || item.play_type || item.type,
      text: item.playText || item.play_text || item.text,
      shortText: item.playShortText || item.play_short_text || item.shortText
    });
  });
}
function lineupFor(summary, competitor) {
  const sources = [
    ...(Array.isArray(summary && summary.rosters) ? summary.rosters : []),
    ...(Array.isArray(summary && summary.lineups) ? summary.lineups : [])
  ];
  const teamId = String(competitor && competitor.id || "");
  const entry = sources.find(item => {
    const id = item && (item.team && item.team.id || item.teamId || item.team && item.team.uid);
    return id != null && String(id) === teamId;
  });
  if (!entry) return [];
  const players = entry.roster || entry.players || entry.athletes || [];
  if (!Array.isArray(players)) return [];
  return players.filter(player => player && (player.starter === true || player.starter === "true" || player.isStarter === true))
    .map(player => ({
      name: player.athlete && (player.athlete.displayName || player.athlete.fullName || player.athlete.name) ||
        player.displayName || player.fullName || player.name || "",
      position: player.position && (player.position.abbreviation || player.position.name || player.position.displayName) || player.positionName || ""
    }))
    .filter(player => player.name)
    .slice(0, 11);
}
function lineupBlock(team, players) {
  if (players.length !== 11) return "";
  const groups = [
    { label: "Вратарь", test: p => /^(gk|g|goalkeeper)$/i.test(p.position) || /goalkeeper|вратар/i.test(p.position) },
    { label: "Защита", test: p => /^(d|df|def)$/i.test(p.position) || /defend/i.test(p.position) },
    { label: "Полузащита", test: p => /^(m|mf|mid)$/i.test(p.position) || /midfield/i.test(p.position) },
    { label: "Атака", test: p => /^(f|fw|fw?d|att)$/i.test(p.position) || /forward|striker|attack/i.test(p.position) }
  ];
  const assigned = new Set();
  const lines = ["<b>" + escapeHtml(team).toUpperCase() + "</b>"];
  for (const group of groups) {
    const names = players.filter(p => !assigned.has(p) && group.test(p));
    if (names.length) {
      names.forEach(p => assigned.add(p));
      lines.push(group.label + ": " + names.map(p => escapeHtml(p.name)).join(", "));
    }
  }
  const remaining = players.filter(p => !assigned.has(p));
  if (remaining.length) lines.push("Другие позиции: " + remaining.map(p => escapeHtml(p.name)).join(", "));
  return lines.join("\n");
}
function scorerOf(p) {
  const participant = p && p.participants && p.participants[0];
  const a = participant && participant.athlete;
  const involved = p && p.athletesInvolved && p.athletesInvolved[0];
  return a && (a.displayName || a.fullName || a.name) ||
    involved && (involved.displayName || involved.fullName || involved.name || involved.shortName) ||
    p && p.athlete && (p.athlete.displayName || p.athlete.fullName) ||
    p && p.player && p.player.displayName ||
    "Автор гола не указан";
}
function goalTeamId(play, home, away) {
  const team = play && (play.team || (play.participants && play.participants[0] && play.participants[0].team));
  const raw = play && (play.teamId || (play.team && play.team.id)) || (team && team.id);
  if (raw != null && String(raw) === String(home.id)) return "home";
  if (raw != null && String(raw) === String(away.id)) return "away";
  if (play && play.homeAway === "home") return "home";
  if (play && play.homeAway === "away") return "away";
  return "";
}
function goalKey(id, play, home, away) {
  const minute = minuteOf(play).replace(/[^0-9+]/g, "") || "unknown";
  const side = goalTeamId(play, home, away) || "unknown";
  const seq = play && (play.sequenceNumber || play.sequence || play.period && play.period.number);
  // Do not include scorer or array index: ESPN can enrich/reorder the same event after first publication.
  return id + ":goal:" + minute + ":" + side + (seq != null ? ":" + String(seq) : "");
}
function goalScoreAt(goals, index, home, away) {
  let homeScore = 0, awayScore = 0;
  for (let i = 0; i <= index; i++) {
    const side = goalTeamId(goals[i], home, away);
    const value = Number(goals[i] && goals[i].scoreValue);
    const increment = Number.isFinite(value) && value > 0 ? Math.min(value, 2) : 1;
    if (side === "home") homeScore += increment;
    else if (side === "away") awayScore += increment;
  }
  return { homeScore, awayScore };
}

function competitionLabel(name) {
  const icons = {
    "Англия · Премьер-лига": "🇬🇧",
    "Испания · Ла Лига": "🇪🇸",
    "Германия · Бундеслига": "🇩🇪",
    "Италия · Серия А": "🇮🇹",
    "Франция · Лига 1": "🇫🇷",
    "Лига чемпионов": "🏆",
    "Лига Европы": "🏆",
    "Чемпионат мира": "🌍",
    "Чемпионат Европы": "🇪🇺",
    "Лига наций УЕФА": "🏆"
  };
  return (icons[name] || "🏆") + " <b>" + escapeHtml(name) + "</b>";
}
function teamLabel(name) {
  return "<b>" + escapeHtml(name) + "</b>";
}
function matchHashtag(home, away) {
  const clean = value => String(value || "").replace(/[^\p{L}\p{N}_]/gu, "");
  return "#" + clean(home) + clean(away);
}
function leagueHashtag(name) {
  const tags = {
    "Англия · Премьер-лига": "#PremierLeague",
    "Испания · Ла Лига": "#LaLiga",
    "Германия · Бундеслига": "#Bundesliga",
    "Италия · Серия А": "#SerieA",
    "Франция · Лига 1": "#Ligue1",
    "Лига чемпионов": "#ChampionsLeague",
    "Лига Европы": "#EuropaLeague",
    "Чемпионат мира": "#WorldCup",
    "Чемпионат Европы": "#Euro",
    "Лига наций УЕФА": "#NationsLeague"
  };
  return tags[name] || "#Football";
}
async function telegram(env, text) {
  if (!env.TG_BOT_TOKEN || !env.TG_CHANNEL_ID) throw new Error("Missing TG_BOT_TOKEN or TG_CHANNEL_ID");
  const send = async (body) => {
    const r = await fetch("https://api.telegram.org/bot" + env.TG_BOT_TOKEN + "/sendMessage", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id: env.TG_CHANNEL_ID, text: body, parse_mode: "HTML", disable_web_page_preview: true })
    });
    return { response: r, data: await r.json() };
  };
  let result = await send(text);
  if (!result.response.ok || !result.data.ok) {
    // If Telegram cannot render custom emoji for this bot, retain the post as readable HTML text.
    const plainFallback = text.replace(/<tg-emoji[^>]*>(.*?)<\/tg-emoji>/g, "$1");
    if (plainFallback !== text) result = await send(plainFallback);
  }
  if (!result.response.ok || !result.data.ok) throw new Error("Telegram error: " + (result.data.description || result.response.status));
  return result.data.result && result.data.result.message_id || null;
}
function escapeHtml(value) {
  return String(value == null ? "" : value).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
async function telegramMatch(env, caption) {
  return telegram(env, caption);
}
async function telegramEdit(env, messageId, text) {
  const r = await fetch("https://api.telegram.org/bot" + env.TG_BOT_TOKEN + "/editMessageText", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: env.TG_CHANNEL_ID, message_id: messageId, text, parse_mode: "HTML", disable_web_page_preview: true })
  });
  const data = await r.json();
  if (!r.ok || !data.ok) {
    if (data.description && /message is not modified/i.test(data.description)) return;
    throw new Error("Telegram edit error: " + (data.description || r.status));
  }
  return data.result && data.result.message_id || messageId;
}
async function telegramPin(env, messageId) {
  const r = await fetch("https://api.telegram.org/bot" + env.TG_BOT_TOKEN + "/pinChatMessage", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: env.TG_CHANNEL_ID, message_id: messageId, disable_notification: true })
  });
  const data = await r.json();
  if (!r.ok || !data.ok) throw new Error("Telegram pin error: " + (data.description || r.status));
}
async function telegramUnpin(env, messageId) {
  const r = await fetch("https://api.telegram.org/bot" + env.TG_BOT_TOKEN + "/unpinChatMessage", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ chat_id: env.TG_CHANNEL_ID, message_id: messageId })
  });
  const data = await r.json();
  if (!r.ok || !data.ok) throw new Error("Telegram unpin error: " + (data.description || r.status));
}

async function publishSchedule(env, storage = null) {
  const now = new Date();
  const failures = [];
  const moscowDate = date => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Moscow", year: "numeric", month: "2-digit", day: "2-digit" }).format(date).replace(/-/g, "");
  const dateFromKey = key => new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(4, 6)) - 1, Number(key.slice(6, 8)), 12));
  async function fixturesForDate(key) {
    const fixtures = [];
    for (const league of LEAGUES) {
      try {
        const board = await getJson(ESPN + "/" + league.id + "/scoreboard?dates=" + key + "&limit=100");
        for (const event of board.events || []) {
          if (!isExpectedLeagueEvent(event, board)) continue;
          const kickoff = new Date(event.date);
          const cs = event.competitions && event.competitions[0] && event.competitions[0].competitors || [];
          if (!Number.isFinite(kickoff.getTime()) || cs.length < 2 || moscowDate(kickoff) !== key) continue;
          const state = event.status && event.status.type && event.status.type.state;
          if (state === "post") continue;
          const home = cs.find(x => x.homeAway === "home") || cs[0];
          const away = cs.find(x => x.homeAway === "away") || cs[1];
          if (!fixtures.some(x => String(x.id) === String(event.id))) fixtures.push({ id: String(event.id), leagueId: league.id, kickoff: kickoff.toISOString(), league: league.name, home: teamName(home), away: teamName(away), state });
        }
      } catch (e) {
        console.error("Schedule fetch failed", league.id, key, e);
        failures.push({ league: league.name, error: String(e.message || e).slice(0, 180) });
      }
    }
    return fixtures.sort((x, y) => x.kickoff - y.kickoff);
  }
  const todayKey = moscowDate(now);
  let scheduleDateKey = todayKey;
  let fixtures = await fixturesForDate(todayKey);
  let nextFootballDay = false;
  if (!fixtures.length) {
    for (let offset = 1; offset <= 30 && !fixtures.length; offset++) {
      const key = moscowDate(new Date(now.getTime() + offset * 86400000));
      const found = await fixturesForDate(key);
      if (found.length) { scheduleDateKey = key; fixtures = found; nextFootballDay = true; }
    }
  }
  const dateFmt = new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Moscow", weekday: "long", day: "numeric", month: "long" });
  const timeFmt = new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Moscow", hour: "2-digit", minute: "2-digit", hour12: false });
  const heading = dateFmt.format(dateFromKey(scheduleDateKey));
  const header = nextFootballDay
    ? ["⚽ СЕГОДНЯ МАТЧЕЙ НЕТ", "", "Следующий футбольный день — " + heading + " · МСК", "━━━━━━━━━━━━━━━━━━"]
    : ["⚽ МАТЧИ НА СЕГОДНЯ", heading.charAt(0).toUpperCase() + heading.slice(1) + " · МСК", "━━━━━━━━━━━━━━━━━━"];
  if (!fixtures.length) header.push("", "В ближайшие 30 дней матчей не найдено.");
  if (failures.length) header.push("", "⚠️ Не удалось загрузить некоторые турниры.");

  // Keep the daily schedule in one Telegram post whenever it fits the 4096-character limit.
  const footer = ["", "━━━━━━━━━━━━━━━━━━", '<a href="https://t.me/LiveScoreFB">FOOTBALL LIVE</a>'].join("\n");
  const intro = header.join("\n");
  const blocks = fixtures.map(match => {
    const liveLabel = match.state === "in" ? " 🔴 LIVE" : "";
    return [competitionLabel(match.league), "🕒 " + timeFmt.format(match.kickoff) + " · МСК" + liveLabel, teamLabel(match.home) + " — " + teamLabel(match.away)].join("\n");
  });
  const messages = [];
  let current = intro;
  for (const block of blocks) {
    const addition = (current ? "\n\n" : "") + block;
    if (current.length + addition.length + footer.length > 3900 && current !== intro) {
      messages.push(current);
      current = "⚽ ПРОДОЛЖЕНИЕ РАСПИСАНИЯ\n\n" + block;
    } else {
      current += addition;
    }
  }
  messages.push(current + footer);

  const previousIds = storage ? await storage.get("daily-schedule-message-ids") || [] : [];
  for (const previousId of previousIds) {
    try { await telegramUnpin(env, previousId); }
    catch (error) { console.warn("Could not unpin previous daily schedule", previousId, error.message); }
  }

  const messageIds = [];
  for (const message of messages) {
    const sentId = await telegram(env, message);
    if (sentId) messageIds.push(sentId);
  }
  for (const sentId of messageIds) await telegramPin(env, sentId);
  if (storage) {
    await storage.put("daily-schedule-message-ids", messageIds);
    await storage.put("daily-schedule-date", scheduleDateKey);
    await storage.put("daily-schedule-fixtures", fixtures.map(match => ({ ...match, kickoff: new Date(match.kickoff).toISOString() })));
    await storage.delete("daily-results-published");
  }
  return { messageId: messageIds[0] || null, messageIds, pinned: messageIds.length, messages: messages.length, matches: fixtures.length, scheduleDate: scheduleDateKey, nextFootballDay, leaguesWithErrors: failures.length, failures };
}

async function publishDailyResultsIfReady(env, storage) {
  const fixtures = await storage.get("daily-schedule-fixtures") || [];
  const scheduleDate = await storage.get("daily-schedule-date");
  const alreadyPublished = await storage.get("daily-results-published");
  if (!fixtures.length || !scheduleDate || alreadyPublished === scheduleDate) return { published: false, reason: "no_pending_schedule" };

  const byLeague = new Map();
  for (const fixture of fixtures) {
    if (!byLeague.has(fixture.leagueId)) byLeague.set(fixture.leagueId, []);
    byLeague.get(fixture.leagueId).push(fixture);
  }
  const found = new Map();
  for (const [leagueId, leagueFixtures] of byLeague) {
    const board = await getJson(ESPN + "/" + leagueId + "/scoreboard?dates=" + scheduleDate + "&limit=100");
    for (const event of board.events || []) {
      if (leagueFixtures.some(fixture => String(fixture.id) === String(event.id))) found.set(String(event.id), event);
    }
  }

  const completed = [];
  for (const fixture of fixtures) {
    const event = found.get(String(fixture.id));
    const state = event && event.status && event.status.type && event.status.type.state;
    if (!event || state !== "post") return { published: false, reason: "matches_still_pending", completed: completed.length, total: fixtures.length };
    const competitors = event.competitions && event.competitions[0] && event.competitions[0].competitors || [];
    const home = competitors.find(team => team.homeAway === "home") || competitors[0];
    const away = competitors.find(team => team.homeAway === "away") || competitors[1];
    if (!home || !away) return { published: false, reason: "match_score_unavailable", eventId: fixture.id };
    completed.push({
      fixture,
      home: teamName(home),
      away: teamName(away),
      homeScore: scoreOf(home),
      awayScore: scoreOf(away),
      status: statusOf(event)
    });
  }

  const dateLabel = new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Moscow", day: "numeric", month: "long", year: "numeric" })
    .format(new Date(Date.UTC(Number(scheduleDate.slice(0, 4)), Number(scheduleDate.slice(4, 6)) - 1, Number(scheduleDate.slice(6, 8)), 12)));
  const lines = [
    "🏁 <b>ИТОГИ ВСЕХ МАТЧЕЙ</b>",
    dateLabel + " · МСК",
    "━━━━━━━━━━━━━━━━━━"
  ];
  for (const result of completed) {
    lines.push(
      "<b>" + escapeHtml(result.fixture.league) + "</b>",
      teamLabel(result.home) + " — " + teamLabel(result.away),
      "<b>" + result.homeScore + " : " + result.awayScore + "</b>",
      ""
    );
  }
  lines.push("━━━━━━━━━━━━━━━━━━", '<i><a href="https://t.me/LiveScoreFB">PRO Футбол</a></i>');
  const fullMessage = lines.join("\n").trim();
  const chunks = [];
  let chunk = "";
  for (const line of fullMessage.split("\n")) {
    const next = chunk ? chunk + "\n" + line : line;
    if (next.length > 3900 && chunk) {
      chunks.push(chunk);
      chunk = "🏁 <b>ИТОГИ МАТЧЕЙ · ПРОДОЛЖЕНИЕ</b>\n\n" + line;
    } else chunk = next;
  }
  if (chunk) chunks.push(chunk);
  const messageIds = [];
  for (const message of chunks) {
    const id = await telegram(env, message);
    if (id) messageIds.push(id);
  }
  await storage.put("daily-results-published", scheduleDate);
  return { published: true, matches: completed.length, messages: messageIds.length, scheduleDate };
}

async function processLeague(env, league) {
  const board = await getJson(ESPN + "/" + league.id + "/scoreboard");
  const events = board.events || [];
  let checked = 0, published = 0, finalsPublished = 0, liveMatches = 0;

  for (const event of events) {
    if (!isExpectedLeagueEvent(event, board)) continue;
    const comp = event.competitions && event.competitions[0];
    const cs = comp && comp.competitors || [];
    if (cs.length < 2) continue;

    const home = cs.find(c => c.homeAway === "home") || cs[0];
    const away = cs.find(c => c.homeAway === "away") || cs[1];
    const id = String(event.id);
    const hs = scoreOf(home), as = scoreOf(away);
    const state = event.status && event.status.type && event.status.type.state;
    if (state === "in") liveMatches++;
    const previous = await env.DB.prepare("SELECT status, home_score, away_score FROM matches WHERE event_id = ?").bind(id).first();
    const firstSeen = !previous;
    const previousState = previous && previous.status;
    const previousHomeScore = previous ? Number(previous.home_score || 0) : hs;
    const previousAwayScore = previous ? Number(previous.away_score || 0) : as;

    await env.DB.prepare(
      "INSERT INTO matches (event_id, league, home_team, away_team, home_score, away_score, status, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(event_id) DO UPDATE SET home_score=excluded.home_score, away_score=excluded.away_score, status=excluded.status, updated_at=excluded.updated_at"
    ).bind(id, league.name, teamName(home), teamName(away), hs, as, state || "unknown", new Date().toISOString()).run();

    // On first discovery, baseline existing goals; never replay an old match's goal feed.
    if (firstSeen) {
      if (state === "in" || state === "post") {
        try {
          const initialSummary = await getJson(ESPN + "/" + league.id + "/summary?event=" + encodeURIComponent(id));
          const oldGoals = goalPlays(initialSummary, comp);
          for (let i = 0; i < oldGoals.length; i++) {
            const oldKey = goalKey(id, oldGoals[i], home, away);
            await env.DB.prepare(
              "INSERT OR IGNORE INTO published_events (event_key, event_id, event_type, message_id, published_at) VALUES (?, ?, 'goal', NULL, ?)"
            ).bind(oldKey, id, new Date().toISOString()).run();
          }
        } catch (e) {
          console.error("Could not baseline existing goals", id, e);
        }
      }
      continue;
    }

    // Kickoff notification: only a tracked pre-match -> live transition is eligible.
    if (state === "in" && previousState === "pre") {
      const startKey = id + ":start";
      const alreadyStarted = await env.DB.prepare("SELECT event_key FROM published_events WHERE event_key = ?").bind(startKey).first();
      if (!alreadyStarted) {
        let lineupText = "";
        try {
          const lineupSummary = await getJson(ESPN + "/" + league.id + "/summary?event=" + encodeURIComponent(id));
          const homePlayers = lineupFor(lineupSummary, home);
          const awayPlayers = lineupFor(lineupSummary, away);
          if (homePlayers.length === 11 && awayPlayers.length === 11) {
            lineupText = [
              "",
              "📋 <b>СТАРТОВЫЕ СОСТАВЫ</b>",
              lineupBlock(teamName(home), homePlayers),
              "",
              lineupBlock(teamName(away), awayPlayers)
            ].join("\n");
          }
        } catch (e) {
          console.error("Could not load starting lineups", id, e);
        }
        const startMessage = [
          "🚀 <b>МАТЧ НАЧАЛСЯ!</b>",
          "",
          competitionLabel(league.name),
          teamLabel(teamName(home)) + " — " + teamLabel(teamName(away)),
          "⚽ Счёт: 0 : 0",
          lineupText,
          matchHashtag(teamName(home), teamName(away)) + " " + leagueHashtag(league.name)
        ].filter(Boolean).join("\n");
        const messageId = await telegramMatch(env, startMessage);
        await env.DB.prepare(
          "INSERT OR IGNORE INTO published_events (event_key, event_id, event_type, message_id, published_at) VALUES (?, ?, 'start', ?, ?)"
        ).bind(startKey, id, messageId, new Date().toISOString()).run();
      }
    }

    // Final result is sent once. Goals are never replayed after full time.
    if (state === "post") {
      const finalKey = id + ":final";
      const alreadyFinal = await env.DB.prepare("SELECT event_key FROM published_events WHERE event_key = ?").bind(finalKey).first();
      if (!alreadyFinal && previousState !== "post") {
        const finalMessage = [
          "🏁 <b>МАТЧ ОКОНЧЕН</b>",
          "",
          competitionLabel(league.name),
          teamLabel(teamName(home)) + " — " + teamLabel(teamName(away)),
          "<b>Итоговый счёт: " + hs + " : " + as + "</b>",
          "",
          matchHashtag(teamName(home), teamName(away)) + " " + leagueHashtag(league.name)
        ].join("\n");
        const messageId = await telegramMatch(env, finalMessage);
        await env.DB.prepare(
          "INSERT OR IGNORE INTO published_events (event_key, event_id, event_type, message_id, published_at) VALUES (?, ?, 'final', ?, ?)"
        ).bind(finalKey, id, messageId, new Date().toISOString()).run();
        finalsPublished++;
      }
      // Mark any newly-arrived post-match goal records as seen without publishing them.
      try {
        const summary = await getJson(ESPN + "/" + league.id + "/summary?event=" + encodeURIComponent(id));
        for (const play of goalPlays(summary, comp)) {
          const key = goalKey(id, play, home, away);
          await env.DB.prepare(
            "INSERT OR IGNORE INTO published_events (event_key, event_id, event_type, message_id, published_at) VALUES (?, ?, 'goal', NULL, ?)"
          ).bind(key, id, new Date().toISOString()).run();
        }
      } catch (e) {
        console.error("Could not baseline post-match goals", id, e);
      }
      continue;
    }

    if (state !== "in") continue;

    const summary = await getJson(ESPN + "/" + league.id + "/summary?event=" + encodeURIComponent(id));
    checked++;
    const goals = goalPlays(summary, comp);

    // If the live scoreboard rolls back after a goal was published, treat it as a VAR cancellation.
    // Send one correction for the most recent published goal and mark it to prevent duplicates.
    const scoreWentBack = hs < previousHomeScore || as < previousAwayScore;
    if (scoreWentBack) {
      const lastPublishedGoal = await env.DB.prepare(
        "SELECT event_key, message_id FROM published_events WHERE event_id = ? AND event_type IN ('goal', 'goal_pending') ORDER BY published_at DESC LIMIT 1"
      ).bind(id).first();
      if (lastPublishedGoal) {
        const cancelKey = id + ":varcancel:" + lastPublishedGoal.event_key;
        const alreadyCancelled = await env.DB.prepare("SELECT event_key FROM published_events WHERE event_key = ?").bind(cancelKey).first();
        if (!alreadyCancelled) {
          const cancellationMessage = [
            "❌ <b>ГОЛ ОТМЕНЁН VAR</b>",
            "",
            teamLabel(teamName(home)) + " — " + teamLabel(teamName(away)),
            "<b>Текущий счёт: " + hs + " : " + as + "</b>",
            "",
            matchHashtag(teamName(home), teamName(away)) + " " + leagueHashtag(league.name)
          ].join("\n");
          const cancellationMessageId = await telegramMatch(env, cancellationMessage);
          await env.DB.prepare(
            "UPDATE published_events SET event_type = 'goal_cancelled' WHERE event_key = ?"
          ).bind(lastPublishedGoal.event_key).run();
          await env.DB.prepare(
            "INSERT OR IGNORE INTO published_events (event_key, event_id, event_type, message_id, published_at) VALUES (?, ?, 'var_cancel', ?, ?)"
          ).bind(cancelKey, id, cancellationMessageId, new Date().toISOString()).run();
        }
      }
    }

    for (let goalIndex = 0; goalIndex < goals.length; goalIndex++) {
      const play = goals[goalIndex];
      const key = goalKey(id, play, home, away);
      const minute = minuteOf(play);
      const scorer = scorerOf(play);
      const hasScorer = !!scorer && scorer !== "Автор гола не указан";
      const scoreAtGoal = goalScoreAt(goals, goalIndex, home, away);
      const goalHomeScore = scoreAtGoal.homeScore;
      const goalAwayScore = scoreAtGoal.awayScore;
      if (goalHomeScore + goalAwayScore <= 0) continue;

      const side = goalTeamId(play, home, away);
      const scoringTeam = side === "home" ? teamName(home) : side === "away" ? teamName(away) : "Команда";
      const scoreLine = side === "home"
        ? "(" + goalHomeScore + ") : " + goalAwayScore
        : goalHomeScore + " : (" + goalAwayScore + ")";
      const message = [
        "⚽ <b>ГОЛ!</b> " + teamLabel(scoringTeam) + " <b>" + scoreLine + "</b>",
        teamLabel(teamName(home)) + " — " + teamLabel(teamName(away)),
        "Счёт " + goalHomeScore + " : " + goalAwayScore,
        "⏱ " + escapeHtml(minute ? minute + "′" : "Гол"),
        hasScorer ? "🥅 Забил: " + escapeHtml(scorer) : "🥅 Автор гола уточняется",
        matchHashtag(teamName(home), teamName(away)) + " " + leagueHashtag(league.name)
      ].join("\n");

      const exists = await env.DB.prepare("SELECT event_key, event_type, message_id FROM published_events WHERE event_key = ?").bind(key).first();
      if (exists) {
        if (exists.event_type === "goal_pending" && exists.message_id && hasScorer) {
          await telegramEdit(env, exists.message_id, message);
          await env.DB.prepare("UPDATE published_events SET event_type = 'goal' WHERE event_key = ?").bind(key).run();
        }
        continue;
      }

      const messageId = await telegramMatch(env, message);
      await env.DB.prepare(
        "INSERT INTO published_events (event_key, event_id, event_type, message_id, published_at) VALUES (?, ?, ?, ?, ?)"
      ).bind(key, id, hasScorer ? "goal" : "goal_pending", messageId, new Date().toISOString()).run();
      published++;
    }
  }

  return { league: league.id, matches: events.length, liveMatches, summariesChecked: checked, goalsPublished: published, finalsPublished };
}
async function poll(env) {
  if (!env.DB) throw new Error("D1 binding DB is not configured");
  const results = [];
  for (const league of LEAGUES) {
    try { results.push({ ...(await processLeague(env, league)), ok: true }); }
    catch (e) { console.error("League poll failed", league.id, e); results.push({ league: league.id, ok: false, error: e.message }); }
  }
  return results;
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    // Telegram smoke test is deliberately handled before all public routes.
    if ((url.pathname === "/test-telegram" || url.pathname === "/test-telegram/") && request.method === "POST") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      try {
        const messageId = await telegram(env, ["🧪 ТЕСТ FOOTBALL LIVE", "", "Новый Telegram-бот подключён и может публиковать сообщения.", "", "Автоматический мониторинг матчей запущен."].join("\\n"));
        return json({ ok: true, telegramMessageId: messageId });
      } catch (e) {
        console.error("Telegram smoke test failed", e);
        return json({ ok: false, error: e.message }, 502);
      }
    }

    if ((url.pathname === "/test-schedule" || url.pathname === "/test-schedule/") && request.method === "POST") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      try {
        const result = await publishSchedule(env);
        return json({ ok: true, telegramMessageId: result.messageId, matches: result.matches, leaguesWithErrors: result.leaguesWithErrors });
      } catch (e) {
        console.error("Schedule test failed", e);
        return json({ ok: false, error: e.message }, 502);
      }
    }
    if (url.pathname === "/news-diagnostics") {
      try {
        const diagnostics = await diagnoseFootballNews(env);
        const stub = env.POLLER && env.POLLER.get(env.POLLER.idFromName("football-live-main"));
        if (stub) {
          const status = await stub.fetch("https://poller/status");
          diagnostics.poller = await status.json();
        }
        const newsStub = env.NEWS_POLLER && env.NEWS_POLLER.get(env.NEWS_POLLER.idFromName("football-live-news"));
        if (newsStub) {
          const status = await newsStub.fetch("https://news-poller/status");
          diagnostics.newsPoller = await status.json();
        }
        return json(diagnostics);
      } catch (error) {
        return json({ ok: false, error: error.message }, 502);
      }
    }
    if (url.pathname === "/health") return json({ ok: true, service: "Football Live", version: "0.2.0-news-diagnostics", newsDiagnostics: "/news-diagnostics" });
    if (url.pathname === "/leagues") return json(LEAGUES);
    if (url.pathname === "/test-source") {
      const results = [];
      for (const league of LEAGUES) {
        try { const d = await getJson(ESPN + "/" + league.id + "/scoreboard"); results.push({ league: league.id, ok: true, events: (d.events || []).length, sample: (d.events || []).slice(0, 2).map(e => ({ id: e.id, name: e.name, status: statusOf(e), competitors: (e.competitions && e.competitions[0] && e.competitions[0].competitors || []).map(c => ({ name: teamName(c), score: c.score })) })) }); }
        catch (e) { results.push({ league: league.id, ok: false, error: e.message }); }
      }
      return json({ source: "ESPN unofficial public JSON", results });
    }
    if (url.pathname === "/test-telegram" && request.method === "POST") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      try {
        const messageId = await telegram(env, ["🧪 ТЕСТ FOOTBALL LIVE", "", "Новый Telegram-бот подключён и может публиковать сообщения.", "", "Автоматический мониторинг матчей запущен."].join("\\n"));
        return json({ ok: true, telegramMessageId: messageId });
      } catch (e) {
        return json({ ok: false, error: e.message }, 502);
      }
    }
    if (url.pathname === "/run" && request.method === "POST") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      return json({ ok: false, disabled: true, reason: "Live match notifications have been permanently disabled" }, 410);
    }
    if (url.pathname === "/start" && request.method === "POST") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      if (!env.POLLER) return json({ error: "Durable Object binding POLLER is not configured" }, 500);
      const stub = env.POLLER.get(env.POLLER.idFromName("football-live-main"));
      const newsStub = env.NEWS_POLLER.get(env.NEWS_POLLER.idFromName("football-live-news"));
      const live = await stub.fetch("https://poller/start", { method: "POST" });
      const news = await newsStub.fetch("https://news-poller/start", { method: "POST" });
      return json({ ok: true, poller: await live.json(), newsPoller: await news.json() });
    }
    if (url.pathname === "/stop" && request.method === "POST") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      const stub = env.POLLER.get(env.POLLER.idFromName("football-live-main"));
      const newsStub = env.NEWS_POLLER.get(env.NEWS_POLLER.idFromName("football-live-news"));
      await stub.fetch("https://poller/stop", { method: "POST" });
      await newsStub.fetch("https://news-poller/stop", { method: "POST" });
      return json({ ok: true, running: false });
    }
    if (url.pathname === "/poller-status") {
      const stub = env.POLLER.get(env.POLLER.idFromName("football-live-main"));
      return stub.fetch("https://poller/status");
    }
    return json({ service: "Football Live", status: "setup_required", endpoints: ["/health", "/leagues", "/test-source", "/news-diagnostics", "POST /run", "POST /start", "POST /stop", "/poller-status", "POST /test-telegram"] });
  }
};

export class Poller {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }

  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (path === "/start") {
      await this.ctx.storage.put("poll-interval-seconds", 60);
      await this.ctx.storage.setAlarm(Date.now() + 1000);
      return json({ ok: true, running: true, mode: "daily_schedule_only", intervalSeconds: 60, liveNotifications: false });
    }
    if (path === "/stop") {
      await this.ctx.storage.deleteAlarm();
      return json({ ok: true, running: false });
    }
    if (path === "/status") {
      const alarm = await this.ctx.storage.getAlarm();
      const intervalSeconds = await this.ctx.storage.get("poll-interval-seconds") || 60;
      const lastNewsCheck = await this.ctx.storage.get("last-news-check") || null;
      const lastNewsResult = await this.ctx.storage.get("last-news-result") || null;
      const alarmStartedAt = await this.ctx.storage.get("alarm-started-at") || null;
      const busy = !!(alarmStartedAt && Date.now() - alarmStartedAt < 10 * 60 * 1000);
      return json({ running: alarm !== null || busy, busy, nextRun: alarm ? new Date(alarm).toISOString() : null, intervalSeconds, lastNewsCheck: lastNewsCheck ? new Date(lastNewsCheck).toISOString() : null, lastNewsResult });
    }
    return json({ error: "Not found" }, 404);
  }

  async alarm() {
    await this.ctx.storage.put("alarm-started-at", Date.now());
    try {
      // Live match notifications are disabled. Keep this lightweight alarm only
      // to preserve the existing once-daily match schedule publication.
      await this.ctx.storage.put("poll-interval-seconds", 60);

      const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Moscow", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
      const get = type => parts.find(part => part.type === type).value;
      const moscowDay = get("year") + get("month") + get("day");
      const alreadyPublished = await this.ctx.storage.get("daily-schedule-day");
      if (get("hour") === "12" && alreadyPublished !== moscowDay) {
        const result = await publishSchedule(this.env, this.ctx.storage);
        await this.ctx.storage.put("daily-schedule-day", moscowDay);
        console.log("Daily schedule published", result);
      }
      const resultsPost = await publishDailyResultsIfReady(this.env, this.ctx.storage);
      if (resultsPost.published) console.log("Daily match results published", resultsPost);
    } catch (error) {
      console.error("Poller alarm failed", error);
    } finally {
      const intervalSeconds = await this.ctx.storage.get("poll-interval-seconds") || 60;
      await this.ctx.storage.setAlarm(Date.now() + intervalSeconds * 1000);
      await this.ctx.storage.delete("alarm-started-at");
    }
  }
}

// Independent news alarm: article collection and Telegram publishing never wait for match polling.
export class NewsPoller {
  constructor(ctx, env) { this.ctx = ctx; this.env = env; }
  async fetch(request) {
    const path = new URL(request.url).pathname;
    if (path === "/start") {
      await this.ctx.storage.setAlarm(Date.now() + 1000);
      return json({ ok: true, running: true, intervalSeconds: 60 });
    }
    if (path === "/stop") {
      await this.ctx.storage.deleteAlarm();
      return json({ ok: true, running: false });
    }
    if (path === "/status") {
      const alarm = await this.ctx.storage.getAlarm();
      const lastCheck = await this.ctx.storage.get("last-news-check") || null;
      const lastResult = await this.ctx.storage.get("last-news-result") || null;
      const started = await this.ctx.storage.get("news-alarm-started-at") || null;
      const busy = !!(started && Date.now() - started < 5 * 60 * 1000);
      return json({ running: alarm !== null || busy, busy, nextRun: alarm ? new Date(alarm).toISOString() : null, intervalSeconds: 60, lastNewsCheck: lastCheck ? new Date(lastCheck).toISOString() : null, lastNewsResult: lastResult });
    }
    return json({ error: "Not found" }, 404);
  }
  async alarm() {
    await this.ctx.storage.put("news-alarm-started-at", Date.now());
    try {
      const lastCheck = await this.ctx.storage.get("last-news-check") || 0;
      if (Date.now() - lastCheck >= 15 * 60 * 1000) {
        // News publishing is independent of football matches; no live-match pause.
        try {
          const result = await publishFootballNews(this.env);
          await this.ctx.storage.put("last-news-result", { ...result, checkedAt: new Date().toISOString() });
          if (result.published) console.log("Independent news poller published", result);
        } catch (error) {
          await this.ctx.storage.put("last-news-result", { published: 0, reason: "error", error: error.message, checkedAt: new Date().toISOString() });
          console.error("Independent news poller failed", error);
        }
        await this.ctx.storage.put("last-news-check", Date.now());
      }
    } catch (error) {
      console.error("News poller alarm failed", error);
    } finally {
      await this.ctx.storage.setAlarm(Date.now() + 60 * 1000);
      await this.ctx.storage.delete("news-alarm-started-at");
    }
  }
}
