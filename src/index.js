import { Image } from "imagescript";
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
  // Established Russian football news feeds.
  "https://www.championat.com/rss/news/football/",
  "https://www.sport-express.ru/services/materials/news/football/se/",
  "https://www.euro-football.ru/feed",
  // Additional football-focused sources to widen coverage and provide alternatives.
  "https://news.sportbox.ru/taxonomy/term/118/0/feed",
  "https://www.sports.ru/rss/rubric.xml?s=208"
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
  const v=String(url||"").toLowerCase();
  return (/(?:large|original|full|master|hd)/.test(v)?15:0)-(/(?:thumb|thumbnail|small|preview|mini|avatar|150x|300x|320x)/.test(v)?35:0)+(/(?:w|width|resize|size)[=_/-]?(?:1200|1600|1920|2048)/.test(v)?30:0);
}
function parseSrcset(value) {
  return String(value||"").split(",").map(x=>{const p=x.trim().split(/\s+/);return {url:p[0],n:Number.parseFloat(p[1]||"")||0};}).filter(x=>/^https?:\/\//i.test(x.url)).sort((a,b)=>b.n-a.n).map(x=>x.url);
}
function parseNewsFeed(xml) {
  const items=[];
  const matches=String(xml||"").match(/<item(?:\s[^>]*)?>[\s\S]*?<\/item>/gi)||[];
  for(const raw of matches){
    const field=name=>{const safeName=name.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");const m=raw.match(new RegExp("<"+safeName+"(?:\s[^>]*)?>([\s\\S]*?)<\\/"+safeName+">","i"));return m?decodeXml(m[1]):"";};
    const title=cleanNewsText(field("title")),rawDescription=field("description"),rawContent=field("content:encoded");
    const description=cleanNewsText(rawContent).length>cleanNewsText(rawDescription).length?cleanNewsText(rawContent):cleanNewsText(rawDescription);
    const link=cleanNewsText(field("link")),guid=cleanNewsText(field("guid"))||link||title,date=Date.parse(field("pubDate")||field("dc:date")||"");
    const images=[];
    const add=(value,priority=0)=>{let url=decodeXml(value||"").trim().replace(/^\/\//,"https://");if(url.startsWith("http://"))url="https://"+url.slice(7);if(/^https:\/\//i.test(url)&&!/\.svg(?:[?#]|$)/i.test(url)&&!images.some(x=>x.url===url))images.push({url,score:priority+imageUrlQuality(url)});};
    for(const tag of ["media:content","media:thumbnail","enclosure"]){const re=new RegExp("<"+tag+"\\b([^>]*)>","gi");let m;while((m=re.exec(raw))){const a=m[1],u=a.match(/\burl\s*=\s*["']([^"']+)["']/i),t=a.match(/\btype\s*=\s*["']([^"']+)["']/i),w=Number((a.match(/\bwidth\s*=\s*["']?(\d+)/i)||[])[1]||0),h=Number((a.match(/\bheight\s*=\s*["']?(\d+)/i)||[])[1]||0);if(u&&(!t||/^image\//i.test(t[1])||tag!=="enclosure"))add(u[1],w*h?Math.min(40,w*h/30000):0);}}
    const html=decodeXml(rawDescription+" "+rawContent);
    for(const img of html.match(/<img\b[^>]*>/gi)||[]){const ss=img.match(/\bsrcset\s*=\s*["']([^"']+)["']/i);if(ss)parseSrcset(ss[1]).forEach((u,i)=>add(u,20-i));const src=img.match(/\b(?:src|data-src|data-original)\s*=\s*["']([^"']+)["']/i);if(src)add(src[1]);}
    images.sort((a,b)=>b.score-a.score);const imageUrls=images.map(x=>x.url);
    if(title&&guid)items.push({title,description,guid,link,imageUrl:imageUrls[0]||"",imageUrls,publishedAt:Number.isFinite(date)?date:Date.now()});
  }return items;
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
  const title = String(item && item.title || "");
  const description = String(item && item.description || "");
  const article = String(summary || "");
  // RSS descriptions can contain unrelated teaser/recommendation text.
  // Build tags only from the actual headline and the summary sent to Telegram.
  const fullText = title + " " + article;
  const titleText = title.toLowerCase();
  const allText = fullText.toLowerCase();
  const tags = [];
  const seen = new Set();

  // Match a real entity first in the headline, then in the body. This keeps
  // the most important people and clubs ahead of incidental mentions.
  const add = (pattern, tag) => {
    if (tags.length >= 8 || seen.has(tag.toLowerCase())) return;
    if (pattern.test(titleText) || pattern.test(allText)) {
      tags.push(tag);
      seen.add(tag.toLowerCase());
    }
  };

  // People with particles, transliterations and common Russian spellings.
  // These aliases avoid broken tags such as #КевинДе or #Брёйне.
  const people = [
    [/флориан\s+вирц|вирц[аеуыом]?|florian\s+wirtz|wirtz/i, "#Вирц"],
    [/эммануэль\s+фримпонг|э\.?\s*фримпонг|фримпонг|emmanuel\s+frimpong|frimpong/i, "#Фримпонг"],
    [/джошуа\s+зиркзее|зиркзее|joshua\s+zirkzee|zirkzee/i, "#ДжошуаЗиркзее"],
    [/кевин\s+де\s+бр[её]йн[еэ]|де\s+бр[её]йн[еэ]|kevin\s+de\s+bruyne|de\s+bruyne/i, "#ДеБрёйне"],
    [/эрлинг\s+холанд|холанд[ауыом]*|erling\s+haaland|haaland/i, "#Холанд"],
    [/криштиану\s+роналду|роналду|cristiano\s+ronaldo/i, "#Роналду"],
    [/лионель\s+месси|месси|lionel\s+messi/i, "#Месси"],
    [/килиан\s+мбаппе|мбаппе|kylian\s+mbappe/i, "#Мбаппе"],
    [/мохамед\s+салах|мохаммед\s+салах|салах|mohamed\s+salah/i, "#Салах"],
    [/винисиус\s+жуниор|винисиус|vinicius\s+junior/i, "#Винисиус"],
    [/джуд\s+беллингем|беллингем|jude\s+bellingham/i, "#Беллингем"],
    [/гарри\s+кейн|кейн|harry\s+kane/i, "#Кейн"],
    [/роберт\s+левандовски|левандовски|robert\s+lewandowski/i, "#Левандовски"],
    [/лука\s+модрич|модрич|luka\s+modric/i, "#Модрич"],
    [/ламин\s+ямаль|ямаль|lamine\s+yamal/i, "#Ямаль"],
    [/коул\s+палмер|палмер|cole\s+palmer/i, "#Палмер"],
    [/морган\s+роджерс|роджерс|morgan\s+rogers/i, "#Роджерс"],
    [/хаби\s+алонсо|алонсо|xabi\s+alonso/i, "#ХабиАлонсо"],
    [/пеп\s+гвардиола|гвардиола|pep\s+guardiola/i, "#Гвардиола"],
    [/карло\s+анчелотти|анчелотти|carlo\s+ancelotti/i, "#Анчелотти"],
    [/жозе\s+моуринью|моуринью|jose\s+mourinho/i, "#Моуринью"],
    [/ю[рр]ген\s+клопп|клопп|jurgen\s+klopp/i, "#Клопп"],
    [/маттео\s+моретто|моретто|matteo\s+moretto/i, "#Моретто"]
  ];
  for (const [pattern, tag] of people) add(pattern, tag);

  // Clubs: aliases cover Russian inflections, common short names and English names.
  const clubs = [
    [/(^|[^а-яё])комо(?=$|[^а-яё])|como\s+(?:1907|calcio)|\bcomo\b/i, "#Комо"],
    [/псв(?:\s+эйндховен)?|psv(?:\s+eindhoven)?/i, "#ПСВ"],
    [/наполи|неапол[ьяею]|napoli/i, "#Наполи"],
    [/(^|[^а-яё])уф[аеуы]?($|[^а-яё])|fc\s+ufa/i, "#Уфа"],
    [/манчестер\s+сити|ман\s+сити|manchester\s+city/i, "#МанчестерСити"],
    [/манчестер\s+юнайтед|ман\s+юнайтед|manchester\s+united/i, "#МанчестерЮнайтед"],
    [/реал\s+мадрид|real\s+madrid/i, "#РеалМадрид"],
    [/барселон[ауы]|barcelona/i, "#Барселона"],
    [/атлетико\s+мадрид|атлетико|atletico\s+madrid/i, "#Атлетико"],
    [/бавари[яию]|bayern\s+munich|fc\s+bayern/i, "#Бавария"],
    [/борусси[яию]\s+дортмунд|дортмунд|borussia\s+dortmund/i, "#БоруссияД"],
    [/ливерпул[ьяею]|liverpool/i, "#Ливерпуль"],
    [/арсенал[ауыом]?|arsenal/i, "#Арсенал"],
    [/челси|chelsea/i, "#Челси"],
    [/тоттенх[эе]м|tottenham/i, "#Тоттенхэм"],
    [/ньюкасл[ауыом]?|newcastle/i, "#Ньюкасл"],
    [/пари\s+сен-жермен|псж|paris\s+saint-germain|psg/i, "#ПСЖ"],
    [/(^|[^а-яё])интер(?:а|у|ом)?(?=$|[^а-яё])|inter\s+milan/i, "#Интер"],
    [/милан(?:а|у|ом)?|ac\s+milan/i, "#Милан"],
    [/ювентус|juventus/i, "#Ювентус"],
    [/(^|[^а-яё])ром(?:а|у|е|ы|ой)?(?=$|[^а-яё])|as\s+roma/i, "#Рома"],
    [/лацио|lazio/i, "#Лацио"],
    [/аякс|ajax/i, "#Аякс"],
    [/фейеноорд|feyenoord/i, "#Фейеноорд"],
    [/бенфик[аеуы]|benfica/i, "#Бенфика"],
    [/порт[оу]|fc\s+porto/i, "#Порту"],
    [/спартак[аеуы]?|spartak\s+moscow/i, "#Спартак"],
    [/зенит[аеуы]?|zenit/i, "#Зенит"],
    [/цска|cska/i, "#ЦСКА"],
    [/локомотив[аеуы]?|lokomotiv/i, "#Локомотив"],
    [/ростов[аеуы]?|fc\s+rostov/i, "#Ростов"],
    [/балтик[аеуы]?|baltika/i, "#Балтика"]
  ];
  for (const [pattern, tag] of clubs) add(pattern, tag);

  // Competitions and national teams.
  const competitions = [
    [/лига\s+чемпионов|champions\s+league/i, "#ЛигаЧемпионов"],
    [/лига\s+европы|europa\s+league/i, "#ЛигаЕвропы"],
    [/лига\s+конференций|conference\s+league/i, "#ЛигаКонференций"],
    [/премьер-лиг[аеы]\s+англи[ия]|английск\w*\s+премьер-лиг|премьер-лиг[аеы]|чемпионат\s+англии|английск\w*\s+чемпионат|premier\s+league/i, "#АПЛ"],
    [/ла\s*лиг[аеы]|la\s+liga/i, "#ЛаЛига"],
    [/бундеслиг[аеуы]|bundesliga/i, "#Бундеслига"],
    [/серия\s+а|serie\s+a/i, "#СерияА"],
    [/лига\s*1|лига\s+один|ligue\s+1/i, "#Лига1"],
    [/российск\w*\s+премьер-лиг|рпл|(?:бывш\w*\s+)?(?:играл|выступал|игрок|полузащитник|защитник|нападающий)[^.!?]{0,100}(?:росси[ия]|уф[аеуы]|тул[аеуы]\s+арсенал)|(?:уф[аеуы]|тул[аеуы]\s+арсенал)[^.!?]{0,100}(?:росси[ия]|чемпионат|премьер-лиг)/i, "#РПЛ"],
    [/чемпионат\s+мира|кубок\s+мира|world\s+cup/i, "#ЧемпионатМира"],
    [/чемпионат\s+европы|евро-?20\d{2}|uefa\s+euro/i, "#Евро"],
    [/кубок\s+англии|fa\s+cup/i, "#КубокАнглии"],
    [/кубок\s+италии|coppa\s+italia/i, "#КубокИталии"],
    [/кубок\s+испании|кубок\s+короля|copa\s+del\s+rey/i, "#КубокИспании"],
    [/сборн\w*\s+россии|российск\w*\s+сборн/i, "#СборнаяРоссии"],
    [/сборн\w*\s+аргентины|аргентинск\w*\s+сборн/i, "#СборнаяАргентины"]
  ];
  for (const [pattern, tag] of competitions) add(pattern, tag);

  // News subject/event tags; include only when the story actually concerns it.
  const topics = [
    [/\bтрансфер\w*|переход\w*|перейд[её]т|переговор\w*|аренд\w*|продаж\w*|продан\w*|купил\w*|приобр[её]л\w*|подписан\w*|подписал\w*\s+контракт/i, "#Трансфер"],
    [/травм\w*|поврежден\w*|восстановлени\w*|операци\w*/i, "#Травмы"],
    [/дисквалификац\w*|красн\w*\s+карточк\w*/i, "#Дисквалификация"],
    [/уволен\w*|отставк\w*|назначен\w*\s+(?:главн\w*\s+)?тренер\w*|назначени\w*\s+тренер\w*|возглавит\s+команду|сменит\s+тренер\w*|новый\s+главн\w*\s+тренер/i, "#ТренерскиеПерестановки"],
    [/скандал\w*|конфликт\w*|расследовани\w*/i, "#Скандалы"],
    [/контракт\w*|продлил\w*\s+соглашени|новое\s+соглашени/i, "#Контракт"],
    [/золот\w*\s+мяч|ballon\s+d.?or/i, "#ЗолотойМяч"],
    [/финал\w*|полуфинал\w*|четвертьфинал\w*/i, "#ПлейОфф"]
  ];
  for (const [pattern, tag] of topics) add(pattern, tag);

  // Fallback for an unfamiliar person named in the headline. Only accept
  // adjacent capitalized Cyrillic words, and never turn role/location phrases
  // into hashtags. Known aliases above are inserted first and therefore win.
  const excluded = new Set([
    "бывший", "бывшая", "главный", "главная", "тренер", "футболист", "полузащитник",
    "нападающий", "защитник", "вратарь", "игрок", "эксперт", "корреспондент",
    "сетевого", "издания", "россии", "российский", "английский", "испанский",
    "премьер", "лига", "чемпионат", "кубок", "матч", "сезон", "команда", "команды",
    "клуб", "футбольный", "спортивный", "сборная", "директор", "президент",
    "менеджер", "капитан", "нападающего", "полузащитника", "защитника",
    "европы", "англии", "испании", "италии", "германии", "франции"
  ]);
  const normalize = value => {
    const endings = ["иями", "ями", "ами", "ого", "его", "ому", "ему", "ыми", "ими",
      "ом", "ем", "ой", "ей", "ам", "ям", "ах", "ях", "ов", "ев", "а", "я", "у", "ю", "е"];
    for (const ending of endings) {
      if (value.length >= ending.length + 3 && value.toLowerCase().endsWith(ending)) return value.slice(0, -ending.length);
    }
    return value;
  };
  // A single surname at the start of a headline is a common Russian
  // football-news format ("Сенников назвал...", "Карпин объяснил...").
  const leadingSurname = title.match(/^([А-ЯЁ][а-яё-]{2,})\s+(?=(?:назвал|назвала|назвали|рассказал|рассказала|заявил|заявила|объяснил|объяснила|считает|оценил|прокомментировал|высказался|ответил|сообщил|подтвердил|раскрыл|предупредил)\b)/i);
  if (leadingSurname && tags.length < 8 && !excluded.has(leadingSurname[1].toLowerCase())) {
    const tag = "#" + normalize(leadingSurname[1]);
    if (!seen.has(tag.toLowerCase())) { tags.push(tag); seen.add(tag.toLowerCase()); }
  }

  const pair = /([А-ЯЁ][а-яё-]{2,})\s+([А-ЯЁ][а-яё-]{2,})/g;
  let match;
  while ((match = pair.exec(title)) && tags.length < 8) {
    if (excluded.has(match[1].toLowerCase()) || excluded.has(match[2].toLowerCase())) continue;
    const tag = "#" + normalize(match[1]) + normalize(match[2]);
    if (!seen.has(tag.toLowerCase())) {
      tags.push(tag);
      seen.add(tag.toLowerCase());
    }
  }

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
  const rssImages=[...(item.imageUrls||[]),item.imageUrl].filter(Boolean);
  if(!item.link||!/^https:\/\//i.test(item.link))return {summary:"",imageUrls:[...new Set(rssImages)]};
  try{
    const response=await fetch(item.link,{headers:{"User-Agent":"Mozilla/5.0 (compatible; FootballLive/1.0)","Accept":"text/html,application/xhtml+xml"},redirect:"follow",signal:AbortSignal.timeout(10000)});
    if(!response.ok)return {summary:"",imageUrls:[...new Set(rssImages)]};
    const html=(await response.text()).slice(0,1800000),page=[];
    const add=(value,score)=>{try{const url=new URL(decodeXml(value),response.url||item.link).href;if(/^https:\/\//i.test(url)&&!/\.svg(?:[?#]|$)/i.test(url)&&!page.some(x=>x.url===url))page.push({url,score:score+imageUrlQuality(url)});}catch(_){}};
    for(const tag of html.match(/<meta\b[^>]*>/gi)||[]){const p=tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i),c=tag.match(/\bcontent\s*=\s*["']([^"']+)["']/i);if(p&&c){if(/^(og:image|og:image:url)$/i.test(p[1]))add(c[1],100);else if(/^twitter:image(?::src)?$/i.test(p[1]))add(c[1],85);}}
    for(const tag of html.match(/<link\b[^>]*>/gi)||[]){if(/\brel\s*=\s*["'][^"']*image_src/i.test(tag)){const h=tag.match(/\bhref\s*=\s*["']([^"']+)["']/i);if(h)add(h[1],80);}}
    for(const tag of html.match(/<img\b[^>]*>/gi)||[]){const ss=tag.match(/\bsrcset\s*=\s*["']([^"']+)["']/i);if(ss)parseSrcset(ss[1]).forEach((u,i)=>add(u,70-i));const src=tag.match(/\b(?:data-src|data-original|src)\s*=\s*["']([^"']+)["']/i);if(src)add(src[1],5);}
    page.sort((a,b)=>b.score-a.score);
    const imageUrls=[...new Set([...page.map(x=>x.url),...rssImages])].slice(0,12);
    return {summary:summarizeArticleText(articleBodyFromHtml(html)),imageUrls};
  }catch(error){console.error("Could not extract full football article",item.guid,error);return {summary:"",imageUrls:[...new Set(rssImages)]};}
}

function getImageDimensions(bytes) {
  const u=new Uint8Array(bytes);
  if(u.length>=24&&u[0]===137&&u[1]===80&&u[2]===78&&u[3]===71){const v=new DataView(bytes);return {width:v.getUint32(16),height:v.getUint32(20)};}
  if(u.length>4&&u[0]===255&&u[1]===216){let i=2;while(i+9<u.length){if(u[i]!==255){i++;continue;}const m=u[i+1],n=(u[i+2]<<8)|u[i+3];if([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(m))return {height:(u[i+5]<<8)|u[i+6],width:(u[i+7]<<8)|u[i+8]};if(n<2)break;i+=2+n;}}
  if(u.length>=30&&String.fromCharCode(...u.slice(0,4))==="RIFF"&&String.fromCharCode(...u.slice(8,12))==="WEBP"){const t=String.fromCharCode(...u.slice(12,16));if(t==="VP8X")return {width:1+u[24]+(u[25]<<8)+(u[26]<<16),height:1+u[27]+(u[28]<<8)+(u[29]<<16)};}
  return null;
}
const PRO_FUTBOL_LOGO_BASE64 = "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";
function decodeBase64Bytes(value) {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}
async function applyProFootballWatermark(sourceBytes) {
  const photo = await Image.decode(sourceBytes);
  const badgeSize = Math.max(116, Math.min(168, Math.round(photo.width * 0.105)));
  const scale = Math.max(3, Math.round(badgeSize / 36));
  const glyphs = {
    "t":["01110","00100","00100","00100","00100","00100","00011"], ".":["00000","00000","00000","00000","00000","00110","00110"],
    "m":["00000","00000","11010","10101","10101","10101","10101"], "e":["00000","01110","10001","11111","10000","10001","01110"],
    "/":["00001","00010","00100","01000","10000","00000","00000"], "P":["11110","10001","10001","11110","10000","10000","10000"],
    "r":["00000","10110","11001","10000","10000","10000","10000"], "o":["00000","01110","10001","10001","10001","10001","01110"],
    "F":["11111","10000","10000","11110","10000","10000","10000"], "b":["10000","10000","10110","11001","10001","10001","11110"],
    "N":["10001","11001","11001","10101","10011","10011","10001"], "w":["00000","10001","10001","10001","10101","10101","01010"],
    "s":["00000","01111","10000","01110","00001","10001","01110"]
  };
  const label = "t.me/ProFbNews";
  const charGap = scale, glyphWidth = 5 * scale;
  const labelWidth = label.length * (glyphWidth + charGap) - charGap;
  const labelHeight = 7 * scale;
  const padX = Math.max(10, Math.round(badgeSize * 0.07));
  const labelPadY = Math.max(7, Math.round(scale * 1.4));
  const plateWidth = labelWidth + padX * 2, plateHeight = labelHeight + labelPadY * 2;
  const margin = Math.max(18, Math.round(photo.width * 0.025));
  const gap = Math.max(7, Math.round(badgeSize * 0.055));
  const overlayWidth = Math.max(badgeSize, plateWidth), overlayHeight = badgeSize + gap + plateHeight;
  const pixelRects = [];
  let cursorX = Math.round((overlayWidth - labelWidth) / 2);
  for (const char of label) {
    const glyph = glyphs[char];
    if (glyph) for (let y = 0; y < 7; y++) for (let x = 0; x < 5; x++) {
      if (glyph[y][x] === "1") pixelRects.push('<rect x="' + (cursorX + x * scale) + '" y="' + (badgeSize + gap + labelPadY + y * scale) + '" width="' + scale + '" height="' + scale + '" fill="#ffffff"/>');
    }
    cursorX += glyphWidth + charGap;
  }
  const cx = overlayWidth / 2, cy = badgeSize / 2;
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + overlayWidth + '" height="' + overlayHeight + '" viewBox="0 0 ' + overlayWidth + ' ' + overlayHeight + '">' +
    '<circle cx="' + cx + '" cy="' + cy + '" r="' + (badgeSize/2-2) + '" fill="#101010" fill-opacity="0.88" stroke="#d71920" stroke-width="' + Math.max(4, badgeSize*0.045) + '"/>' +
    '<circle cx="' + cx + '" cy="' + cy + '" r="' + (badgeSize*0.37) + '" fill="none" stroke="#ffffff" stroke-opacity="0.92" stroke-width="' + Math.max(2, badgeSize*0.018) + '"/>' +
    '<path d="M ' + (cx-badgeSize*0.22) + ' ' + (cy-badgeSize*0.08) + ' L ' + (cx-badgeSize*0.18) + ' ' + (cy-badgeSize*0.27) + ' L ' + (cx-badgeSize*0.06) + ' ' + (cy-badgeSize*0.16) + ' L ' + cx + ' ' + (cy-badgeSize*0.31) + ' L ' + (cx+badgeSize*0.07) + ' ' + (cy-badgeSize*0.16) + ' L ' + (cx+badgeSize*0.19) + ' ' + (cy-badgeSize*0.27) + ' L ' + (cx+badgeSize*0.22) + ' ' + (cy-badgeSize*0.08) + ' L ' + (cx+badgeSize*0.17) + ' ' + (cy+badgeSize*0.02) + ' L ' + (cx-badgeSize*0.17) + ' ' + (cy+badgeSize*0.02) + ' Z" fill="#d71920" stroke="#ffffff" stroke-width="' + Math.max(1.5, badgeSize*0.012) + '" stroke-linejoin="round"/>' +
    '<path d="M ' + (cx-badgeSize*0.17) + ' ' + (cy+badgeSize*0.10) + ' Q ' + cx + ' ' + (cy+badgeSize*0.02) + ' ' + (cx+badgeSize*0.17) + ' ' + (cy+badgeSize*0.10) + ' L ' + (cx+badgeSize*0.14) + ' ' + (cy+badgeSize*0.25) + ' Q ' + cx + ' ' + (cy+badgeSize*0.34) + ' ' + (cx-badgeSize*0.14) + ' ' + (cy+badgeSize*0.25) + ' Z" fill="#ffffff" stroke="#d71920" stroke-width="' + Math.max(1.5, badgeSize*0.012) + '"/>' +
    '<path d="M ' + (cx-badgeSize*0.055) + ' ' + (cy+badgeSize*0.12) + ' L ' + (cx+badgeSize*0.045) + ' ' + (cy+badgeSize*0.12) + ' L ' + (cx+badgeSize*0.075) + ' ' + (cy+badgeSize*0.20) + ' L ' + cx + ' ' + (cy+badgeSize*0.26) + ' L ' + (cx-badgeSize*0.075) + ' ' + (cy+badgeSize*0.20) + ' Z" fill="#101010"/>' +
    '<rect x="0" y="' + (badgeSize+gap) + '" width="' + overlayWidth + '" height="' + plateHeight + '" rx="7" fill="#101010" fill-opacity="0.82" stroke="#d71920" stroke-opacity="0.9" stroke-width="2"/>' +
    pixelRects.join("") + '</svg>';
  const overlay = await Image.renderSVG(svg);
  photo.composite(overlay, { x: photo.width - overlay.width - margin, y: photo.height - overlay.height - margin, opacity: 0.88 });
  return await photo.encodeJPEG({ quality: 92 });
}
async function telegramPhoto(env,photoUrl,caption) {
  if(!env.TG_BOT_TOKEN||!env.TG_CHANNEL_ID)throw new Error("Missing TG_BOT_TOKEN or TG_CHANNEL_ID");
  const response=await fetch(photoUrl,{headers:{"User-Agent":"Mozilla/5.0 (compatible; FootballLive/1.0)","Accept":"image/avif,image/webp,image/apng,image/*,*/*;q=0.8"},redirect:"follow",signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw new Error("Image HTTP "+response.status);
  const type=(response.headers.get("content-type")||"").split(";")[0].toLowerCase();
  if(!type.startsWith("image/")||type==="image/svg+xml"||type==="image/avif")throw new Error("Unsupported image type: "+type);
  const bytes=await response.arrayBuffer();
  if(!bytes.byteLength||bytes.byteLength>10*1024*1024)throw new Error("Image size is invalid: "+bytes.byteLength);
  if(bytes.byteLength<8000)throw new Error("Image rejected: file too small ("+bytes.byteLength+" bytes)");
  const dimensions=getImageDimensions(bytes);
  if(dimensions&&(dimensions.width<640||dimensions.height<360))throw new Error("Image rejected: low resolution "+dimensions.width+"x"+dimensions.height);
  let watermarkedBytes;
  try {
    watermarkedBytes = await applyProFootballWatermark(bytes);
  } catch (error) {
    throw new Error("Could not apply PRO Football watermark: " + error.message);
  }
  if (!watermarkedBytes || watermarkedBytes.byteLength > 10 * 1024 * 1024) throw new Error("Watermarked image size is invalid");
  const form=new FormData();form.append("chat_id",env.TG_CHANNEL_ID);form.append("caption",caption);form.append("parse_mode","HTML");form.append("photo",new Blob([watermarkedBytes],{type:"image/jpeg"}),"football-news.jpg");
  const sent=await fetch("https://api.telegram.org/bot"+env.TG_BOT_TOKEN+"/sendPhoto",{method:"POST",body:form,signal:AbortSignal.timeout(15000)}),data=await sent.json();
  if(!sent.ok||!data.ok)throw new Error("Telegram photo error: "+(data.description||sent.status));
  return data.result&&data.result.message_id||null;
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
    policy: { dailyLimit: 30, requirePhoto: true, requireFullArticle: true, maxAgeHours: 36, minimumIntervalMinutes: 15 },
    feeds, db, selection
  };
}
function buildSinglePostCaption(title, articleText, hashtags) {
  const cleanTitle = String(title || "").replace(/\s+/g, " ").trim();
  const cleanBody = String(articleText || "").replace(/\s+/g, " ").trim();
  const footer = '<i><a href="https://t.me/ProFbNews">PRO Футбол</a></i>';
  const safeTitle = cleanTitle.slice(0, 180);
  const titleHtml = "<b>" + escapeHtml(safeTitle) + "</b>";
  const tagsHtml = escapeHtml(hashtags || "");

  // Format a substantial direct quotation as Telegram's native blockquote.
  // Keep the original quotation marks and leave attribution/source text outside.
  const quoteMatch = cleanBody.match(/«[^«»]{50,}»|“[^“”]{50,}”|"[^"]{50,}"/);
  let bodyHtml = escapeHtml(cleanBody);
  if (quoteMatch) {
    const quote = quoteMatch[0];
    const before = cleanBody.slice(0, quoteMatch.index).trim();
    const after = cleanBody.slice(quoteMatch.index + quote.length).trim();
    bodyHtml = [
      before ? escapeHtml(before) : "",
      "<blockquote>" + escapeHtml(quote) + "</blockquote>",
      after ? escapeHtml(after) : ""
    ].filter(Boolean).join("\n\n");
  }

  const captionFor = htmlBody => [titleHtml, "", htmlBody, "", tagsHtml, "", footer].join("\n");
  let caption = captionFor(bodyHtml);
  // Telegram photo captions are limited to 1024 characters after entity parsing.
  // Be conservative with HTML markup and trim only the end of the article text.
  if (caption.length > 1024) {
    let plain = cleanBody;
    while (plain.length && caption.length > 1000) {
      plain = plain.slice(0, Math.max(0, plain.length - Math.max(20, caption.length - 1000))).trimEnd();
      const clippedQuote = plain.match(/«[^«»]{50,}»|“[^“”]{50,}”|"[^"]{50,}"/);
      let clippedHtml = escapeHtml(plain);
      if (clippedQuote) {
        const q = clippedQuote[0], before = plain.slice(0, clippedQuote.index).trim(), after = plain.slice(clippedQuote.index + q.length).trim();
        clippedHtml = [before ? escapeHtml(before) : "", "<blockquote>" + escapeHtml(q) + "</blockquote>", after ? escapeHtml(after) : ""].filter(Boolean).join("\n\n");
      }
      bodyHtml = clippedHtml;
      caption = captionFor(bodyHtml);
    }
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
  let remaining = Math.max(0, 30 - Number(count && count.total || 0));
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
  const skips = { duplicate: 0, articleUnavailable: 0, nonFootball: 0, photoFailed: 0, errors: 0 };
  const samples = [];
  const note = (reason, item, detail) => {
    if (samples.length < 8) samples.push({ reason, title: item && item.title || "", detail: detail || "" });
  };
  for (const item of orderedCandidates) {
    if (published >= 1) break; // Never publish more than one news item in a polling window; 15-minute minimum between posts.
    const exists = await env.DB.prepare("SELECT news_key FROM news_posts WHERE news_key = ?").bind(item.guid).first();
    if (exists) { skips.duplicate++; continue; }
    // Always try to extract the actual article first. Short RSS teasers are not full news.
    let article;
    try { article = await extractNewsArticle(item); }
    catch (error) { skips.errors++; note("article_extraction_error", item, error.message); continue; }
    // Prefer the extracted full article. If the publisher blocks extraction, use
    // the editorial RSS summary rather than silently dropping every short teaser.
    // summarizeRssFallback enforces a minimum useful length and removes bare links.
    let summary = article.summary || summarizeRssFallback(item.description, item.title);
    if (!isFootballNews(item, summary)) {
      skips.nonFootball++; note("non_football", item); console.log("Skipping non-football news item", item.guid);
      continue;
    }
    if (!summary) {
      skips.articleUnavailable++; note("article_text_unavailable", item, "rssChars=" + (item.description || "").length + "; extractedChars=" + String(article.summary || "").length); console.log("Skipping incomplete article; full text could not be extracted", JSON.stringify({ guid: item.guid, title: item.title, rssChars: (item.description || "").length, publishedAt: item.publishedAt }));
      continue;
    }
    const caption = buildSinglePostCaption(item.title, summary, footballNewsHashtags(item, summary));
    let messageId;
    const imageUrls = article.imageUrls || [];
    let photoSent = false;
    const photoErrors = [];
    // One news item is exactly one Telegram post: photo plus a compact article caption.
    for (const imageUrl of imageUrls) {
      try {
        messageId = await telegramPhoto(env, imageUrl, caption);
        photoSent = true;
        console.log("Football news photo and full caption published", { guid: item.guid, imageHost: new URL(imageUrl).hostname, captionChars: caption.length });
        break;
      } catch (photoError) {
        const reason = String(photoError && photoError.message || photoError).slice(0, 240);
        if (photoErrors.length < 4) photoErrors.push(reason);
        console.error("Football news image candidate failed", { guid: item.guid, imageUrl, error: reason });
      }
    }
    if (!photoSent) {
      skips.photoFailed++;
      const detail = imageUrls.length
        ? "candidates=" + imageUrls.length + "; errors=" + photoErrors.join(" | ")
        : "no_image_candidates; RSS and article page returned no usable image";
      note("photo_failed", item, detail);
      console.error("Skipping news item: no usable photo could be published", { guid: item.guid, candidates: imageUrls.length, errors: photoErrors, captionChars: caption.length });
      continue;
    }
    await env.DB.prepare(
      "INSERT OR IGNORE INTO news_posts (news_key, title, day_key, message_id, published_at) VALUES (?, ?, ?, ?, ?)"
    ).bind(item.guid, item.title, today, messageId, new Date().toISOString()).run();
    published++;
  }
  return { published, available: candidates.length, skips, samples };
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
  const footer = ["", "━━━━━━━━━━━━━━━━━━", '<a href="https://t.me/ProFbNews">PRO Футбол</a>'].join("\n");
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
  lines.push("━━━━━━━━━━━━━━━━━━", '<i><a href="https://t.me/ProFbNews">PRO Футбол</a></i>');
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
        const messageId = await telegram(env, ["🧪 ТЕСТ FOOTBALL LIVE", "", "Новый Telegram-бот подключён и может публиковать сообщения.", "", "Автоматический мониторинг матчей запущен."].join("\n"));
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
        const messageId = await telegram(env, ["🧪 ТЕСТ FOOTBALL LIVE", "", "Новый Telegram-бот подключён и может публиковать сообщения.", "", "Автоматический мониторинг матчей запущен."].join("\n"));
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
      // A manual/startup request must trigger an immediate news attempt even
      // when the previous worker instance checked less than 15 minutes ago.
      await this.ctx.storage.delete("last-news-check");
      await this.ctx.storage.setAlarm(Date.now() + 1000);
      return json({ ok: true, running: true, immediateCheck: true, intervalSeconds: 60 });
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
      // Retry every minute when a story was not published. The 15-minute
      // cooldown is enforced only by publishFootballNews after a successful
      // Telegram send has been recorded in D1; failed attempts never start it.
      try {
        const result = await publishFootballNews(this.env);
        await this.ctx.storage.put("last-news-result", { ...result, checkedAt: new Date().toISOString() });
        if (result.published) console.log("Independent news poller published", result);
      } catch (error) {
        await this.ctx.storage.put("last-news-result", { published: 0, reason: "error", error: error.message, checkedAt: new Date().toISOString() });
        console.error("Independent news poller failed", error);
      }
      await this.ctx.storage.put("last-news-check", Date.now());
    } catch (error) {
      console.error("News poller alarm failed", error);
    } finally {
      await this.ctx.storage.setAlarm(Date.now() + 60 * 1000);
      await this.ctx.storage.delete("news-alarm-started-at");
    }
  }
}
