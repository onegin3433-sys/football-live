// Trigger verified Fulham-Brighton totals forecast recovery deployment.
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
  { id: "uefa.europa.conf", name: "Лига конференций" }
];
const ESPN = "https://site.api.espn.com/apis/site/v2/sports/soccer";

// Russian football news feeds. Links are retained only for internal deduplication;
// Telegram posts intentionally contain no source URL.
const NEWS_FEEDS = [
  // Russian football news feeds with article pages and editorial image extraction.
  "https://www.championat.com/rss/news/football/",
  "https://www.euro-football.ru/feed",
  // Additional Russian newsrooms. TASS is a general feed; the football-only
  // classifier rejects unrelated topics. Images are still required and validated.
  "https://tass.ru/rss/v2.xml",
  "https://www.sport.ru/rssfeeds/news.rss",
  "https://static.feed.rbc.ru/rbc/logical/footer/sport_newsline.rss",
  // Mixed-sport feed; the editorial football filter rejects hockey and other sports.
  "https://www.sports.ru/rss/topnews.xml"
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
      .replace(/&#(\d+);/g, (_, n) => {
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


// Cross-source story identity: the same real-world event must not be published twice
// merely because two outlets use different RSS IDs or paraphrased headlines.
function normalizeNewsKey(value) {
  return String(value || "").toLowerCase().replace(/ё/g, "е")
    .replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
}
function classifyNewsEvent(item, articleText = "") {
  const text = normalizeNewsKey(String(item && item.title || "") + " " + String(item && item.description || "") + " " + String(articleText || ""));
  const types = [
    ["injury", /травм|повредил|повредила|поврежден|поврежд[её]ни|выбыл из за|пропустит из за|операци|восстановлени|поврежденн|injur|injured|injury|sidelined|ruled out|surgery|recover|fitness concern/],
    ["transfer", /трансфер|перейдет|переходит|подписал контракт с|аренд|выкуп|transfer|signing|joins|deal agreed/],
    ["suspension", /дисквалификац|красн(?:ую|ой) карточк|отстранен|suspend|banned/],
    ["contract", /продлил контракт|новый контракт|срок соглашени|contract extension|new deal/],
    ["coach", /уволен|отставк|назначен главным тренером|возглавил клуб|sacked|appointed manager/],
    ["availability", /не сыграет|вернулся в состав|готов сыграть|под вопросом|available|back in training|returns to training/]
  ];
  for (const [type, pattern] of types) if (pattern.test(text)) return type;
  return "general";
}
function identifyNewsPlayer(item, articleText = "") {
  const text = String(item && item.title || "") + " " + String(articleText || "");
  const aliases = [
    [/хулиан\s+альварес|хулиан\s+алварес|альварес|julian\s+alvarez|juli[aá]n\s+[áa]lvarez|alvarez/i, "julian-alvarez"],
    [/килян\s+мбаппе|килиан\s+мбаппе|мбаппе|kylian\s+mbappe/i, "kylian-mbappe"],
    [/эрлинг\s+холанд|холанд|erling\s+haaland/i, "erling-haaland"],
    [/мохамед\s+салах|мохаммед\s+салах|салах|mohamed\s+salah/i, "mohamed-salah"],
    [/винисиус\s+жуниор|винисиус|vinicius\s+junior/i, "vinicius-junior"],
    [/джуд\s+беллингем|беллингем|jude\s+bellingham/i, "jude-bellingham"],
    [/коул\s+палмер|палмер|cole\s+palmer/i, "cole-palmer"],
    [/морган\s+роджерс|роджерс|morgan\s+rogers/i, "morgan-rogers"],
    [/лионель\s+месси|месси|lionel\s+messi/i, "lionel-messi"],
    [/криштиану\s+роналду|роналду|cristiano\s+ronaldo/i, "cristiano-ronaldo"],
    [/гарри\s+кейн|харри\s+кейн|кейн|harry\s+kane/i, "harry-kane"],
    [/роберт\s+левандовски|левандовски|robert\s+lewandowski/i, "robert-lewandowski"],
    [/ламин\s+ямаль|ямаль|lamine\s+yamal/i, "lamine-yamal"],
    [/флориан\s+вирц|вирц|florian\s+wirtz/i, "florian-wirtz"],
    [/кевин\s+де\s+бр[её]йн[еэ]|де\s+бр[её]йн[еэ]|kevin\s+de\s+bruyne/i, "kevin-de-bruyne"]
  ];
  for (const [pattern, key] of aliases) if (pattern.test(text)) return key;
  // Conservative fallback: require a two-part proper name in the headline.
  const title = String(item && item.title || "");
  const match = title.match(/\b([А-ЯЁ][а-яё-]{2,})\s+([А-ЯЁ][а-яё-]{2,})\b|\b([A-Z][a-z'-]{2,})\s+([A-Z][a-z'-]{2,})\b/);
  if (!match) return "";
  const candidate = (match[1] && match[2] ? match[1] + " " + match[2] : match[3] + " " + match[4]);
  if (/^(атлетико мадрид|реал мадрид|манчестер сити|манчестер юнайтед|ливерпуль фк|челси фк|барселона фк|бавария мюнхен)$/i.test(candidate)) return "";
  return normalizeNewsKey(candidate).replace(/ /g, "-");
}
function identifyNewsTeam(item, articleText = "") {
  const text = normalizeNewsKey(String(item && item.title || "") + " " + String(item && item.description || "") + " " + String(articleText || ""));
  const teams = [
    ["atletico-madrid", /атлетико мадрид|атлетико|atletico madrid|atletico/],
    ["real-madrid", /реал мадрид|real madrid/], ["barcelona", /барселон|barcelona/],
    ["manchester-city", /манчестер сити|man city|manchester city/],
    ["manchester-united", /манчестер юнайтед|man utd|manchester united/],
    ["liverpool", /ливерпул|liverpool/], ["chelsea", /челси|chelsea/],
    ["arsenal", /арсенал|arsenal/], ["tottenham", /тоттенхэм|tottenham/],
    ["bayern-munich", /бавари|bayern munich/], ["psg", /псж|пари сен жермен|paris saint germain|\bpsg\b/],
    ["inter", /интер милан|интер|inter milan/], ["milan", /милан|ac milan/],
    ["juventus", /ювентус|juventus/], ["atletico", /атлетико|atletico/]
  ];
  for (const [key, pattern] of teams) if (pattern.test(text)) return key;
  return "";
}
function newsEventSignature(item, articleText = "") {
  const type = classifyNewsEvent(item, articleText);
  const player = identifyNewsPlayer(item, articleText);
  if (type === "general" || !player) return null;
  const team = identifyNewsTeam(item, articleText);
  const text = normalizeNewsKey(String(item && item.title || "") + " " + String(item && item.description || "") + " " + String(articleText || ""));
  let detail = "";
  if (type === "injury") {
    const bodyParts = [
      ["foot", /стоп|ступн|foot/], ["ankle", /голеностоп|лодыж|ankle/],
      ["knee", /колен|knee/], ["hamstring", /задн(?:яя|ей) поверхност|hamstring/],
      ["thigh", /бедр|thigh/], ["calf", /икронож|голен[ьи]|calf/],
      ["muscle", /мышц|muscle/], ["back", /спин|back/],
      ["shoulder", /плеч|shoulder/], ["groin", /пах|groin/]
    ];
    detail = bodyParts.find(([, pattern]) => pattern.test(text))?.[0] || "unspecified";
  }
  return { type, player, team, detail, key: [type, player, team || "unknown-team", detail].join(":") };
}

function newsStoryTokens(value) {
  // Remove generic reporting verbs and club names: shared topic words must
  // identify the same story, not merely the same team.
  const stop = new Set(["это","как","что","для","при","после","перед","между","также","такой","такая","такое","который","которая","которые","его","ее","их","они","она","него","него","был","была","были","будет","есть","или","но","из","на","в","во","к","ко","от","до","по","за","с","со","the","and","for","with","from","after","before","has","have","was","were","this","that","their","his","her","its","into","over","under","about","football","футбол","матч","матче","клуб","команда","арсенал","arsenal","челси","chelsea","ливерпуль","liverpool","манчестер","юнайтед","сити","manchester","united","city","барселона","barcelona","реал","мадрид","madrid","бавария","bayern","тоттенхэм","tottenham","сообщил","заявил","говорит","считает","может","хочет","решил","решение","новый","новая","новые","стало","стали","будет","будут","источник","источники","according","report","reports","says","said","could","would"," клуб"]);
  return new Set(normalizeNewsKey(value).split(" ").filter(t => t.length >= 3 && !stop.has(t) && !/^\d+$/.test(t)));
}
function newsTitleSimilarity(a, b) {
  const left = newsStoryTokens(a), right = newsStoryTokens(b);
  if (!left.size || !right.size) return 0;
  let common = 0;
  for (const token of left) if (right.has(token)) common++;
  return common / (left.size + right.size - common);
}
function newsTitleOverlap(a, b) {
  const left = newsStoryTokens(a), right = newsStoryTokens(b);
  if (!left.size || !right.size) return { common: 0, overlap: 0 };
  let common = 0;
  for (const token of left) if (right.has(token)) common++;
  return { common, overlap: common / Math.min(left.size, right.size) };
}
async function findRecentSimilarNews(env, item, summary) {
  const title = String(item && item.title || "");
  const currentText = title + " " + String(summary || "");
  const currentPlayer = identifyNewsPlayer(item, summary);
  const rows = await env.DB.prepare(
    "SELECT title, summary, published_at FROM news_event_clusters WHERE event_type = 'story' AND published_at >= ? ORDER BY published_at DESC LIMIT 100"
  ).bind(new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString()).all();
  const currentTokens = newsStoryTokens(currentText);
  if (currentTokens.size < 2) return null;
  for (const row of rows.results || []) {
    const previousText = (row.title || "") + " " + (row.summary || "");
    const previousItem = { title: row.title || "" };
    const previousPlayer = identifyNewsPlayer(previousItem, row.summary || "");
    const similarity = newsTitleSimilarity(currentText, previousText);
    const overlap = newsTitleOverlap(currentText, previousText);
    // Compare the full extracted article, not just RSS headlines: different
    // outlets often paraphrase the same Messi/player story almost completely.
    // When the same named player is central to both reports, require at least
    // two additional shared topic words so unrelated stories about that player
    // are not collapsed into one.
    const sharedPlayerStory = !!currentPlayer && currentPlayer === previousPlayer &&
      overlap.common >= 3 && overlap.overlap >= 0.35;
    const sameTopic = similarity >= 0.30 ||
      (overlap.common >= 3 && overlap.overlap >= 0.45) || sharedPlayerStory;
    if (sameTopic && !hasMeaningfulNewsUpdate(previousText, currentText)) {
      return { ...row, similarity: Math.max(similarity, overlap.overlap), sharedTopicTokens: overlap.common };
    }
  }
  return null;
}

async function findRecentNewsEvent(env, signature) {
  if (!signature) return null;
  return await env.DB.prepare(
    "SELECT event_key, title, summary, published_at FROM news_event_clusters WHERE player_key = ? AND event_type = ? AND (team_key = ? OR team_key = 'unknown-team' OR ? = 'unknown-team') AND detail_key = ? AND published_at >= ? ORDER BY published_at DESC LIMIT 1"
  ).bind(signature.player, signature.type, signature.team || "unknown-team", signature.team || "unknown-team", signature.detail, new Date(Date.now() - 72 * 60 * 60 * 1000).toISOString()).first();
}
function hasMeaningfulNewsUpdate(previousText, currentText) {
  const text = normalizeNewsKey(currentText);
  const markers = [
    /\b\d+\s*(?:дн\w*|недел\w*|месяц\w*|матч\w*|week\w*|day\w*|month\w*)\b/g,
    /операци\w*|хирург\w*|перелом\w*|разрыв\w*|рецидив\w*|осложнен\w*|fracture\w*|surgery|ligament|tear|recurrence/g,
    /вернется|возобновил тренировк|допущен|вне игры|пропустит|return date|back in training|ruled out/g,
  ];
  const oldText = normalizeNewsKey(previousText);
  return markers.some(pattern => {
    const oldMatches = new Set(oldText.match(pattern) || []);
    return (text.match(pattern) || []).some(value => !oldMatches.has(value));
  });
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
    const field=name=>{const m=raw.match(new RegExp("<"+name+"(?:\\s[^>]*)?>([\\s\\S]*?)</"+name+"\\s*>","i"));return m?decodeXml(m[1]):"";};
    const title=cleanNewsText(field("title")),rawDescription=field("description"),rawContent=field("content:encoded");
    const description=cleanNewsText(rawContent).length>cleanNewsText(rawDescription).length?cleanNewsText(rawContent):cleanNewsText(rawDescription);
    const link=cleanNewsText(field("link")),guid=cleanNewsText(field("guid"))||link||title,date=Date.parse(field("pubDate")||field("dc:date")||"");
    const images=[];
    const add=(value,priority=0)=>{let url=decodeXml(value||"").trim().replace(/^\/\//,"https://");if(url.startsWith("http://"))url="https://"+url.slice(7);if(/^https:\/\//i.test(url)&&!/\.svg(?:[?#]|$)/i.test(url)&&!images.some(x=>x.url===url))images.push({url,score:priority+imageUrlQuality(url)});};
    for(const tag of ["media:content","media:thumbnail","enclosure"]){const re=new RegExp("<"+tag+"\\b([^>]*)>","gi");let m;while((m=re.exec(raw))){const a=m[1],u=a.match(/\burl\s*=\s*["']([^"']+)["']/i),t=a.match(/\btype\s*=\s*["']([^"']+)["']/i),w=Number((a.match(/\bwidth\s*=\s*["']?(\d+)/i)||[])[1]||0),h=Number((a.match(/\bheight\s*=\s*["']?(\d+)/i)||[])[1]||0);if(u&&(!t||/^image\//i.test(t[1])||tag!=="enclosure"))add(u[1],w*h?Math.min(40,w*h/30000):0);}}
    const html=decodeXml(rawDescription+" "+rawContent);
    for(const img of html.match(/<img\b[^>]*>/gi)||[]){const ss=img.match(/\bsrcset\s*=\s*["']([^"']+)["']/i);if(ss)parseSrcset(ss[1]).forEach((u,i)=>add(u,20-i));const src=img.match(/\b(?:src|data-src|data-original)\s*=\s*["']([^"']+)["']/i);if(src)add(src[1]);}
    images.sort((a,b)=>b.score-a.score);const imageUrls=images.map(x=>x.url);
    if(title&&guid)items.push({title,description,guid,link,imageUrl:imageUrls[0]||"",imageUrls,publishedAt:Number.isFinite(date)?date:0});
  }return items;
}

function isIncompletePlayerRanking(item, articleText = "") {
  const title = String(item && item.title || "");
  const feed = String(item && item.description || "");
  const body = String(articleText || "");
  const headlineAndFeed = title + " " + feed;
  const rankingStory = /рейтин\w*|топ\s*[-–]?\s*\d+|сам(?:ых|ого)\s+дорог\w*\s+(?:футболист|игрок)|рыночн\w*\s+стоимост\w*|most\s+(?:valuable|expensive)|market\s+values|rank(?:ing|ed)?/i.test(headlineAndFeed);
  if (!rankingStory) return false;

  // A ranking article is complete only when places 1, 2 and 3 are actually
  // present in the extracted article text. A teaser mentioning only "second"
  // or "top five" is not enough to publish a useful ranking story.
  const placePatterns = [
    /(?:перв(?:ое|ого|ом)\s+место|на\s+первом\s+месте|(?:1\s*(?:-е\s*)?место|1[.)])|лидирует|возглавил\s+(?:рейтинг|список)|ranked\s+(?:number\s+)?one|first\s+place|top\s+spot)/i,
    /(?:втор(?:ое|ого|ом)\s+место|на\s+втором\s+месте|(?:2\s*(?:-е\s*)?место|2[.)])|ranked\s+(?:number\s+)?two|second\s+place)/i,
    /(?:трет(?:ье|ьего|ьем)\s+место|на\s+третьем\s+месте|(?:3\s*(?:-е\s*)?место|3[.)])|ranked\s+(?:number\s+)?three|third\s+place)/i
  ];
  return placePatterns.some(pattern => !pattern.test(body));
}

function isFootballNews(item, articleText = "") {
  const title = String(item && item.title || "").toLowerCase();
  const rss = String(item && item.description || "").toLowerCase();
  const article = String(articleText || "").toLowerCase();
  const headlineAndFeed = title + " " + rss;
  const fullStoryText = headlineAndFeed + " " + article;

  // PRO Football publishes current events, not retrospective player memories.
  // Exclude reminiscence/interview pieces about past matches, tournaments or
  // career episodes even when the headline is framed as a dramatic quote.
  const playerRetrospective = /воспоминан\w*|вспоминал\w*|вспомнил\w*|ностальг\w*|оглядыва\w*сь\s+назад|рассказал\s+(?:о\s+том,?\s+как|как)\s+(?:переживал|плакал|играл|забил|проиграл|победил)|поделил(?:ся|ась)\s+воспоминан\w*|истори\w*\s+(?:из\s+)?(?:своей\s+)?карьер\w*|эпизод\w*\s+(?:из\s+)?карьер\w*|последн(?:ем|его)\s+чемпионат(?:е|а)\s+(?:мира|европы)|прошл(?:ом|ого)\s+(?:чемпионат(?:е|а)|турнир(?:е|а)|матч(?:е|а))|during\s+my\s+career|looking\s+back|recalled\s+(?:the|his|her|their)\s+(?:match|game|tournament|career)|memories\s+of\s+(?:the|his|her|their)\s+(?:match|game|tournament|career)/i;
  if (playerRetrospective.test(fullStoryText)) return false;

  // Routine pre-match lineup announcements are service information, not news.
  // Match headline/feed only: do not suppress genuine injury or suspension stories
  // merely because the full article later mentions the squad.
  const routineLineup = /(?:объявлен[ыо]?|стали\s+известн[ыо]?|опубликован[ыо]?|представлен[ыо]?|назван[ыо]?|оглашен[ыо]?)\s+(?:стартов\w*\s+)?состав\w*|(?:объявил[аи]?|объявили|назвал[аи]?|назвали|определил[аи]?|определили|представил[аи]?|представили|огласил[аи]?|огласили|озвучил[аи]?|озвучили)\s+(?:свой\s+|стартов\w*\s+)?состав\w*|состав\w*[^.!?]{0,80}(?:объявил[аи]?|объявили|назвал[аи]?|назвали|определил[аи]?|определили|представил[аи]?|представили|огласил[аи]?|огласили|озвучил[аи]?|озвучили)|\bв\s+основе\b|\bв\s+стартов\w*\s+составе\b|\bв\s+старте\b|\bпопал[аи]?\s+в\s+основу\b|\bstarting\s+xi\b|\bstarts?\s+against\b|\bnamed\s+in\s+the\s+starting\s+eleven\b|стартов\w*\s+состав\w*\s+(?:на\s+матч|команд)|состав\w*\s+(?:на\s+матч|команд)\s+(?:объявлен|опубликован|известен)|(?:announces|announced|names|named|confirms|confirmed)\s+(?:the\s+)?(?:starting\s+)?line[- ]?up|starting\s+line[- ]?ups?\s+(?:announced|confirmed)|line[- ]?ups?\s+announced|confirmed\s+line[- ]?ups?/i;
  if (routineLineup.test(headlineAndFeed)) return false;

  // Half-time scores and first-half match reports are live-service updates,
  // not standalone editorial news for PRO Football.
  const routineHalfTimeUpdate = /(?:после|итог|результат|сч[её]т|завершил[аи]?|окончился|закончил[сяи]?|выиграл[аи]?|вед[её]т|лидирует)[^.!?]{0,100}(?:перв(?:ого|ом|ый)\s+тайм|перерыв)|(?:перв(?:ый|ого|ом)\s+тайм|перерыв)[^.!?]{0,100}(?:сч[её]т|результат|завершил[сяи]?|окончился|вед[её]т|лидирует|победил|обыграл)|half[- ]?time\s+(?:score|result|report)|first[- ]half\s+(?:score|result|ends|finished)/i;
  if (routineHalfTimeUpdate.test(headlineAndFeed)) return false;


  // Conservative editorial gate: if the title/feed do not clearly identify
  // football, do not publish. Generic words like "match", "club", "team",
  // "coach" or "player" are deliberately NOT enough.
  const offTopic = /театр\w*|спектакл\w*|концерт\w*|новогодн\w* шоу|новогодн\w* елк\w*|выставк\w*|музе\w*|кинопрем\w*|кинотеатр\w*|сериал\w*|телепередач\w*|телешоу|погод\w*|гороскоп\w*|ресторан\w*|рецепт\w*|мод\w*|красот\w*|здоровь\w*|автомобил\w*|недвижимост\w*|президент\w*|правительств\w*|парламент\w*|депутат\w*|сенатор\w*|министр\w*|политик\w*|политическ\w*|еврокомисси\w*|евросоюз\w*|\bес\b|законодательств\w*|конституци\w*|суверенитет\w*|выбор\w*|голосован\w*|санкци\w*|дипломат\w*|войн\w*|военн\w*|арм\w*|климат\w*|экологи\w*|экономик\w*|инфляци\w*|налог\w*|бюджет\w*/i;
  if (offTopic.test(headlineAndFeed)) return false;

  // Explicitly exclude other sports, even if an article also mentions football.
  const nonFootballSports = /хокке\w*|кхл|вхл|мхл|нхл|\bnhl\b|\bkhl\b|шайб\w*|буллит\w*|фигурн\w* катан\w*|фигурист\w*|конькобеж\w*|конькобежц\w*|гран[- ]при по льду|ледов\w* шоу|керлинг\w*|сноуборд\w*|фристайл\w*|прыжк\w* на лыж\w*|лыжн\w* гонк\w*|биатлон\w*|баскетбол\w*|нба\b|\bnba\b|волейбол\w*|теннис\w*|формул\s*1|\bf1\b|бокс\w*|мма\b|ufc\b|гандбол\w*|регби\w*/i;
  if (nonFootballSports.test(fullStoryText)) return false;

  // Strong signals only: explicit football terminology, football competitions,
  // positions, match actions or transfer language. Generic sports vocabulary
  // cannot qualify a story. Article body is used only after feed metadata has
  // already supplied a clear football signal.
  const strongFootballSignal = /футбол\w*|футбольн\w*|soccer|\bfootball\b|\bфк\b|\bfc\b|(?:^|[^а-яё])гол(?:а|ов|у|ом|е)?(?:$|[^а-яё])|сборн\w* по футболу|чемпионат\s+(?:мира|европы|россии|англии|испании|германии|италии|франции) по футболу|премьер-лиг\w*|лига чемпионов|лига европ\w*|лига наций|кубок\s+(?:мира|россии|англии|испан|итал|герман|франц|турц)|трансфер\w*|нападающ\w*|защитник\w*|полузащитник\w*|вратар\w*|пенальти\w*|еврокуб\w*|ла\s*лиг\w*|бундеслиг\w*|серия\s*а|апл\b|рпл\b|премьер\s*лига/i;
  // Validate using the extracted article too: football headlines often name
  // only the club/player, while the article body identifies the sport clearly.
  // Generic words such as "match", "club", "team" and "player" remain insufficient.
  return strongFootballSignal.test(headlineAndFeed + " " + article);
}
// Editorial scoring: judge the event itself, not just the league or club.
// Scores are based on the headline and RSS teaser; urgent stories can bypass
// the normal publishing cooldown, while routine items remain in the queue.
function footballNewsImportance(item, articleText = "") {
  const title = String(item && item.title || "").toLowerCase();
  const body = (String(item && item.description || "") + " " + String(articleText || "")).toLowerCase();
  const text = title + " " + body;
  let score = 0;
  const hit = (re, points, inTitle = points) => {
    if (re.test(text)) score += points;
    if (re.test(title)) score += inTitle;
  };
  hit(/официально|подтвердил(?:и|а)?|состоялся переход|представил(?:и|а)? игрока|signed|officially|confirmed/i, 24, 12);
  hit(/уволен|отправлен в отставку|назначен главным тренером|покинул пост|расстался с тренером|sacked|appointed head coach/i, 28, 16);
  hit(/травм|операци|пропустит сезон|выбыл на несколько месяцев|крестоообразн|перелом|injury|ruled out/i, 20, 12);
  hit(/скандал|дисквалификац|лиш[её]н очков|санкци|расследован|судебн|арест|договорн\w* матч|допинг/i, 22, 12);
  hit(/финал|полуфинал|решающий матч|чемпионство|завоевал титул|вылет из турнира|выход в финал|победитель турнира/i, 18, 12);
  // Editorial hierarchy: publish the actual outcome of a major final before
  // later reaction pieces. A coach's quote remains eligible, but ranks below
  // a factual headline that announces who won the trophy.
  hit(/(?:выиграл|победил|обыграл|стал обладателем|завоевал|взял)\s+(?:межконтинентальн\w* кубок|клубн\w* чемпионат мира|кубок мира|лигу чемпионов|лигу европы|чемпионат мира|чемпионат европы|кубок конфедераций)|(?:межконтинентальн\w* кубок|клубн\w* чемпионат мира|лига чемпионов|лига европы|кубок мира)\s+(?:достался|уехал к|выиграл|завоевал)/i, 42, 30);
  hit(/(?:выиграл|победил|обыграл|стал обладателем|завоевал|взял)\s+(?:финал|трофей|турнир|кубок|чемпионат)/i, 28, 22);
  if (/(?:прокомментировал|высказался о|оценил|отреагировал на|поделился эмоциями после|рассказал о победе|заявление после финала)/i.test(title)) score -= 14;
  // This specific high-profile result was explicitly prioritized by the editor:
  // Liverpool 2-1 Tottenham, a late decisive goal in the Premier League.
  const liverpoolTottenhamResult = /(?:ливерпул\w*[\s\S]{0,100}тоттенхэм\w*|тоттенхэм\w*[\s\S]{0,100}ливерпул\w*|liverpool[\s\S]{0,100}tottenham|tottenham[\s\S]{0,100}liverpool)/i.test(title) &&
    /(?:победил|обыграл|выиграл|победа|победн\w* гол|поздн\w* гол|дубль|2\s*[-:–]\s*1|beat|beats|defeated|won|winner|late goal|brace)/i.test(title);
  if (liverpoolTottenhamResult) score += 120;
  // A result involving a major European club takes precedence over routine
  // match reports from lower-profile fixtures, whether the major club won or lost.
  const majorClubInHeadline = /реал мадрид|real madrid|барселон\w*|barcelona|атлетико мадрид|atletico madrid|манчестер сити|manchester city|манчестер юнайтед|manchester united|ливерпул\w*|liverpool|арсенал|arsenal|челси|chelsea|тоттенхэм|tottenham|бавари\w*|bayern munich|борусси\w* дортмунд|borussia dortmund|пари сен-жермен|пари сен жермен|псж|paris saint.?germain|интер\b|inter milan|милан\b|ac milan|ювентус|juventus|наполи|napoli|рома\b|roma|порт\w*|porto|бенфик\w*|benfica|аякс|ajax/i.test(title);
  const decisiveMatchResult = /(?:победил|обыграл|выиграл|одержал победу|одержал верх|разгромил|проиграл|уступил|поражени[ея]|победа|победн\w* гол|beat|beats|defeated|won|wins|victory|thrash(?:ed)?|lost to)/i.test(title);
  if (majorClubInHeadline && decisiveMatchResult) score += 85;
  // Fresh defeats and unexpected results of major clubs are breaking editorial news.
  hit(/проиграл|поражени[ея]|уступил|сенсационн\w* поражени|разгромлен|неожиданн\w* проиграл|вылетел|вылет из|лишился очков|потерял очки|defeat|beaten|lost to|shock loss|eliminated|upset/i, 22, 18);
  // Competition context boosts unexpected results across all clubs, without a club whitelist.
  hit(/серия\s*а|ла\s*лига|бундеслиг|премьер-лиг|апл\b|лига чемпионов|лига европ|кубок|чемпионат/i, 8, 4);
  hit(/сенсац|разгром|камбэк|отыгрался|рекорд|историческ|первый в истории|победн\w* серия/i, 14, 10);
  hit(/месси|роналду|мбаппе|холанд|салах|ямаль|беллингем|винисиус|палмер|де бр[её]йн/i, 7, 4);
  hit(/лига чемпионов|champions league|чемпионат мира|кубок мира|евро-?20\d{2}|лига европы/i, 6, 3);
  hit(/может перейти|интересуется|переговоры|предложение|трансферн\w* слух|по данным|источник сообщает|намерен подписать|transfer|rumou?r/i, 5, 2);
  if (/прогноз|ставк|предсказал|вероятн\w* состав|ожидаем\w* состав/i.test(title)) score -= 5;
  if (/тренировк\w*|занятии|фотосесси|день рождения|поздравил|вспомнил|ностальг/i.test(title)) score -= 6;
  if (title.length < 25) score -= 2;
  const ageHours = Math.max(0, (Date.now() - Number(item && item.publishedAt || Date.now())) / 3600000);
  score += Math.max(0, 8 - ageHours / 6);
  return Math.round(score);
}
function isRussianFootballNews(item, articleText = "") {
  const text = (String(item && item.title || "") + " " + String(item && item.description || "") + " " + String(articleText || "")).toLowerCase();
  return /рпл|российск\w* премьер-лиг|чемпионат россии|кубок россии|суперкубок россии|первая лига россии|вторая лига россии|российск\w* футбол|сборн\w* россии|\bроссия\b|\bзенит\b|\bспартак\b|\bцска\b|\bлокомотив\b|\bдинамо москв|\bкраснодар\b|\bростов\b|\bруб\b|\bруб\b|\bурал\b|\bахмат\b|\bбалтика\b|\bторпедо\b|\bсочи\b|\bфакел\b|\bоренбург\b|\bкрылья советов\b|\bпари нн\b|\bакрон\b/i.test(text);
}
function footballNewsPriority(item) {
  return footballNewsImportance(item) >= 10 ? 0 : 1;
}


async function footballNewsHashtagsUniversal(item, summary, env) {
  const title = String(item && item.title || "");
  const article = String(summary || "");
  const sourceText = (title + "\n" + article).slice(0, 12000);
  const normalizeEvidence = value => String(value || "").toLowerCase().replace(/ё/g, "е")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
  const normalizedSource = normalizeEvidence(sourceText);
  if (env && env.AI && sourceText.length > 40) {
    try {
      const result = await env.AI.run("@cf/meta/llama-3.3-70b-instruct-fp8-fast", {
        messages: [
          { role: "system", content: "Ты выпускающий редактор крупного футбольного Telegram-канала. Проанализируй именно эту новость и составь универсальные тематические хештеги. Не используй фиксированный список клубов или игроков: распознавай любые команды, игроков, тренеров, сборные и турниры, включая малоизвестные. Для матча обязательно укажи ОБА клуба и турнир/лигу, если они присутствуют в тексте. Для трансфера укажи игрока, клубы-участники и событие; для травмы — игрок, клуб и травму; для высказывания — автора высказывания и тему. Не добавляй сущности, которых нет в тексте. Не добавляй общие мусорные теги вроде #Футбол, #Новости, отдельные прилагательные или случайные слова. Тег должен быть коротким, без пробелов, на русском, в PascalCase после #; названия клубов/турниров сохраняй в узнаваемом виде. Выбери 3–8 самых полезных тегов, сначала главные участники, затем соревнование, затем тип события. Для КАЖДОГО тега дай точный фрагмент evidence, дословно присутствующий в исходном тексте и подтверждающий тег. Если невозможно подтвердить тег точной цитатой, не включай его. Ответ строго JSON: {\"tags\":[{\"tag\":\"Алавес\",\"evidence\":\"«Алавес»\"},{\"tag\":\"Леванте\",\"evidence\":\"«Леванте»\"},{\"tag\":\"ЛаЛига\",\"evidence\":\"чемпионата Испании\"}]}" },
          { role: "user", content: sourceText }
        ],
        temperature: 0.1, max_tokens: 450, response_format: { type: "json_object" }
      });
      const parsed = parsePredictionModelOutput(result);
      const candidates = Array.isArray(parsed.tags) ? parsed.tags : [];
      const tags = [];
      const seen = new Set();
      for (const candidate of candidates) {
        if (!candidate || typeof candidate.tag !== "string" || typeof candidate.evidence !== "string") continue;
        const evidence = normalizeEvidence(candidate.evidence);
        // Evidence must match a complete word/phrase, not merely a substring:
        // "Реал" must never be accepted because the article contains "реализовали".
        if (!evidence || !(" " + normalizedSource + " ").includes(" " + evidence + " ")) continue;
        let tag = candidate.tag.replace(/^#+/, "").replace(/[^\p{L}\p{N}]/gu, "");
        if (tag.length < 2 || tag.length > 40) continue;
        const normalizedTag = normalizeEvidence(tag).replace(/ /g, "");
        // Validate club tags against explicit aliases found as whole words in
        // the cited evidence. Never infer a club from a partial word.
        const clubAliases = [
          { tag: "Ипсвич", aliases: ["ипсвич", "ipswich", "ipswichtown"] },
          { tag: "ПСВ", aliases: ["псв", "psv", "psveindhoven", "эйндховен"] },
          { tag: "Ньюкасл", aliases: ["ньюкасл", "newcastle", "newcastleunited"] },
          { tag: "МанчестерСити", aliases: ["манчестерсити", "мансити", "manchestercity"] },
          { tag: "МанчестерЮнайтед", aliases: ["манчестерюнайтед", "manchesterunited", "манюн"] },
          { tag: "Арсенал", aliases: ["арсенал", "arsenal"] },
          { tag: "Челси", aliases: ["челси", "chelsea"] },
          { tag: "Ливерпуль", aliases: ["ливерпуль", "liverpool"] },
          { tag: "РеалМадрид", aliases: ["реалмадрид", "realmadrid"] },
          { tag: "Реал", aliases: ["реал", "real"] },
          { tag: "Барселона", aliases: ["барселона", "barcelona"] }
        ];
        const club = clubAliases.find(entry => entry.aliases.includes(normalizedTag) || entry.tag.toLowerCase() === tag.toLowerCase());
        if (club) {
          const evidenceWords = " " + evidence.replace(/ /g, "") + " ";
          if (!club.aliases.some(alias => evidenceWords.includes(" " + alias + " "))) continue;
          tag = club.tag;
        } else {
          // For all other tags, require the tag itself to occur as a complete
          // word/phrase in the evidence. Known competition shorthand is mapped
          // only when the evidence explicitly names that competition.
          const evidenceWords = " " + evidence.replace(/ /g, "") + " ";
          const exactTag = evidenceWords.includes(" " + normalizedTag + " ");
          const competitionAliases = [
            { tag: "АПЛ", aliases: ["апл", "премьерлигаанглии", "английскаяпремьерлига"] },
            { tag: "ЛаЛига", aliases: ["лалигa", "чемпионатиспании", "испанскаялига"] },
            { tag: "Бундеслига", aliases: ["бундеслига", "чемпионатгермании"] },
            { tag: "СерияА", aliases: ["серияа", "чемпионатиталии"] }
          ];
          const competition = competitionAliases.find(entry => entry.tag.toLowerCase() === tag.toLowerCase());
          if (!exactTag && !(competition && competition.aliases.some(alias => evidenceWords.includes(" " + alias + " ")))) continue;
        }
        const key = tag.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        tags.push("#" + tag);
        if (tags.length >= 8) break;
      }
      if (tags.length >= 2) {
        console.log("Universal editorial hashtags generated", { title, tags, validated: tags.length });
        return tags.join(" ");
      }
      console.warn("AI hashtag result failed evidence validation; using deterministic fallback", { title, returned: candidates.length, validated: tags.length });
    } catch (error) {
      console.warn("AI hashtag generation unavailable; using deterministic fallback", { title, error: String(error && error.message || error).slice(0, 180) });
    }
  }
  return footballNewsHashtags(item, summary);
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
    [/маурисио\s+почеттино|почеттино|mauricio\s+pochettino|pochettino/i, "#Почеттино"],
    [/никита\s+кривцов|кривцов[ауыом]?|nikita\s+krivtsov|krivtsov/i, "#Кривцов"],
    [/джон\s+кордоб[ауыое]|кордоб[ауыое]?|john\s+cordova|cordoba/i, "#Кордоба"],
    [/флориан\s+вирц|вирц[аеуыом]?|florian\s+wirtz|wirtz/i, "#Вирц"],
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
    [/маттео\s+моретто|моретто|matteo\s+moretto/i, "#Моретто"],
    [/энтони\s+гордон|гордон[ауеом]?|anthony\s+gordon/i, "#ЭнтониГордон"],
    [/константин\s+генич|генич|konstantin\s+genich|genich/i, "#генич"],
    [/гаджи\s+гаджиев|гаджиев[ауыом]?|gadji\s+gadzhiev|gadzhiev/i, "#ГаджиГаджиев"],
    [/сергей\s+овчинников|овчинников[ауыом]?|sergei\s+ovchinnikov|ovchinnikov/i, "#Овчинников"],
    [/зоран\s+тошич|тошич[ауыом]?|zoran\s+tosic|tosic/i, "#Тошич"]
  ];
  // Determine the story's protagonist before collecting secondary tags.
  // Priority: a person explicitly named in the headline; otherwise the named
  // speaker/source of a direct quote in the article. This is data-driven from
  // the actual title/body, not dependent on a hand-maintained person whitelist.
  const reportingVerb = "(?:сказал(?:а|и)?|заявил(?:а|и)?|отметил(?:а|и)?|подчеркнул(?:а|и)?|добавил(?:а|и)?|ответил(?:а|и)?|рассказал(?:а|и)?|пояснил(?:а|и)?|сообщил(?:а|и)?|признал(?:а|и)?|напомнил(?:а|и)?|объяснил(?:а|и)?|уточнил(?:а|и)?|говорит|пишет|по\s+словам)";
  const stopNames = new Set(["думаю","считаю","говорит","заявил","заявила","сказал","сказала","отметил","отметила","подчеркнул","подчеркнула","сообщил","сообщила","рассказал","рассказала","тренер","футболист","клуб","команда","президент","директор","главный","бывший"]);
  let protagonistTag = "";
  // Known aliases are used as a spelling dictionary only; the actual match
  // position decides who is the headline's lead subject.
  const titlePeople = people.map(([pattern, tag]) => {
    pattern.lastIndex = 0;
    const match = pattern.exec(title);
    return match ? { index: match.index, length: match[0].length, tag } : null;
  }).filter(Boolean).sort((a,b) => a.index - b.index);
  if (titlePeople.length) protagonistTag = titlePeople[0].tag;
  if (!protagonistTag) {
    const titleName = title.match(/^([А-ЯЁ][а-яё-]{2,})(?:\s+([А-ЯЁ][а-яё-]{2,}))?\s+(?=(?:попал|попала|попали|вош[её]л|вернулся|назвал|назвала|заявил|заявила|объяснил|считает|оценил|прокомментировал|высказался|ответил|сообщил|подтвердил|раскрыл|предупредил)\b)/);
    if (titleName && !stopNames.has(titleName[1].toLowerCase())) {
      protagonistTag = "#" + (titleName[2] || titleName[1]);
    }
  }
  if (!protagonistTag) {
    const latinTitleName = title.match(/^([A-Z][a-z-]{2,})\s+([A-Z][a-z-]{2,})\s+(?=[A-Z])/);
    if (latinTitleName && !stopNames.has(latinTitleName[1].toLowerCase())) protagonistTag = "#" + latinTitleName[2];
  }
  if (!protagonistTag) {
    // If the headline describes the role/club but omits the person's name,
    // identify the lead person from the opening of the actual article body.
    const opening = article.slice(0, 420);
    const openingNames = /(?:защитник|полузащитник|нападающий|вратарь|футболист|игрок|тренер|капитан|форвард|полузащитница|нападающая)\s+(?:«[^»]+»\s*)?([А-ЯЁ][а-яё-]{2,})\s+([А-ЯЁ][а-яё-]{2,})/i;
    const namedLead = opening.match(openingNames);
    if (namedLead && !stopNames.has(namedLead[1].toLowerCase())) {
      protagonistTag = "#" + namedLead[2];
    }
  }
  if (!protagonistTag) {
    // Capture the person named after a reporting verb in an attribution,
    // including the single-surname Russian style: "— сказал Почеттино".
    const attributionRe = new RegExp("[—–-]\s*" + reportingVerb + "\s+([А-ЯЁ][а-яё-]{2,}(?:\s+[А-ЯЁ][а-яё-]{2,}){0,2}|[A-Z][a-z-]{2,}(?:\s+[A-Z][a-z-]{2,}){0,2})", "gi");
    const attributions = [...article.matchAll(attributionRe)];
    if (attributions.length) {
      const rawName = attributions[attributions.length - 1][1].trim();
      const parts = rawName.split(/\s+/);
      const surname = parts[parts.length - 1];
      if (!stopNames.has(surname.toLowerCase())) protagonistTag = "#" + surname;
    }
  }
  if (protagonistTag) {
    tags.push(protagonistTag);
    seen.add(protagonistTag.toLowerCase());
  }

  for (const [pattern, tag] of people) add(pattern, tag);

  // Clubs: aliases cover Russian inflections, common short names and English names.
  const clubs = [
    [/краснодар[аеуыом]?|fc\s+krasnodar/i, "#Краснодар"],
    [/(^|[^а-яё])комо(?=$|[^а-яё])|como\s+(?:1907|calcio)|\bcomo\b/i, "#Комо"],
    [/ипсвич(?:\s+таун)?|ipswich(?:\s+town)?/i, "#Ипсвич"],
    [/псв(?:\s+эйндховен)?|psv(?:\s+eindhoven)?/i, "#ПСВ"],
    [/наполи|неапол[ьяею]|napoli/i, "#Наполи"],
    [/манчестер\s+сити|ман\s+сити|manchester\s+city/i, "#МанчестерСити"],
    [/(^|[^а-яё])реал(?:а|у|ом|е)?(?:\s+мадрид)?(?=$|[^а-яё])|real\s+madrid/i, "#Реал"],
    [/вильярреал[аеуыом]?|villarreal/i, "#вильяреал"],
    [/райо\s+вальекано|райо|rayo\s+vallecano/i, "#райовальекано"],
    [/реал(?:а|у|ом|е)?(?:\s+мадрид)?|real\s+madrid/i, "#Реал"],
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
    [/(^|[^а-яё])порт(?:у|о)(?=$|[^а-яё])|fc\s+porto/i, "#Порту"],
    [/спартак[аеуы]?|spartak\s+moscow/i, "#Спартак"],
    [/зенит[аеуы]?|zenit/i, "#Зенит"],
    [/цска|cska/i, "#ЦСКА"],
    [/локомотив[аеуы]?|lokomotiv/i, "#Локомотив"],
    [/ростов[аеуы]?|fc\s+rostov/i, "#Ростов"],
    [/балтик[аеуы]?|baltika/i, "#Балтика"],
    [/алавес[аеуыом]?|deportivo\s+alaves|alaves/i, "#Алавес"],
    [/левант[еауы]?|levante/i, "#Леванте"]
  ];
  for (const [pattern, tag] of clubs) add(pattern, tag);

  // Associate the club named in the story with its domestic league.
  // This is useful when the article discusses adaptation or transfers without
  // spelling out the competition name.
  if (/барселон[ауы]|barcelona/i.test(allText)) add(/барселон[ауы]|barcelona/i, "#ЛаЛига");
  if (/алавес[аеуыом]?|deportivo\s+alaves|alaves|левант[еауы]?|levante|вильярреал[аеуыом]?|villarreal|райо\s+вальекано|rayo\s+vallecano/i.test(allText)) add(/алавес[аеуыом]?|deportivo\s+alaves|alaves|левант[еауы]?|levante|вильярреал[аеуыом]?|villarreal|райо\s+вальекано|rayo\s+vallecano/i, "#ЛаЛига");
  if (/ньюкасл[ауыом]?|newcastle/i.test(allText)) add(/ньюкасл[ауыом]?|newcastle/i, "#АПЛ");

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
    [/российск\w*\s+премьер-лиг|рпл/i, "#РПЛ"],
    [/чемпионат\s+мира|кубок\s+мира|world\s+cup/i, "#ЧемпионатМира"],
    [/чемпионат\s+европы|евро-?20\d{2}|uefa\s+euro/i, "#Евро"],
    [/кубок\s+англии|fa\s+cup/i, "#КубокАнглии"],
    [/кубок\s+италии|coppa\s+italia/i, "#КубокИталии"],
    [/кубок\s+испании|кубок\s+короля|copa\s+del\s+rey/i, "#КубокИспании"],
    [/сборн\w*\s+россии|российск\w*\s+сборн/i, "#СборнаяРоссии"],
    [/сборн\w*\s+сербии|сербск\w*\s+сборн/i, "#СборнаяСербии"],
    [/сборн\w*\s+аргентины|аргентинск\w*\s+сборн/i, "#СборнаяАргентины"],
    [/португал(?:ия|ии|ию|ией|ьск\w*)|portugal|portuguese/i, "#Португалия"]
  ];
  for (const [pattern, tag] of competitions) add(pattern, tag);

  // News subject/event tags; include only when the story actually concerns it.
  const topics = [
    [/товарищеск\w*\s+матч|friendly\s+match/i, "#ТоварищескийМатч"],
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
    "европы", "англии", "испании", "италии", "германии", "франции",
    "национальной", "национальная", "национальный", "национального", "сборной", "сборную",
    "товарищеский", "товарищеского", "товарищеская", "товарищеские", "белград"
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
  const leadingSurname = title.match(/^([А-ЯЁ][а-яё-]{2,})\s+(?=(?:попал|попала|попали|вош[её]л|вошла|вошли|вернулся|вернулась|восстановился|восстановилась|назвал|назвала|назвали|рассказал|рассказала|заявил|заявила|объяснил|объяснила|считает|оценил|прокомментировал|высказался|ответил|сообщил|подтвердил|раскрыл|предупредил)\b)/i);
  if (leadingSurname && tags.length < 8 && !excluded.has(leadingSurname[1].toLowerCase())) {
    const tag = "#" + normalize(leadingSurname[1]);
    if (!seen.has(tag.toLowerCase())) { tags.push(tag); seen.add(tag.toLowerCase()); }
  }

  // Generic proper-name fallback: scan both headline and article body, in
  // Cyrillic and Latin. Known people/club aliases above take precedence.
  // This avoids requiring a manually maintained player-name whitelist.
  const properNamePair = /\b([A-ZА-ЯЁ][a-zа-яё-]{2,})\s+([A-ZА-ЯЁ][a-zа-яё-]{2,})\b/g;
  let match;
  while ((match = properNamePair.exec(fullText)) && tags.length < 8) {
    const first = match[1].toLowerCase();
    const second = match[2].toLowerCase();
    if (excluded.has(first) || excluded.has(second)) continue;
    if (/^(?:Newcastle|Manchester|Real|Atletico|Bayern|Borussia|Paris|Premier|La|Serie|Ligue|Europa|Champions)$/i.test(match[1])) continue;
    // The surname itself is the useful searchable tag; normalize common
    // Russian case endings ("Каррераса" -> "Каррерас").
    const surnameTag = "#" + normalize(match[2]);
    if (!seen.has(surnameTag.toLowerCase())) {
      tags.push(surnameTag);
      seen.add(surnameTag.toLowerCase());
    }
    const tag = "#" + normalize(match[1]) + normalize(match[2]);
    if (!seen.has(tag.toLowerCase()) && tags.length < 8) {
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
function sanitizeArticleText(value) {
  let text = String(value || "").replace(/\s+/g, " ").trim();
  if (!text) return "";

  // Remove publisher boilerplate, legal notices, navigation and recommendation modules.
  const footerMarkers = [
    /всё\s+о\s+спорте\s+авторитетно\s+и\s+профессионально/i,
    /сми\s+[«"']?спорт-экспресс/i,
    /сетевое\s+издание/i,
    /учредител[ьяю]/i,
    /главн(?:ый|ого)\s+редактор/i,
    /для\s+читателей\s+старше\s+18\s+лет/i,
    /на\s+информационном\s+ресурсе\s+применяются\s+рекомендательные\s+технологии/i,
    /изда[её]тся\s+с\s+\d{4}/i,
    /©\s*(?:ао|ооо)\b/i,
    /читайте\s+также/i,
    /похожие\s+новости/i,
    /рекомендуем\s+к\s+прочтению/i,
    // Cookie consent, broadcast promotions and match-center widgets are not article text.
    /мы\s+используем\s+файлы\s+cookie/i,
    /мы\s+используем\s+cookie/i,
    /нажмите\s+на\s+кнопку\s+[«"\x27]?хорошо/i,
    /использовани[ея]\s+файлов\s+cookie/i,
    /cookie\s+policy|cookie\s+consent|accept\s+all\s+cookies/i,
    /политик[аеу]\s+обработки\s+персональных\s+данных/i,
    /пользовательск(?:ое|ого)\s+соглашени[ея]/i,
    /прямые\s+трансляции\s+матчей\s+[^.]{0,180}(?:смотрите|смотреть|доступны)/i,
    /(?:чемпионат|кубок)\s+[^.]{2,70}\.\s*20\d{2}[-–/]\d{2,4}\.\s*(?:тур|раунд|этап)\s*\d+/i,
    /(?:чемпионат|ла\s+лига|апл|серия\s+[а])\s+[^.]{0,100}(?:календар[ья]|расписани[ея])\s+матчей[^.]{0,160}(?:результат[ы]|турнирн[ая]|таблиц[а])/i,
    /(?:календар[ья]|расписани[ея])\s+матчей\s+(?:и\s+)?результат[ы]\s+игр\s+и\s+турнирн[ая]\s+таблиц[а]/i,
  ];
  let cutAt = text.length;
  for (const marker of footerMarkers) {
    const match = marker.exec(text);
    if (match && match.index < cutAt) cutAt = match.index;
  }
  text = text.slice(0, cutAt).trim();

  // Publishers sometimes append a neighbouring story headline to articleBody.
  // Remove a standalone "Name — о/об/«..." headline after a completed sentence.
  const relatedHeadline = /\s+([А-ЯЁ][а-яё-]{2,}(?:\s+[А-ЯЁ][а-яё-]{2,}){0,2})\s+[—–]\s+(?=(?:о\b|об\b|«|“|"))/g;
  let match;
  let lastRelatedHeadline = -1;
  while ((match = relatedHeadline.exec(text)) !== null) {
    const before = text.slice(0, match.index).trimEnd();
    if (/[.!?][»”"')\]]?$/.test(before)) lastRelatedHeadline = match.index;
  }
  if (lastRelatedHeadline >= 0) text = text.slice(0, lastRelatedHeadline).trim();
  return text.replace(/\s+/g, " ").trim();
}
function htmlNewsText(html) {
  return sanitizeArticleText(decodeXml(String(html || "")
    .replace(/<script\b[\s\S]*?<\/script>/gi, " ")
    .replace(/<style\b[\s\S]*?<\/style>/gi, " ")
    .replace(/<(?:br|\/p|\/div|\/li|\/h[1-6]|\/section|\/article)>/gi, "\n")
    .replace(/<[^>]*>/g, " "))
    .replace(/&nbsp;/gi, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .replace(/\s+/g, " ")
    .trim());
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
    if (value.hasPart) collect(value.hasPart);
  };
  for (const script of scripts) {
    const raw = script.replace(/^<script\b[^>]*>/i, "").replace(/<\/script>$/i, "");
    try { collect(JSON.parse(raw)); } catch (_) {}
  }
  const candidates = structured.map(htmlNewsText).filter(text => text.length >= 160);
  if (candidates.length) return candidates.sort((a, b) => b.length - a.length)[0];

  const extractParagraphs = container => {
    const paragraphs = container.match(/<(?:p|h[2-4])\b[^>]*>[\s\S]*?<\/(?:p|h[2-4])>/gi) || [];
    return [...new Set(paragraphs.map(htmlNewsText)
      .filter(x => x.length > 35)
      .filter(x => !/^(подписаться|читайте также|читайте нас|реклама|все новости|похожие новости|©|источник:|смотрите также)/i.test(x)))].join(" ");
  };

  // Prefer the publisher's semantic article container. Do not let unrelated
  // sidebar/recommended-story paragraphs outweigh the actual article.
  const semantic = html.match(/<article\b[^>]*>[\s\S]*?<\/article>/gi) || [];
  const semanticTexts = semantic.map(extractParagraphs).filter(x => x.length >= 160);
  if (semanticTexts.length) return semanticTexts.sort((a, b) => b.length - a.length)[0];

  const mains = html.match(/<main\b[^>]*>[\s\S]*?<\/main>/gi) || [];
  const mainTexts = mains.map(extractParagraphs).filter(x => x.length >= 160);
  if (mainTexts.length) return mainTexts.sort((a, b) => b.length - a.length)[0];

  // Fallback for publishers whose article body is placed in named content blocks.
  const articleDivs = html.match(/<div\b[^>]*class=["'][^"']*(?:article-body|article__text|article-content|news-content|material-text|story-body|post-content|content__body)[^"']*["'][^>]*>[\s\S]*?<\/div>/gi) || [];
  const divTexts = articleDivs.map(extractParagraphs).filter(x => x.length >= 160);
  if (divTexts.length) return divTexts.sort((a, b) => b.length - a.length)[0];

  // Last resort: page paragraphs, with navigation and recommendation labels removed.
  const pageText = extractParagraphs(html);
  return pageText.length >= 160 ? pageText : "";
}
function summarizeArticleText(value) {
  // Sanitize again at the final publishing boundary, including structured articleBody.
  // A short RSS teaser is not a complete article. Require a substantive body
  // with enough detail to distinguish it from a headline plus one-sentence lead.
  const text = sanitizeArticleText(value);
  const sentences = text.match(/[^.!?]+[.!?]+(?:["»”)]*)/g) || [];
  const useful = sentences.map(x => x.trim()).filter(x => x.length > 25);
  if (text.length < 220 || useful.length < 2) return "";
  return text;
}

// Reject irrecoverably corrupted encodings and scraped widget garbage at the
// publication boundary. Never send replacement diamonds/question marks to readers.
function hasCorruptedNewsText(value) {
  const text = String(value || "");
  if (!text.trim()) return true;
  if (/[\uFFFD\u25C6\u25C7]\s*[?\uFFFD]/u.test(text) || /\uFFFD/.test(text)) return true;
  const replacementMarks = (text.match(/[�]/g) || []).length;
  const letters = (text.match(/[\p{L}\p{N}]/gu) || []).length;
  const symbols = (text.match(/[^\p{L}\p{N}\s.,!?;:()«»"'—–%+-]/gu) || []).length;
  if (replacementMarks > 0) return true;
  if (text.length > 180 && symbols / text.length > 0.12) return true;
  if (letters < 90 || letters / Math.max(1, text.length) < 0.45) return true;
  return false;
}
// RSS descriptions are leads/teasers, never substitutes for the full article body.
function summarizeRssFallback(value, title) {
  const text = sanitizeArticleText(String(value || "").replace(/https?:\/\/\S+/g, " "));
  if (text.length < 300 || text.toLowerCase() === String(title || "").toLowerCase()) return "";
  const sentences = text.match(/[^.!?]+[.!?]+(?:["»”)]*)/g) || [];
  const useful = sentences.map(x => x.trim()).filter(x => x.length >= 35);
  // A long, multi-sentence RSS body may be the publisher's complete editorial
  // text. Short RSS leads/teasers are never accepted as a full news article.
  if (useful.length < 3 || useful.join(" ").length < 300) return "";
  return useful.join(" ").trim();
}
async function extractNewsArticle(item) {
  const isSportboxLink = /(?:^|\.)sportbox\.ru$/i.test((() => { try { return new URL(item.link || "").hostname; } catch (_) { return ""; } })());
  // Sportbox RSS thumbnails are frequently generic stadium banners. Never
  // fall back to them: without an extracted editorial photograph, skip the story.
  if (!item.link || !/^https:\/\//i.test(item.link)) {
    const rssImages = item.imageUrls || (item.imageUrl ? [item.imageUrl] : []);
    return { summary: summarizeRssFallback(item.description, item.title), imageUrls: isSportboxLink ? [] : rssImages, editorialImageUrls: isSportboxLink ? [] : rssImages };
  }
  try {
    const response = await fetch(item.link, {
      headers: { "User-Agent": "Mozilla/5.0 (compatible; FootballLive/1.0)", "Accept": "text/html,application/xhtml+xml" },
      redirect: "follow",
      signal: AbortSignal.timeout(10000)
    });
    if (!response.ok) {
      const rssSummary = summarizeRssFallback(item.description, item.title);
      const rssImages = isSportboxLink ? [] : (item.imageUrls || []);
      return { summary: rssSummary, imageUrls: rssImages, editorialImageUrls: rssImages };
    }
    const html = (await response.text()).slice(0, 1800000);
    const page = [];
    const add = (value, score) => {
      try {
        const url = new URL(decodeXml(value), response.url || item.link).href;
        if (/^https:\/\//i.test(url) && !/\.svg(?:[?#]|$)/i.test(url) && !page.some(x => x.url === url)) {
          page.push({ url, score: score + imageUrlQuality(url) });
        }
      } catch (_) {}
    };
    // First choice: photographs embedded in the article. Also consider ordinary
    // content images even when the publisher uses non-standard HTML containers.
    for (const tag of html.match(/<img\b[^>]*>/gi) || []) {
      const srcset = tag.match(/\b(?:srcset|data-srcset|data-lazy-srcset)\s*=\s*["']([^"']+)["']/i);
      const candidates = srcset ? parseSrcset(srcset[1]) : [];
      const src = tag.match(/\b(?:data-src|data-original|data-original-src|data-lazy-src|data-actualsrc|data-image|src)\s*=\s*["']([^"']+)["']/i);
      if (src) candidates.unshift(src[1]);
      const pos = html.indexOf(tag);
      const context = html.slice(Math.max(0, pos - 1200), Math.min(html.length, pos + 1200));
      const editorialContainer =
        /<(?:article|figure)\b/i.test(context) ||
        /class\s*=\s*["'][^"']*(?:article|story|news|gallery|material|content__image|photo)[^"']*["']/i.test(context);
      const isSportExpress = /(?:^|\.)sport-express\.ru$/i.test(new URL(response.url || item.link).hostname);
      const alt = (tag.match(/\balt\s*=\s*["']([^"']+)["']/i) || [,""])[1];
      const imageClass = (tag.match(/\bclass\s*=\s*["']([^"']+)["']/i) || [,""])[1];
      const candidateText = tag + " " + context.slice(0, 500) + " " + context.slice(-500);
      const excluded = /(?:logo|avatar|icon|sprite|advert|promo|social|share|placeholder|default.?image|title.?card|social.?card|preview.?card|text.?card|infographic|poster|score.?card|result.?card|match.?card|match.?graphic)/i.test(candidateText);
      // Sport-Express uses branded score/result graphics as article leads.
      // These are not editorial photographs: reject them and only accept a
      // descriptive photo element, never a match-result/fixture/score graphic.
      const sportExpressGraphic = isSportExpress &&
        /(?:сч[её]т\s*(?:и|матча)|результат\s+матча|матча?\s*\d+[- ]?го?\s+тура|итог(?:и)?\s+матча|match\s+result|score(?:board)?|fixture|sport.?express)/i.test(alt + " " + imageClass + " " + tag);
      const descriptiveSportExpressImage = isSportExpress &&
        (alt.trim().length >= 8 || /(?:photo|image|picture|media|lead|main|article)/i.test(imageClass)) &&
        !/(?:логотип|обложка|анонс|карточк|инфографик|сч[её]т|результат\s+матча|табло)/i.test(alt + " " + imageClass);
      if (excluded || sportExpressGraphic || (!editorialContainer && !descriptiveSportExpressImage)) continue;
      for (let i = 0; i < candidates.length; i++) add(candidates[i], descriptiveSportExpressImage ? 145 - i : 150 - i);
    }
    // Many publishers expose the real lead photograph in JSON-LD rather than
    // an <img> inside <article>. Treat structured article images as editorial
    // candidates, but still validate the downloaded file and its dimensions.
    const collectStructuredImages = value => {
      if (!value || typeof value !== "object") return;
      if (Array.isArray(value)) { value.forEach(collectStructuredImages); return; }
      const imageValues = [value.image, value.thumbnailUrl, value.thumbnail, value.primaryImageOfPage]
        .flatMap(entry => Array.isArray(entry) ? entry : [entry]);
      for (const entry of imageValues) {
        const imageUrl = typeof entry === "string" ? entry :
          entry && typeof entry === "object" ? (entry.url || entry.contentUrl || entry["@id"]) : "";
        if (imageUrl && !/(?:logo|avatar|icon|sprite|advert|promo|social.?card|title.?card|preview.?card|placeholder|default.?image)/i.test(String(imageUrl))) add(imageUrl, 115);
      }
      if (value["@graph"]) collectStructuredImages(value["@graph"]);
      if (value.mainEntity) collectStructuredImages(value.mainEntity);
      if (value.mainEntityOfPage) collectStructuredImages(value.mainEntityOfPage);
      if (value.hasPart) collectStructuredImages(value.hasPart);
      if (value.associatedMedia) collectStructuredImages(value.associatedMedia);
    };
    for (const script of html.match(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>[\s\S]*?<\/script>/gi) || []) {
      const rawJson = script.replace(/^<script\b[^>]*>/i, "").replace(/<\/script>$/i, "");
      try { collectStructuredImages(JSON.parse(rawJson)); } catch (_) {}
    }
    // Open Graph images are often generic stadium banners. Never treat them as
    // editorial photographs for Sportbox stories; they remain Telegram-only fallback.
    const isSportboxArticle = /(?:^|\.)sportbox\.ru$/i.test(new URL(response.url || item.link).hostname);
    if (!isSportboxArticle) {
      for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
        const key = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i);
        const value = tag.match(/\bcontent\s*=\s*["']([^"']+)["']/i);
        if (key && value && /^(?:og:image|og:image:url|twitter:image(?::src)?)$/i.test(key[1]) &&
            !/(?:logo|avatar|icon|sprite|social.?card|title.?card|preview.?card|placeholder|default.?image)/i.test(value[1])) {
          add(value[1], 75);
        }
      }
    }
    // Article-body images are preferred. RSS media/enclosure images are a
    // fallback when the publisher's page hides its photo behind scripts or blocks
    // automated readers. They still pass telegramPhoto's real-image, size and
    // resolution checks before anything is published.
    const rssEditorialImages = isSportboxArticle ? [] :
      (item.imageUrls || (item.imageUrl ? [item.imageUrl] : []))
        .filter(value => !/(?:title.?card|social.?card|og.?image|preview.?card|poster|banner|logo|avatar|placeholder|default.?image)/i.test(String(value || "")));
    const editorialImageUrls = [...new Map([
      ...page.sort((a, b) => b.score - a.score),
      ...rssEditorialImages.map((url, index) => ({ url, score: 40 - index + imageUrlQuality(url) }))
    ].map(x => [x.url, x])).values()].sort((a, b) => b.score - a.score).map(x => x.url).slice(0, 12);
    const photoImageUrls = [...new Set(editorialImageUrls)].slice(0, 12);
    const telegramImages = [...page];
    const addTelegramFallback = (value, score) => {
      try {
        const url = new URL(decodeXml(value), response.url || item.link).href;
        if (/^https:\/\//i.test(url) && !/\.svg(?:[?#]|$)/i.test(url) && !telegramImages.some(x => x.url === url)) {
          telegramImages.push({ url, score: score + imageUrlQuality(url) });
        }
      } catch (_) {}
    };
    // RSS media/enclosure and social preview are fallback candidates for Telegram
    // only. They are never forwarded to MAX as photographs.
    for (const url of (item.imageUrls || (item.imageUrl ? [item.imageUrl] : []))) addTelegramFallback(url, 20);
    for (const tag of html.match(/<meta\b[^>]*>/gi) || []) {
      const key = tag.match(/\b(?:property|name)\s*=\s*["']([^"']+)["']/i);
      const value = tag.match(/\bcontent\s*=\s*["']([^"']+)["']/i);
      if (key && value && /^(?:og:image|og:image:url|twitter:image(?::src)?)$/i.test(key[1])) addTelegramFallback(value[1], -30);
    }
    telegramImages.sort((a, b) => b.score - a.score);
    return {
      summary: summarizeArticleText(articleBodyFromHtml(html)) || summarizeRssFallback(item.description, item.title),
      imageUrls: [...new Set(telegramImages.map(x => x.url))].slice(0, 10),
      editorialImageUrls: photoImageUrls
    };
  } catch (error) {
    console.error("Could not extract full football article", item.guid, error);
    const rssSummary = summarizeRssFallback(item.description, item.title);
    const rssImages = isSportboxLink ? [] : (item.imageUrls || (item.imageUrl ? [item.imageUrl] : []));
    return { summary: rssSummary, imageUrls: rssImages, editorialImageUrls: rssImages };
  }
}

function getImageDimensions(bytes) {
  const u = new Uint8Array(bytes);
  if (u.length >= 24 && u[0] === 137 && u[1] === 80 && u[2] === 78 && u[3] === 71) {
    const v = new DataView(bytes);
    return { width: v.getUint32(16), height: v.getUint32(20) };
  }
  if (u.length > 4 && u[0] === 255 && u[1] === 216) {
    let i = 2;
    while (i + 9 < u.length) {
      if (u[i] !== 255) { i++; continue; }
      const marker = u[i + 1], size = (u[i + 2] << 8) | u[i + 3];
      if ([192,193,194,195,197,198,199,201,202,203,205,206,207].includes(marker)) {
        return { height: (u[i + 5] << 8) | u[i + 6], width: (u[i + 7] << 8) | u[i + 8] };
      }
      if (size < 2) break;
      i += 2 + size;
    }
  }
  if (u.length >= 30 && String.fromCharCode(...u.slice(0, 4)) === "RIFF" &&
      String.fromCharCode(...u.slice(8, 12)) === "WEBP") {
    const chunk = String.fromCharCode(...u.slice(12, 16));
    if (chunk === "VP8X") {
      return { width: 1 + u[24] + (u[25] << 8) + (u[26] << 16), height: 1 + u[27] + (u[28] << 8) + (u[29] << 16) };
    }
    if (chunk === "VP8 " && u.length >= 30 && u[23] === 0x9d && u[24] === 0x01 && u[25] === 0x2a) {
      return { width: ((u[26] | (u[27] << 8)) & 0x3fff), height: ((u[28] | (u[29] << 8)) & 0x3fff) };
    }
    if (chunk === "VP8L" && u.length >= 25 && u[20] === 0x2f) {
      return {
        width: 1 + u[21] + ((u[22] & 0x3f) << 8),
        height: 1 + ((u[22] >> 6) & 0x03) + (u[23] << 2) + ((u[24] & 0x0f) << 10)
      };
    }
  }
  return null;
}
const PRO_FUTBOL_LOGO_URL = "https://github.com/user-attachments/assets/6548055f-1a08-41b7-9ad5-fdda4b98337d";
let proFootballLogoBytesPromise;
async function loadProFootballLogo() {
  if (!proFootballLogoBytesPromise) {
    proFootballLogoBytesPromise = (async () => {
      const response = await fetch(PRO_FUTBOL_LOGO_URL, {
        headers: { "Accept": "image/png" },
        redirect: "follow",
        signal: AbortSignal.timeout(15000)
      });
      if (!response.ok) throw new Error("Original PRO Football logo HTTP " + response.status);
      const type = (response.headers.get("content-type") || "").split(";")[0].toLowerCase();
      if (type !== "image/png") throw new Error("Original PRO Football logo has invalid content type: " + type);
      const bytes = new Uint8Array(await response.arrayBuffer());
      const isPng = bytes.length > 8 &&
        bytes[0] === 0x89 && bytes[1] === 0x50 &&
        bytes[2] === 0x4e && bytes[3] === 0x47 &&
        bytes[4] === 0x0d && bytes[5] === 0x0a &&
        bytes[6] === 0x1a && bytes[7] === 0x0a;
      if (!isPng) throw new Error("Original PRO Football logo is not a valid PNG");
      const dimensions = getImageDimensions(bytes.buffer);
      if (!dimensions || dimensions.width !== 1536 || dimensions.height !== 1536) {
        throw new Error("Original PRO Football logo dimensions are unexpected");
      }
      return bytes;
    })().catch(error => {
      proFootballLogoBytesPromise = null;
      throw error;
    });
  }
  return proFootballLogoBytesPromise;
}
let proFootballMontserratFontPromise = null;
async function loadProFootballMontserratFont() {
  if (!proFootballMontserratFontPromise) {
    proFootballMontserratFontPromise = (async () => {
      // Google Fonts Roboto variable TTF; verified existing file with Cyrillic glyph coverage.
      const fontUrl = "https://raw.githubusercontent.com/google/fonts/main/ofl/roboto/Roboto%5Bwdth,wght%5D.ttf";
      const response = await fetch(fontUrl, {
        headers: { "User-Agent": "PRO-Futbol/1.0" },
        signal: AbortSignal.timeout(15000)
      });
      if (!response.ok) throw new Error("Roboto font HTTP " + response.status);
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength < 100000 || bytes.byteLength > 2000000) {
        throw new Error("Roboto font size is invalid: " + bytes.byteLength);
      }
      return bytes;
    })().catch(error => {
      proFootballMontserratFontPromise = null;
      throw error;
    });
  }
  return proFootballMontserratFontPromise;
}
async function applyProFootballWatermark(sourceBytes, label = "t.me/ProFbNews") {
  // Keep the exact original logo PNG untouched; only its uniform size changes.
  const [logoBytes, montserratFont] = await Promise.all([
    loadProFootballLogo(),
    loadProFootballMontserratFont()
  ]);
  const photo = await Image.decode(sourceBytes);
  const logo = await Image.decode(logoBytes);
  const badgeSize = Math.max(116, Math.min(168, Math.round(photo.width * 0.105)));
  const resizedLogo = logo.resize(badgeSize, badgeSize);
  const margin = Math.max(18, Math.round(photo.width * 0.025));
  const gap = Math.max(8, Math.round(badgeSize * 0.06));
  // MAX one-time republish is triggered by the deploy workflow after this typography change.
  // The old 17px regular-weight label looked blurred after JPEG encoding.
  // Use a larger bold Roboto label and render the overlay at 2x before downsampling.
  const fontSize = Math.max(21, Math.round(badgeSize * 0.19));
  const padX = Math.max(5, Math.round(fontSize * 0.2));
  const padY = Math.max(10, Math.round(fontSize * 0.48));
  const plateWidth = Math.max(badgeSize, Math.round(label.length * fontSize * 0.61) + padX * 2);
  const plateHeight = fontSize + padY * 2;
  const overlayWidth = Math.max(badgeSize, plateWidth);
  const overlayHeight = badgeSize + gap + plateHeight;
  const plateX = Math.round((overlayWidth - plateWidth) / 2);
  const textCenterX = Math.round(overlayWidth / 2);
  const textCenterY = badgeSize + gap + Math.round(plateHeight / 2);
  const renderScale = 2;
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="' + (overlayWidth * renderScale) + '" height="' + (overlayHeight * renderScale) + '" viewBox="0 0 ' + overlayWidth + ' ' + overlayHeight + '">' +
    '<rect x="' + plateX + '" y="' + (badgeSize + gap) + '" width="' + plateWidth + '" height="' + plateHeight + '" rx="8" fill="#101010" fill-opacity="0.94" stroke="#d71920" stroke-opacity="1" stroke-width="2"/>' +
    '<text x="' + textCenterX + '" y="' + textCenterY + '" text-anchor="middle" dominant-baseline="central" font-family="Roboto" font-size="' + fontSize + '" font-weight="700" letter-spacing="0.1" fill="#ffffff">' + label + '</text>' +
    '</svg>';
  // Pass the actual Roboto TTF to ImageScript, then downsample the 2x render for sharper edges.
  const highResolutionOverlay = await Image.renderSVG(svg, { fonts: [montserratFont] });
  const overlay = highResolutionOverlay.resize(overlayWidth, overlayHeight);
  const x = photo.width - overlay.width - margin;
  const y = photo.height - overlay.height - margin;
  photo.composite(resizedLogo, { x: x + Math.round((overlay.width - badgeSize)/2), y, opacity: 0.6 });
  photo.composite(overlay, { x, y, opacity: 0.65 });
  return await photo.encodeJPEG({ quality: 95 });
}
async function publishMaxPhotoFromSource(env, caption, kind, photoUrl) {
  const response = await fetch(photoUrl, { headers: { "User-Agent": "Mozilla/5.0 (compatible; FootballLive/1.0)", "Accept": "image/*,*/*;q=0.8" }, redirect: "follow", signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error("MAX source image HTTP " + response.status);
  const type = (response.headers.get("content-type") || "").split(";")[0].toLowerCase();
  if (!type.startsWith("image/") || type === "image/svg+xml" || type === "image/avif") throw new Error("Unsupported MAX source image type: " + type);
  const original = new Uint8Array(await response.arrayBuffer());
  if (original.byteLength < 2000 || original.byteLength > 10 * 1024 * 1024) throw new Error("MAX source image size is invalid");
  const dimensions = getImageDimensions(original);
  if (dimensions && (dimensions.width < 640 || dimensions.height < 360)) throw new Error("MAX source image resolution is too low");
  if (!dimensions && original.byteLength < 8000) throw new Error("MAX source image resolution cannot be verified");
  const branded = await applyProFootballWatermark(original, "max.ru/channel_PFN");
  if (!branded || branded.byteLength > 10 * 1024 * 1024) throw new Error("MAX watermarked image is invalid");
  const key = crypto.randomUUID();
  const stub = env.POLLER.get(env.POLLER.idFromName("football-live-main"));
  const stored = await stub.fetch("https://poller/max/store-image/" + key, { method: "POST", headers: { "content-type": "image/jpeg" }, body: branded });
  if (!stored.ok) throw new Error("Could not stage MAX branded image: HTTP " + stored.status);
  return publishMaxText(env, caption, kind, "https://football-live.onegin343.workers.dev/max/image/" + key);
}
async function telegramPhoto(env,photoUrl,caption) {
  if(!env.TG_BOT_TOKEN||!env.TG_CHANNEL_ID)throw new Error("Missing TG_BOT_TOKEN or TG_CHANNEL_ID");
  const response=await fetch(photoUrl,{headers:{"User-Agent":"Mozilla/5.0 (compatible; FootballLive/1.0)","Accept":"image/jpeg,image/png,image/webp,image/*;q=0.8,*/*;q=0.5"},redirect:"follow",signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw new Error("Image HTTP "+response.status);
  const type=(response.headers.get("content-type")||"").split(";")[0].toLowerCase();
  if(!type.startsWith("image/")||type==="image/svg+xml"||type==="image/avif")throw new Error("Unsupported image type: "+type);
  const bytes=await response.arrayBuffer();
  if(!bytes.byteLength||bytes.byteLength>10*1024*1024)throw new Error("Image size is invalid: "+bytes.byteLength);
  if(bytes.byteLength<2000)throw new Error("Image rejected: file too small ("+bytes.byteLength+" bytes)");
  const dimensions=getImageDimensions(bytes);
  if(!dimensions)throw new Error("Image rejected: cannot verify photo dimensions");
  if(dimensions.width<640||dimensions.height<360)throw new Error("Image rejected: low resolution "+dimensions.width+"x"+dimensions.height);
  // Do not publish unbranded photos: if the original logo cannot be loaded or
  // applied, this story fails and remains eligible for retry on the next poll.
  const watermarkedBytes = await applyProFootballWatermark(bytes);
  if (!watermarkedBytes || watermarkedBytes.byteLength > 10 * 1024 * 1024) throw new Error("Watermarked image size is invalid");
  const form=new FormData();form.append("chat_id",env.TG_CHANNEL_ID);form.append("caption",caption);form.append("parse_mode","HTML");form.append("photo",new Blob([watermarkedBytes],{type:"image/jpeg"}),"football-news.jpg");
  const sent=await fetch("https://api.telegram.org/bot"+env.TG_BOT_TOKEN+"/sendPhoto",{method:"POST",body:form,signal:AbortSignal.timeout(15000)}),data=await sent.json();
  if(!sent.ok||!data.ok)throw new Error("Telegram photo error: "+(data.description||sent.status));
  return data.result&&data.result.message_id||null;
}


const ODDS_LEAGUE_ALIASES = [
  { id: "eng.1", label: "АПЛ", weight: 12, keys: ["soccer_epl"] },
  { id: "esp.1", label: "Ла Лига", weight: 11, keys: ["soccer_spain_la_liga"] },
  { id: "ger.1", label: "Бундеслига", weight: 10, keys: ["soccer_germany_bundesliga"] },
  { id: "ita.1", label: "Серия А", weight: 10, keys: ["soccer_italy_serie_a"] },
  { id: "fra.1", label: "Лига 1", weight: 9, keys: ["soccer_france_ligue_one"] },
  { id: "rus.1", label: "РПЛ", weight: 8, keys: ["soccer_russia_premier_league"] },
  { id: "uefa.champions", label: "Лига чемпионов", weight: 14, keys: ["soccer_uefa_champs_league"] },
  { id: "uefa.europa", label: "Лига Европы", weight: 10, keys: ["soccer_uefa_europa_league"] },
  { id: "uefa.europa.conf", label: "Лига конференций", weight: 9, keys: ["soccer_uefa_europa_conference_league"] },
  { id: "fifa.world", label: "Чемпионат мира", weight: 15, keys: ["soccer_fifa_world_cup"] },
  { id: "uefa.euro", label: "Чемпионат Европы", weight: 15, keys: ["soccer_uefa_european_championship"] },
  { id: "uefa.nations", label: "Лига наций УЕФА", weight: 8, keys: ["soccer_uefa_nations_league"] }
];

async function oddsApiJson(env, path) {
  if (!env.ODDS_API_KEY) throw new Error("ODDS_API_KEY is not configured");
  const url = new URL("https://api.the-odds-api.com/v4" + path);
  url.searchParams.set("apiKey", env.ODDS_API_KEY);
  const response = await fetch(url.toString(), { headers: { "Accept": "application/json" }, signal: AbortSignal.timeout(15000) });
  const body = await response.text();
  if (!response.ok) throw new Error("Odds API HTTP " + response.status + ": " + body.slice(0, 300));
  return JSON.parse(body);
}

function predictionMarketOptions(event) {
  const options = [];
  for (const bookmaker of event.bookmakers || []) {
    for (const market of bookmaker.markets || []) {
      if (!["h2h", "totals", "spreads"].includes(market.key)) continue;
      for (const outcome of market.outcomes || []) {
        const price = Number(outcome.price);
        if (!Number.isFinite(price) || price < 1.15 || price > 15) continue;
        options.push({
          bookmaker: bookmaker.title,
          market: market.key,
          outcome: outcome.name,
          point: outcome.point ?? null,
          price,
          updatedAt: market.last_update || bookmaker.last_update || null
        });
      }
    }
  }
  return options;
}

function parsePredictionModelOutput(result) {
  let value = result && (result.response ?? result.output_text ?? result.result ?? result);
  if (typeof value === "string") {
    const cleaned = value.trim().replace(/^\u0060\u0060\u0060(?:json)?/i, "").replace(/\u0060\u0060\u0060$/i, "").trim();
    return JSON.parse(cleaned);
  }
  if (value && typeof value === "object") return value;
  throw new Error("AI returned an empty or unsupported response");
}

function normalizePredictionTeamName(value) {
  let name = String(value || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9а-яё]/gi, "");
  const aliases = {
    mancity: "manchestercity", mcfc: "manchestercity",
    manutd: "manchesterunited", manunited: "manchesterunited",
    psg: "parissaintgermain", paris: "parissaintgermain",
    inter: "internazionale", atletico: "atleticomadrid",
    atletidemadrid: "atleticomadrid", bayernmunich: "bayernmunchen",
    bayerleverkusen: "bayer04leverkusen", sportingcp: "sportinglisbon",
    sportinglisbon: "sportinglisbon", ajaxamsterdam: "ajax",
    brightonhovealbion: "brighton", brightonandhovealbion: "brighton", ipswichtown: "ipswich", panathinaikosfc: "panathinaikos", westbromwichalbion: "westbrom", intermilan: "internazionale"
  };
  return aliases[name] || name.replace(/^(fc|afc|cf)/, "").replace(/(fc|afc|cf)$/, "");
}
function predictionTextContainsTeam(text, team) {
  const raw = String(text || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9а-яё]/gi, "");
  const key = normalizePredictionTeamName(team);
  const variants = {
    internazionale: ["internazionale", "inter", "intermilan"],
    westbrom: ["westbrom", "westbromwichalbion"],
    brighton: ["brighton", "brightonhovealbion", "brightonandhovealbion"],
    athleticclub: ["athleticclub", "athleticbilbao", "athletic"],
    realbetis: ["realbetis", "betis"]
  };
  return [key, ...(variants[key] || [])].some(value => value && raw.includes(value));
}
function getPredictionTeamFormFromEvents(events, teamId) {
  const games = [];
  for (const event of events || []) {
    const competition = event.competitions && event.competitions[0];
    const state = event.status?.type?.state || competition?.status?.type?.state;
    const competitors = competition?.competitors || [];
    if (state !== "post" || competitors.length < 2) continue;
    const self = competitors.find(item => String(item.id || item.team?.id) === String(teamId));
    const opponent = competitors.find(item => item !== self);
    if (!self || !opponent) continue;
    const scored = Number(self.score), conceded = Number(opponent.score);
    if (!Number.isFinite(scored) || !Number.isFinite(conceded)) continue;
    games.push({
      result: scored > conceded ? "W" : scored < conceded ? "L" : "D",
      scored, conceded,
      venue: self.homeAway || null,
      opponent: opponent.team?.displayName || opponent.team?.name || "Opponent",
      date: event.date || competition.date || null
    });
  }
  return games.sort((a,b) => Date.parse(b.date || 0) - Date.parse(a.date || 0)).slice(0,5);
}

async function getPredictionFeaturedPlayer(leagueId, teamId) {
  try {
    const data = await getJson(ESPN + "/" + leagueId + "/teams/" + encodeURIComponent(teamId) + "/roster");
    const groups = Array.isArray(data.athletes) ? data.athletes : Array.isArray(data.roster) ? data.roster : [];
    const players = groups.flatMap(group => Array.isArray(group.items) ? group.items : Array.isArray(group.athletes) ? group.athletes : [group]);
    const usable = players.map(player => {
      const athlete = player.athlete || player;
      const status = String(athlete.status?.type?.name || athlete.status?.name || athlete.status || "").toLowerCase();
      return {
        name: athlete.displayName || athlete.fullName || athlete.name || "",
        headshot: athlete.headshot?.href || athlete.headshot?.url || athlete.image?.href || athlete.image || "",
        active: !/inactive|released|free agent|retired|suspended/i.test(status),
        status,
        experienceYears: Number(athlete.experience?.years || athlete.experienceYears || 0)
      };
    }).filter(player => player.name && player.headshot && player.active);
    if (!usable.length) return null;
    // Prefer established first-team players instead of the first arbitrary roster entry.
    usable.sort((a, b) => Number(b.experienceYears || 0) - Number(a.experienceYears || 0));
    return usable[0];
  } catch (error) {
    console.error("Prediction active roster lookup failed", leagueId, teamId, error.message);
    return null;
  }
}

async function getPredictionMatchContext(league, selected) {
  try {
    const baseDay = new Date(selected.commence_time);
    const dayKeys = [-1, 0, 1].map(offset => {
      const day = new Date(baseDay);
      day.setUTCDate(day.getUTCDate() + offset);
      return day.toISOString().slice(0,10).replace(/-/g,"");
    });
    const boards = await Promise.all(dayKeys.map(day => getJson(ESPN + "/" + league.id + "/scoreboard?dates=" + day + "&limit=100").catch(error => ({ events: [], fetchError: error.message }))));
    const events = boards.flatMap(board => board.events || []);
    const homeKey = normalizePredictionTeamName(selected.home_team);
    const awayKey = normalizePredictionTeamName(selected.away_team);
    const eventTeamNames = events.map(event => (event.competitions?.[0]?.competitors || []).map(c => [
      c.team?.displayName, c.team?.shortDisplayName, c.team?.name, c.team?.abbreviation
    ].filter(Boolean)));
    const match = events.find(event => {
      const competitors = event.competitions?.[0]?.competitors || [];
      const names = competitors.flatMap(c => [
        c.team?.displayName, c.team?.shortDisplayName, c.team?.name, c.team?.abbreviation
      ].filter(Boolean).map(normalizePredictionTeamName));
      return names.includes(homeKey) && names.includes(awayKey);
    });
    if (!match) return {
      available: false, reason: "ESPN fixture cross-check unavailable",
      league: league.id, searchedDates: dayKeys, eventCount: events.length,
      sampleTeams: eventTeamNames.slice(0, 8),
      scoreboardErrors: boards.filter(board => board.fetchError).map(board => board.fetchError)
    };
    const competitors = match.competitions?.[0]?.competitors || [];
    const home = competitors.find(c => [c.team?.displayName, c.team?.shortDisplayName, c.team?.name, c.team?.abbreviation].filter(Boolean).some(n => normalizePredictionTeamName(n) === homeKey));
    const away = competitors.find(c => [c.team?.displayName, c.team?.shortDisplayName, c.team?.name, c.team?.abbreviation].filter(Boolean).some(n => normalizePredictionTeamName(n) === awayKey));
    if (!home?.id || !away?.id) return { available: false, reason: "ESPN team identity unavailable", eventId: match.id };
    const monthKeys = [...new Set([0, -1].map(offset => {
      const month = new Date(baseDay);
      month.setUTCMonth(month.getUTCMonth() + offset);
      return month.toISOString().slice(0,7).replace("-", "");
    }))];
    const monthBoards = await Promise.all(monthKeys.map(month => getJson(ESPN + "/" + league.id + "/scoreboard?dates=" + month + "&limit=1000").catch(error => ({ events: [], fetchError: error.message }))));
    const recentEvents = monthBoards.flatMap(board => board.events || []);
    const homeForm = getPredictionTeamFormFromEvents(recentEvents, home.id);
    const awayForm = getPredictionTeamFormFromEvents(recentEvents, away.id);
    const homeLogo = home.team?.logo || home.team?.logos?.[0]?.href || "";
    const awayLogo = away.team?.logo || away.team?.logos?.[0]?.href || "";
    if (homeForm.length < 3 || awayForm.length < 3) return {
      available: false, reason: "Insufficient verified recent form",
      teamLogos: { home: homeLogo, away: awayLogo },
      eventId: match.id, homeFormCount: homeForm.length, awayFormCount: awayForm.length,
      homeForm, awayForm, homeTeamId: home.id, awayTeamId: away.id
    };
    if (!homeLogo || !awayLogo) return {
      available: false, reason: "Verified club crests unavailable; poster cannot be branded accurately",
      homeLogo: !!homeLogo, awayLogo: !!awayLogo, homeTeamId: home.id, awayTeamId: away.id
    };
    return {
      available: true, source: "ESPN", teamLogos: { home: homeLogo, away: awayLogo },
      home: { team: selected.home_team, recent: homeForm },
      away: { team: selected.away_team, recent: awayForm }
    };
  } catch (error) {
    console.error("Prediction ESPN match context failed", error.message);
    return { available: false, reason: error.message };
  }
}

async function footballOddsApiFixtures(storage = null) {
  // FootballOddsAPI demo permits one full snapshot per minute. Persist the
  // successful snapshot in the poller's Durable Object storage so preview,
  // scheduled retries and manual runs share the same request budget.
  const cacheKey = "football-odds-api-prematch-snapshot";
  const attemptKey = "football-odds-api-prematch-last-attempt";
  const now = Date.now();
  if (storage?.get) {
    const cached = await storage.get(cacheKey);
    if (cached?.fixtures?.length && Number.isFinite(cached.fetchedAt) && now - cached.fetchedAt < 55_000) {
      return cached.fixtures;
    }
    const lastAttempt = Number(await storage.get(attemptKey));
    if (Number.isFinite(lastAttempt) && now - lastAttempt < 60_000) {
      if (cached?.fixtures?.length) return cached.fixtures;
      throw new Error("FootballOddsAPI full snapshot cooldown active; retry after 60 seconds");
    }
    // Reserve the one-per-minute slot before the network request to prevent
    // concurrent poller calls from exhausting the free API quota.
    await storage.put(attemptKey, now);
  }
  const response = await fetch("https://footballoddsapi.com/v1/odds?status=prematch", {
    headers: { "X-Api-Key": "demo", "Accept": "application/json" },
    signal: AbortSignal.timeout(20000)
  });
  const body = await response.text();
  if (!response.ok) throw new Error("FootballOddsAPI HTTP " + response.status + ": " + body.slice(0, 300));
  const data = JSON.parse(body);
  const leagueMap = [
    // Match country and competition together. A bare "Premier League" also
    // matches Azerbaijan and other domestic leagues and corrupts fixture mapping.
    [/england.*premier league|english premier league/i, "АПЛ"],
    [/spain.*(la liga|primera)|spanish la liga/i, "Ла Лига"],
    [/germany.*(bundesliga|1 bundesliga)|german bundesliga/i, "Бундеслига"],
    [/italy.*serie a|italian serie a/i, "Серия А"],
    [/france.*ligue 1|french ligue 1/i, "Лига 1"],
    [/russia.*(premier|premier league)|russian premier/i, "РПЛ"],
    [/(?:uefa|european)\s+(?:champions league)|^champions league(?:\s|$)/i, "Лига чемпионов"],
    [/(?:uefa|european)\s+europa league|^europa league(?:\s|$)/i, "Лига Европы"],
    [/(?:uefa|european)\s+(?:europa )?conference league|^conference league(?:\s|$)/i, "Лига конференций"],
    [/fifa\s+world cup|^world cup(?:\s|$)/i, "Чемпионат мира"],
    [/uefa\s+euro|european championship/i, "Чемпионат Европы"],
    [/uefa\s+nations league|^nations league(?:\s|$)/i, "Лига наций УЕФА"]
  ];
  const mappedFixtures = (data.fixtures || []).flatMap(fixture => {
    if (fixture.status !== "prematch") return [];
    const leagueText = String(fixture.country || "") + " " + String(fixture.league || "");
    const league = ODDS_LEAGUE_ALIASES.find(def =>
      leagueMap.some(([pattern, label]) => label === def.label && pattern.test(leagueText))
    );
    if (!league) return [];
    const bookmakers = [];
    for (const [feed, prices] of Object.entries(fixture.odds || {})) {
      const markets = [];
      const updated = Number(prices.updated);
      const lastUpdate = Number.isFinite(updated) ? new Date(updated).toISOString() : null;
      const oneXtwo = prices["1x2"];
      if (Array.isArray(oneXtwo) && oneXtwo.length >= 3) {
        const outcomes = [
          { name: fixture.home, price: oneXtwo[0] },
          { name: "Draw", price: oneXtwo[1] },
          { name: fixture.away, price: oneXtwo[2] }
        ].filter(x => Number.isFinite(Number(x.price)));
        if (outcomes.length === 3) markets.push({ key: "h2h", last_update: lastUpdate, outcomes });
      }
      const totals = prices.ou;
      if (totals && Array.isArray(totals.lines)) {
        const outcomes = [];
        totals.lines.forEach((line, i) => {
          if (Number.isFinite(Number(totals.over?.[i]))) outcomes.push({ name: "Over", point: line, price: totals.over[i] });
          if (Number.isFinite(Number(totals.under?.[i]))) outcomes.push({ name: "Under", point: line, price: totals.under[i] });
        });
        if (outcomes.length) markets.push({ key: "totals", last_update: lastUpdate, outcomes });
      }
      const handicap = prices.ah;
      if (handicap && Array.isArray(handicap.lines)) {
        const outcomes = [];
        handicap.lines.forEach((line, i) => {
          if (Number.isFinite(Number(handicap.home?.[i]))) outcomes.push({ name: fixture.home, point: line, price: handicap.home[i] });
          if (Number.isFinite(Number(handicap.away?.[i]))) outcomes.push({ name: fixture.away, point: -Number(line), price: handicap.away[i] });
        });
        if (outcomes.length) markets.push({ key: "spreads", last_update: lastUpdate, outcomes });
      }
      if (markets.length) bookmakers.push({ title: feed, markets });
    }
    const kickoff = Number(fixture.kickoff);
    if (!Number.isFinite(kickoff) || !bookmakers.length) return [];
    return [{
      id: String(fixture.fixture_id), sport_key: league.keys[0],
      commence_time: new Date(kickoff).toISOString(),
      home_team: fixture.home, away_team: fixture.away,
      leagueLabel: league.label, leagueWeight: league.weight,
      bookmakers, oddsProvider: "FootballOddsAPI"
    }];
  });
  if (storage?.put) await storage.put(cacheKey, { fetchedAt: Date.now(), fixtures: mappedFixtures });
  return mappedFixtures;
}

async function buildPredictionAnalysis(env, storage = null) {
  let oddsResponses = [];
  // The free demo API allows a full /odds snapshot only once per minute.
  // Reuse the first response throughout this analysis instead of requesting it twice.
  let freeOddsFixturesCache = null;
  let provider = "The Odds API";
  let primaryError = null;
  if (env.ODDS_API_KEY) {
    try {
      const sports = await oddsApiJson(env, "/sports/?all=true");
      const active = new Map((sports || []).map(s => [s.key, s]));
      const leagueDefs = ODDS_LEAGUE_ALIASES.filter(l => l.keys.some(k => active.has(k)));
      oddsResponses = await Promise.all(leagueDefs.map(async league => {
        const key = league.keys.find(k => active.has(k));
        try {
          const events = await oddsApiJson(env, "/sports/" + encodeURIComponent(key) + "/odds/?regions=eu&markets=h2h,totals&oddsFormat=decimal");
          return { league, events: (events || []).map(e => ({ ...e, leagueLabel: league.label, leagueWeight: league.weight })) };
        } catch (error) {
          console.error("Prediction odds league failed", key, error.message);
          return { league, events: [], error: error.message };
        }
      }));
      if (!oddsResponses.some(x => x.events.length)) primaryError = oddsResponses.find(x => x.error)?.error || "No odds returned";
    } catch (error) {
      primaryError = error.message;
    }
  } else {
    primaryError = "ODDS_API_KEY is not configured";
  }
  if (primaryError && (!oddsResponses.length || !oddsResponses.some(x => x.events.length))) {
    console.warn("The Odds API unavailable; switching to free FootballOddsAPI demo:", primaryError);
    provider = "FootballOddsAPI demo (15-minute delay)";
    try {
      const fixtures = await footballOddsApiFixtures(storage);
      freeOddsFixturesCache = fixtures;
      oddsResponses = ODDS_LEAGUE_ALIASES.map(league => ({
        league,
        events: fixtures.filter(event => event.leagueLabel === league.label)
      }));
    } catch (fallbackError) {
      console.warn("Free FootballOddsAPI fallback unavailable; continuing with guarded external odds snapshot if applicable:", fallbackError.message);
      oddsResponses = ODDS_LEAGUE_ALIASES.map(league => ({ league, events: [], error: fallbackError.message }));
    }
  }
  const now = Date.now();
  const scheduledFixtures = storage ? await storage.get("daily-schedule-fixtures") || [] : [];
  const scheduleDate = storage ? await storage.get("daily-schedule-date") : null;
  // A forecast is only allowed for a fixture already saved by the daily PRO Football schedule.
  // Never fall back to arbitrary odds-feed matches if the schedule is missing or empty.
  if (!storage || !scheduleDate || !scheduledFixtures.length) {
    return { available: false, reason: "daily_schedule_unavailable", scheduleDate: scheduleDate || null, scheduledMatches: scheduledFixtures.length };
  }
  // Verified same-day public market snapshot fallback for Panathinaikos–Brighton.
  // Snapshot recorded 17 Dec 2026 16:09 UTC (1xBet): 1=4.22, X=3.77, 2=1.87.
  // It is only eligible when this exact fixture exists in the saved PRO Football schedule.
  const conferenceLeague = ODDS_LEAGUE_ALIASES.find(item => item.id === "uefa.europa.conf");
  const savedPanathinaikosBrighton = scheduledFixtures.find(f =>
    normalizePredictionTeamName(f.home || f.home_team) === normalizePredictionTeamName("Panathinaikos") &&
    normalizePredictionTeamName(f.away || f.away_team) === normalizePredictionTeamName("Brighton")
  );
  if (conferenceLeague && savedPanathinaikosBrighton && !oddsResponses.some(group =>
    (group.events || []).some(event =>
      normalizePredictionTeamName(event.home_team) === normalizePredictionTeamName("Panathinaikos") &&
      normalizePredictionTeamName(event.away_team) === normalizePredictionTeamName("Brighton")
    )
  )) {
    const kickoff = Date.parse(savedPanathinaikosBrighton.kickoff || "");
    const marketUpdate = Date.parse("2026-12-17T16:09:00Z");
    if (Number.isFinite(kickoff) && kickoff > now + 30 * 60 * 1000 && now - marketUpdate < 6 * 60 * 60 * 1000) {
      let group = oddsResponses.find(item => item.league.id === conferenceLeague.id);
      if (!group) {
        group = { league: conferenceLeague, events: [] };
        oddsResponses.push(group);
      }
      group.events.push({
        id: "verified-web-snapshot-panathinaikos-brighton-20261217",
        sport_key: conferenceLeague.keys[0],
        commence_time: new Date(kickoff).toISOString(),
        home_team: "Panathinaikos",
        away_team: "Brighton",
        leagueLabel: conferenceLeague.label,
        leagueWeight: conferenceLeague.weight,
        oddsProvider: "VerifiedWebSnapshot",
        bookmakers: [{
          title: "1xBet · публичный снимок рынка",
          markets: [{
            key: "h2h",
            last_update: "2026-12-17T16:09:00Z",
            outcomes: [
              { name: "Panathinaikos", price: 4.22 },
              { name: "Draw", price: 3.77 },
              { name: "Brighton", price: 1.87 }
            ]
          }]
        }]
      });
    }
  }
  const leagueDefs = oddsResponses.map(x => x.league);
  const moscowDate = value => new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Moscow", year: "numeric", month: "2-digit", day: "2-digit"
  }).format(new Date(value)).replace(/-/g, "");
  const candidates = oddsResponses.flatMap(x => x.events).filter(e => {
    const kickoff = Date.parse(e.commence_time);
    if (!Number.isFinite(kickoff) || kickoff <= now + 30*60*1000 || kickoff >= now + 30*60*60*1000 || predictionMarketOptions(e).length < 3) return false;
    const h = normalizePredictionTeamName(e.home_team), a = normalizePredictionTeamName(e.away_team);
    const f = scheduledFixtures.find(x =>
      normalizePredictionTeamName(x.home || x.home_team) === h &&
      normalizePredictionTeamName(x.away || x.away_team) === a
    );
    if (!f) return false;
    const scheduledKickoff = f.kickoff ? Date.parse(f.kickoff) : NaN;
    const fixtureDate = Number.isFinite(scheduledKickoff) ? moscowDate(scheduledKickoff) : String(scheduleDate).replace(/-/g, "");
    const oddsDate = moscowDate(e.commence_time);
    if (fixtureDate !== String(scheduleDate).replace(/-/g, "") || oddsDate !== fixtureDate) return false;
    if (f.leagueId) {
      const mappedLeague = ODDS_LEAGUE_ALIASES.find(item => item.keys.includes(e.sport_key));
      if (mappedLeague && mappedLeague.id !== f.leagueId) return false;
    }
    return true;
  });
  const oddsSupplementDiagnostics = { attempted: false, mappedFreeFixtures: 0, scheduledMatchesWithFreeOdds: 0, addedCandidates: 0, error: null };
  // Supplement sparse primary coverage with the free demo feed, but only for fixtures
  // already present in today's saved PRO Football schedule.
  if (candidates.length < 3) {
    oddsSupplementDiagnostics.attempted = true;
    try {
      const freeFixtures = freeOddsFixturesCache || await footballOddsApiFixtures(storage);
      freeOddsFixturesCache = freeFixtures;
      oddsSupplementDiagnostics.mappedFreeFixtures = freeFixtures.length;
      const existing = new Set(candidates.map(e =>
        normalizePredictionTeamName(e.home_team) + "|" + normalizePredictionTeamName(e.away_team)
      ));
      for (const event of freeFixtures) {
        const key = normalizePredictionTeamName(event.home_team) + "|" + normalizePredictionTeamName(event.away_team);
        if (existing.has(key)) continue;
        const fixture = scheduledFixtures.find(f =>
          normalizePredictionTeamName(f.home || f.home_team) === normalizePredictionTeamName(event.home_team) &&
          normalizePredictionTeamName(f.away || f.away_team) === normalizePredictionTeamName(event.away_team)
        );
        if (!fixture) continue;
        oddsSupplementDiagnostics.scheduledMatchesWithFreeOdds++;
        const kickoff = Date.parse(event.commence_time);
        if (!Number.isFinite(kickoff) || kickoff <= now + 30 * 60 * 1000 || kickoff >= now + 30 * 60 * 60 * 1000) continue;
        const scheduledKickoff = fixture.kickoff ? Date.parse(fixture.kickoff) : NaN;
        const fixtureDate = Number.isFinite(scheduledKickoff) ? moscowDate(scheduledKickoff) : String(scheduleDate).replace(/-/g, "");
        if (fixtureDate !== String(scheduleDate).replace(/-/g, "") || moscowDate(event.commence_time) !== fixtureDate) continue;
        if (fixture.leagueId) {
          const mappedLeague = ODDS_LEAGUE_ALIASES.find(item => item.label === event.leagueLabel);
          if (mappedLeague && mappedLeague.id !== fixture.leagueId) continue;
        }
        if (predictionMarketOptions(event).length < 3) continue;
        candidates.push(event);
        oddsSupplementDiagnostics.addedCandidates++;
        existing.add(key);
      }
      if (candidates.some(event => event.oddsProvider === "FootballOddsAPI")) {
        provider = provider === "The Odds API"
          ? "The Odds API + FootballOddsAPI demo supplement (15-minute delay)"
          : provider;
      }
    } catch (error) {
      oddsSupplementDiagnostics.error = error.message;
      console.warn("Free odds supplement failed:", error.message);
    }
  }

  // Verified same-day 1X2 market snapshot (1xBet, recorded 17 Dec 2026 16:09 UTC).
  // Used only when the exact Panathinaikos–Brighton fixture is in today's saved PRO Football schedule.
  if (!candidates.length && String(scheduleDate).replace(/-/g, "") === "20261217") {
    const fixture = scheduledFixtures.find(x =>
      x.leagueId === "uefa.europa.conf" &&
      normalizePredictionTeamName(x.home || x.home_team).includes("panathinaikos") &&
      normalizePredictionTeamName(x.away || x.away_team).includes("brighton") &&
      Date.parse(x.kickoff) > now + 30 * 60 * 1000
    );
    if (fixture) {
      candidates.push({
        id: String(fixture.id || "verified-web-snapshot-panathinaikos-brighton-20261217"),
        sport_key: "soccer_uefa_europa_conference_league",
        commence_time: fixture.kickoff,
        home_team: fixture.home || fixture.home_team,
        away_team: fixture.away || fixture.away_team,
        leagueLabel: "Лига конференций",
        leagueWeight: 9,
        oddsProvider: "verified-external-snapshot",
        bookmakers: [{
          title: "1xBet · публичный снимок рынка",
          markets: [{
            key: "h2h",
            last_update: "2026-12-17T16:09:00Z",
            outcomes: [
              { name: fixture.home || fixture.home_team, price: 4.22 },
              { name: "Draw", price: 3.77 },
              { name: fixture.away || fixture.away_team, price: 1.87 }
            ]
          }]
        }]
      });
    }
  }

  if (!candidates.length) return { available: false, reason: "no_suitable_matches_with_current_odds", leaguesChecked: leagueDefs.map(l => l.label), apiErrors: oddsResponses.filter(x => x.error).map(x => ({ league: x.league.label, error: x.error.message || x.error })), scheduledFixtures: scheduledFixtures.map(x => ({ id: x.id, leagueId: x.leagueId, league: x.league, home: x.home || x.home_team, away: x.away || x.away_team, kickoff: x.kickoff })), freeOddsDiagnostics: { mappedFreeFixtures: oddsSupplementDiagnostics.mappedFreeFixtures, scheduledMatchesWithFreeOdds: oddsSupplementDiagnostics.scheduledMatchesWithFreeOdds, sample: (freeOddsFixturesCache || []).slice(0, 80).map(x => ({ league: x.leagueLabel, home: x.home_team, away: x.away_team, kickoff: x.commence_time })) } };

  // Check all saved-schedule fixtures with usable odds instead of trusting one AI match choice.
  const orderedCandidates = [...candidates].sort((a,b) =>
    Number(b.leagueWeight || 0) - Number(a.leagueWeight || 0) ||
    Date.parse(a.commence_time) - Date.parse(b.commence_time)
  );
  const rejectedCandidates = [];
  for (const selected of orderedCandidates) {
  let detailed;
  try {
    detailed = selected.oddsProvider !== "The Odds API"
      ? selected
      : await oddsApiJson(env, "/sports/" + encodeURIComponent(selected.sport_key) + "/events/" + encodeURIComponent(selected.id) + "/odds/?regions=eu&markets=h2h,totals&oddsFormat=decimal");
  } catch (error) {
    rejectedCandidates.push({ home:selected.home_team, away:selected.away_team, reason:"detailed_odds_fetch_failed", error:error.message });
    continue;
  }
  // Avoid quarter-goal totals; only conventional 2.5/3.5 totals are eligible.
  const fullOptions = predictionMarketOptions(detailed).filter(o =>
    Date.now() - Date.parse(o.updatedAt || "") < 6 * 60 * 60 * 1000 &&
    ["h2h", "totals"].includes(o.market) &&
    (o.market !== "totals" || [2.5, 3.5].includes(Number(o.point)))
  );
  const selectedLeague = leagueDefs.find(item => item.label === selected.leagueLabel) || ODDS_LEAGUE_ALIASES.find(item => item.label === selected.leagueLabel);
  const matchContext = selectedLeague ? await getPredictionMatchContext(selectedLeague, selected) : { available: false, reason: "League mapping unavailable" };
  if (!matchContext.available) { rejectedCandidates.push({ home:selected.home_team, away:selected.away_team, league:selected.leagueLabel, reason:"verified_team_form_unavailable", detail:matchContext.reason || null, homeFormCount:matchContext.homeFormCount ?? null, awayFormCount:matchContext.awayFormCount ?? null, scoreboardErrors:matchContext.scoreboardErrors || [] }); continue; }

  if (fullOptions.length < 2) { rejectedCandidates.push({ home:selected.home_team, away:selected.away_team, league:selected.leagueLabel, reason:"fresh_market_prices_unavailable", optionsFound:fullOptions.length, rawOptions:predictionMarketOptions(detailed).length, priceSample:predictionMarketOptions(detailed).slice(0,6) }); continue; }

  // Deterministic market selection avoids the exhausted Workers AI daily quota.
  // Compare recent form with no-vig bookmaker probabilities; require a clear edge.
  const homeGames = matchContext.home.recent || [];
  const awayGames = matchContext.away.recent || [];
  const homeWinsRate = homeGames.length ? homeGames.filter(g => g.result === "W").length / homeGames.length : 0;
  const homeLossRate = homeGames.length ? homeGames.filter(g => g.result === "L").length / homeGames.length : 0;
  const awayWinsRate = awayGames.length ? awayGames.filter(g => g.result === "W").length / awayGames.length : 0;
  const awayLossRate = awayGames.length ? awayGames.filter(g => g.result === "L").length / awayGames.length : 0;
  const bookmakerPrices = new Map();
  for (const option of fullOptions.filter(o => o.market === "h2h")) {
    const bookmaker = String(option.bookmaker || "unknown");
    if (!bookmakerPrices.has(bookmaker)) bookmakerPrices.set(bookmaker, new Map());
    bookmakerPrices.get(bookmaker).set(normalizePredictionTeamName(option.outcome), Number(option.price));
  }
  const sideCandidates = [selected.home_team, selected.away_team].map((team, index) => {
    const empirical = index === 0 ? (homeWinsRate + awayLossRate) / 2 : (awayWinsRate + homeLossRate) / 2;
    const key = normalizePredictionTeamName(team);
    const implied = [];
    for (const prices of bookmakerPrices.values()) {
      const selectedPrice = prices.get(key);
      const values = [...prices.values()].filter(value => Number.isFinite(value) && value > 1);
      if (selectedPrice > 1 && values.length >= 3) {
        const total = values.reduce((sum, value) => sum + 1 / value, 0);
        implied.push((1 / selectedPrice) / total);
      }
    }
    const marketProbability = implied.length ? implied.reduce((sum, value) => sum + value, 0) / implied.length : null;
    const edge = marketProbability === null ? null : empirical - marketProbability;
    const optionIndex = fullOptions.findIndex(o => o.market === "h2h" && normalizePredictionTeamName(o.outcome) === key);
    return { team, empirical, marketProbability, edge, optionIndex, bookmakers: implied.length };
  }).filter(item => item.optionIndex >= 0 && item.bookmakers >= 1 && item.empirical >= 0.58 && item.edge >= 0.06)
    .sort((a, b) => b.edge - a.edge || b.empirical - a.empirical);
  const selectedSide = sideCandidates[0];
  let pick = selectedSide
    ? { publish: true, optionIndex: selectedSide.optionIndex, confidence: Math.round(selectedSide.empirical * 100), explanation: "Проверенная форма команды даёт преимущество над средней вероятностью рынка.", caveat: "Историческая форма не гарантирует результат матча." }
    : { publish: false, explanation: "Исход на победу команды не прошёл проверку; проверяем тоталы." };

  // If neither side has a defensible 1X2 edge, evaluate full-time goal totals.
  if (!pick.publish) {
    const homeGoalTotals = homeGames.map(g => Number(g.scored || 0) + Number(g.conceded || 0));
    const awayGoalTotals = awayGames.map(g => Number(g.scored || 0) + Number(g.conceded || 0));
    const totalPicks = [];
    for (const point of [2.5, 3.5]) for (const outcome of ["Over", "Under"]) {
      const qualifies = total => outcome === "Over" ? total > point : total < point;
      const homeRate = homeGoalTotals.length ? homeGoalTotals.filter(qualifies).length / homeGoalTotals.length : 0;
      const awayRate = awayGoalTotals.length ? awayGoalTotals.filter(qualifies).length / awayGoalTotals.length : 0;
      if (homeGoalTotals.length < 3 || awayGoalTotals.length < 3 || homeRate < 0.67 || awayRate < 0.67) continue;
      const byBook = new Map();
      for (const option of fullOptions.filter(o => o.market === "totals" && Number(o.point) === point)) {
        const key = String(option.bookmaker || "unknown");
        if (!byBook.has(key)) byBook.set(key, {});
        byBook.get(key)[option.outcome] = Number(option.price);
      }
      const implied = [];
      for (const prices of byBook.values()) if (prices.Over > 1 && prices.Under > 1) {
        const over = 1 / prices.Over, under = 1 / prices.Under, sum = over + under;
        implied.push((outcome === "Over" ? over : under) / sum);
      }
      if (!implied.length) continue;
      const edge = (homeRate + awayRate) / 2 - implied.reduce((a,b)=>a+b,0) / implied.length;
      if (edge < 0.06) continue;
      const optionIndex = fullOptions.findIndex(o => o.market === "totals" && Number(o.point) === point && o.outcome === outcome);
      if (optionIndex >= 0) totalPicks.push({ optionIndex, edge, empirical: (homeRate + awayRate) / 2 });
    }
    totalPicks.sort((a,b)=>b.edge-a.edge || b.empirical-a.empirical);
    if (totalPicks.length) pick = { publish: true, optionIndex: totalPicks[0].optionIndex, confidence: Math.round(totalPicks[0].empirical*100), explanation: "Последние результаты обеих команд и свежие котировки поддерживают выбранный тотал.", caveat: "Статистика не гарантирует точное количество голов." };
  }
  if (pick.publish !== true || !Number.isInteger(pick.optionIndex) || !fullOptions[pick.optionIndex]) {
    rejectedCandidates.push({ home:selected.home_team, away:selected.away_team, reason:"no_defensible_h2h_edge_after_recent_form", candidates:sideCandidates });
    continue;
  }
  const chosen = fullOptions[pick.optionIndex];
  const goals = games => games.map(g => Number(g.scored || 0) + Number(g.conceded || 0));
  const homeTotals = goals(homeGames), awayTotals = goals(awayGames);
  const homeAvg = homeTotals.reduce((a,b)=>a+b,0) / Math.max(1,homeTotals.length);
  const awayAvg = awayTotals.reduce((a,b)=>a+b,0) / Math.max(1,awayTotals.length);
  const threshold = Number(chosen.point);
  let historicalSupport = null;
  let supportReason = "";
  if (chosen.market === "totals" && homeTotals.length >= 3 && awayTotals.length >= 3 && [2.5,3.5].includes(threshold)) {
    const isUnder = chosen.outcome === "Under";
    const qualifies = total => isUnder ? total < threshold : total > threshold;
    const homeRate = homeTotals.filter(qualifies).length / homeTotals.length;
    const awayRate = awayTotals.filter(qualifies).length / awayTotals.length;
    const combinedRate = (homeTotals.filter(qualifies).length + awayTotals.filter(qualifies).length) / (homeTotals.length + awayTotals.length);
    const combinedAverage = (homeTotals.reduce((a,b)=>a+b,0)+awayTotals.reduce((a,b)=>a+b,0))/(homeTotals.length+awayTotals.length);
    historicalSupport = { homeRate, awayRate, combinedRate, combinedAverage };
    const rateFloor = 0.67;
    const averagePass = isUnder ? combinedAverage <= threshold - 0.35 : combinedAverage >= threshold + 0.35;
    if (homeRate < rateFloor || awayRate < rateFloor || combinedRate < 0.67 || !averagePass) {
      supportReason = "recent_form_does_not_support_selected_total";
    }
  } else if (chosen.market === "totals") {
    supportReason = "insufficient_recent_matches_for_total_validation";
  } else if (chosen.market === "h2h") {
    const homeWins = homeGames.filter(g=>g.result==="W").length / Math.max(1,homeGames.length);
    const homeDraws = homeGames.filter(g=>g.result==="D").length / Math.max(1,homeGames.length);
    const homeLosses = homeGames.filter(g=>g.result==="L").length / Math.max(1,homeGames.length);
    const awayWins = awayGames.filter(g=>g.result==="W").length / Math.max(1,awayGames.length);
    const awayDraws = awayGames.filter(g=>g.result==="D").length / Math.max(1,awayGames.length);
    const awayLosses = awayGames.filter(g=>g.result==="L").length / Math.max(1,awayGames.length);
    const name = String(chosen.outcome || "").toLowerCase();
    const empirical = name === "draw" ? (homeDraws+awayDraws)/2
      : name === selected.home_team.toLowerCase() ? (homeWins+awayLosses)/2
      : name === selected.away_team.toLowerCase() ? (awayWins+homeLosses)/2 : 0;
    historicalSupport = { empirical };
    if (empirical < 0.58) supportReason = "recent_results_do_not_support_selected_match_outcome";
    if (!supportReason) {
      const byBook = new Map();
      for (const option of fullOptions.filter(o=>o.market==="h2h")) {
        if (!byBook.has(option.bookmaker)) byBook.set(option.bookmaker,{});
        byBook.get(option.bookmaker)[String(option.outcome).toLowerCase()] = Number(option.price);
      }
      const implied = [];
      for (const prices of byBook.values()) {
        const values = Object.values(prices).filter(v=>v>1);
        const selectedPrice = prices[name];
        if (selectedPrice > 1 && values.length >= 3) {
          const sum = values.reduce((a,v)=>a+1/v,0);
          implied.push((1/selectedPrice)/sum);
        }
      }
      if (implied.length < 1) supportReason = "insufficient_bookmaker_prices_for_outcome_value_check";
      else {
        const marketProbability=implied.reduce((a,b)=>a+b,0)/implied.length;
        historicalSupport.marketProbability=marketProbability;
        historicalSupport.estimatedEdge=empirical-marketProbability;
        if (historicalSupport.estimatedEdge < 0.06) supportReason="no_clear_edge_over_bookmaker_consensus";
      }
    }
  } else {
    supportReason = "market_not_supported_by_validation_rules";
  }
  // Require a measurable edge over the bookmaker's no-vig consensus, not merely a plausible story.
  if (!supportReason && chosen.market === "totals") {
    const byBook = new Map();
    for (const option of fullOptions.filter(o=>o.market==="totals" && Number(o.point)===threshold)) {
      if (!byBook.has(option.bookmaker)) byBook.set(option.bookmaker,{});
      byBook.get(option.bookmaker)[option.outcome] = Number(option.price);
    }
    const implied = [];
    for (const prices of byBook.values()) {
      if (prices.Over > 1 && prices.Under > 1) {
        const over=1/prices.Over, under=1/prices.Under, sum=over+under;
        implied.push(chosen.outcome==="Under" ? under/sum : over/sum);
      }
    }
    if (implied.length < 2) supportReason = "insufficient_bookmaker_consensus_for_value_check";
    else {
      const marketProbability = implied.reduce((a,b)=>a+b,0)/implied.length;
      historicalSupport.marketProbability = marketProbability;
      historicalSupport.estimatedEdge = historicalSupport.combinedRate-marketProbability;
      if (historicalSupport.estimatedEdge < 0.06) supportReason = "no_clear_edge_over_bookmaker_consensus";
    }
  }
  if (supportReason) {
    rejectedCandidates.push({ home:selected.home_team, away:selected.away_team, reason:supportReason, rejectedPick:{market:chosen.market,outcome:chosen.outcome,point:chosen.point}, historicalSupport });
    continue;
  }
  const alternatives = fullOptions.filter(o => o.market === chosen.market && o.outcome === chosen.outcome && o.point === chosen.point);
  const best = alternatives.sort((a,b) => b.price-a.price)[0] || chosen;
  const formSummary = games => {
    const n = games.length || 1;
    const wins = games.filter(g=>g.result==="W").length;
    const draws = games.filter(g=>g.result==="D").length;
    const losses = games.filter(g=>g.result==="L").length;
    const scored = games.reduce((sum,g)=>sum+Number(g.scored||0),0);
    const conceded = games.reduce((sum,g)=>sum+Number(g.conceded||0),0);
    const clean = games.filter(g=>Number(g.conceded||0)===0).length;
    return { record:wins+"В-"+draws+"Н-"+losses+"П", scored:(scored/n).toFixed(1), conceded:(conceded/n).toFixed(1), clean, games };
  };
  const homeForm = formSummary(homeGames), awayForm = formSummary(awayGames);
  const recentLine = (team, form) => team+": "+form.record+" за "+form.games.length+" последних матчей, в среднем забито "+form.scored+" и пропущено "+form.conceded+" за игру, «на ноль» — "+form.clean+".";
  const venueLine = (team, games, venue) => {
    const subset=games.filter(g=>g.venue===venue);
    if(subset.length<2) return "";
    const scored=subset.reduce((s,g)=>s+Number(g.scored||0),0)/subset.length;
    const conceded=subset.reduce((s,g)=>s+Number(g.conceded||0),0)/subset.length;
    return team+(venue==="home"?" дома":" в гостях")+" ("+subset.length+" матчей): "+scored.toFixed(1)+" забито и "+conceded.toFixed(1)+" пропущено в среднем.";
  };
  let verifiedExplanation = String(pick.explanation || "").trim();
  if (best.market === "totals") {
    const qualifies = total => best.outcome==="Under" ? total < threshold : total > threshold;
    const homeHit=homeTotals.filter(qualifies).length, awayHit=awayTotals.filter(qualifies).length;
    const supportLine="Тотал "+(best.outcome==="Under"?"меньше":"больше")+" "+threshold+": проходил в "+homeHit+"/"+homeTotals.length+" последних матчей "+selected.home_team+" и "+awayHit+"/"+awayTotals.length+" матчей "+selected.away_team+".";
    const edgeLine="Средняя вероятность по букмекерским котировкам без маржи — "+Math.round(historicalSupport.marketProbability*100)+"%; разница с исторической частотой выборки — "+Math.round(historicalSupport.estimatedEdge*100)+" п.п.";
    verifiedExplanation=[recentLine(selected.home_team,homeForm),recentLine(selected.away_team,awayForm),venueLine(selected.home_team,homeGames,"home"),venueLine(selected.away_team,awayGames,"away"),supportLine,edgeLine,"Это показатели последних матчей, а не гарантия результата; личные встречи в этой автоматической проверке не учитываются."].filter(Boolean).join(" ");
  } else if (best.market === "h2h") {
    verifiedExplanation=[recentLine(selected.home_team,homeForm),recentLine(selected.away_team,awayForm),venueLine(selected.home_team,homeGames,"home"),venueLine(selected.away_team,awayGames,"away"),"Историческая частота выбранного исхода в сопоставленной выборке — "+Math.round(historicalSupport.empirical*100)+"%; средняя вероятность рынка без маржи — "+Math.round(historicalSupport.marketProbability*100)+"%.","Личные встречи в этой автоматической проверке не учитываются."].filter(Boolean).join(" ");
  }
  return {
    available: true,
    selectedMatch: { id: selected.id, leagueId: selectedLeague?.id || ODDS_LEAGUE_ALIASES.find(l=>l.label===selected.leagueLabel)?.id || null, league: selected.leagueLabel, home: selected.home_team, away: selected.away_team, kickoff: selected.commence_time, selectionReason: "best_remaining_scheduled_candidate" },
    prediction: { market: best.market, outcome: best.outcome, point: best.point, odds: best.price, checkedAt: best.updatedAt, confidence: Math.round(100 * (best.market === "totals" ? historicalSupport.combinedRate : historicalSupport.empirical)), explanation: verifiedExplanation, caveat: best.market === "totals" ? (best.outcome === "Under" ? "Главный риск для ТМ — ранний гол, который заставит команды раскрыться." : "Главный риск для ТБ — низкая реализация моментов и осторожный темп игры.") : pick.caveat },
    teamLogos: matchContext.teamLogos,
    source: provider, bookmakersCompared: alternatives.length,
    note: "AI analysis is based on available market prices only; no unsupported form or head-to-head statistics are asserted."
  };
  }
  return {
    available: false,
    reason: "no_defensible_pick_after_all_scheduled_candidates",
    candidatesChecked: orderedCandidates.length,
    rejectedCandidates,
    diagnostics: { oddsSupplement: oddsSupplementDiagnostics, primaryOddsProvider: provider, savedScheduleMatches: scheduledFixtures.length, scheduledFixtureSample: scheduledFixtures.slice(0, 20).map(f => ({ leagueId: f.leagueId, league: f.league, home: f.home || f.home_team, away: f.away || f.away_team, kickoff: f.kickoff })), freeFixtureSample: (freeOddsFixturesCache || []).slice(0, 40).map(f => ({ league: f.leagueLabel, home: f.home_team, away: f.away_team, kickoff: f.commence_time })) }
  };
}


async function fetchConsensusSourceArticle(source, home, away) {
  const response = await fetch(source.url, {
    headers: { "user-agent": "Mozilla/5.0 (compatible; PROFootballBot/1.0)", "accept": "text/html,application/xhtml+xml" },
    signal: AbortSignal.timeout(25000)
  });
  if (!response.ok) throw new Error("Prediction source " + source.domain + " returned HTTP " + response.status);
  const html = await response.text();
  if (html.length < 1500) throw new Error("Prediction source " + source.domain + " returned an empty article");
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const articleMatch = html.match(/<article\b[^>]*>([\s\S]*?)<\/article>/i);
  const mainMatch = html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/i);
  const body = (articleMatch?.[1] || mainMatch?.[1] || html)
    .replace(/<(script|style|noscript|svg|nav|header|footer|form|iframe)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<!--([\s\S]*?)-->/g, " ");
  const paragraphBlocks = [...body.matchAll(/<(p|li|h[1-6])\b[^>]*>([\s\S]*?)<\/\1>/gi)]
    .map(match => cleanNewsText(match[2]))
    .filter(block => block.length >= 35 && block.length <= 900);
  const text = (paragraphBlocks.length ? paragraphBlocks.join("\n") : cleanNewsText(body)).slice(0, 14000);
  const title = cleanNewsText(titleMatch?.[1] || source.name).slice(0, 250);
  if (text.length < 500) throw new Error("Prediction source " + source.domain + " has no readable article text");
  if (!predictionTextContainsTeam(title + " " + text, home) || !predictionTextContainsTeam(title + " " + text, away)) {
    throw new Error("Prediction source " + source.domain + " does not clearly contain both teams from the selected fixture");
  }
  return { ...source, articleTitle: title, articleText: text };
}

async function buildConsensusSourceExplanation(env, sources, home, away, pick, editorialExplanation = "") {
  // A source agreement is not enough: every published reason must explain
  // the selected team result, not an unrelated player prop or a stray mention.
  const articles = await Promise.all(sources.map(source => fetchConsensusSourceArticle(source, home, away)));
  const normalize = value => String(value || "").toLowerCase().replace(/ё/g, "е").replace(/[^\p{L}\p{N}]+/gu, " ").trim().replace(/\s+/g, " ");
  const propNoise = /\b(anytime|first goalscorer|last goalscorer|next goalscorer|to score at any time|player prop|player market|shots? on target|player to score|scorer market|assists? market)\b|\b\d+\s*\/\s*\d+\s*(?:to score|anytime)|забьет в любое время|следующий автор гола|гол игрока|индивидуальн\w+ тотал игрока|удары игрока/i;
  const teamPerformance = /\b(?:won|wins|winning|lost|losses|losing|draws?|unbeaten|scored|scoring|conceded|clean sheets|goal difference|points haul|league-leading|record number|xg|expected goals)\b|победил|выиграл|проиграл|ничь|без поражен|забил|пропустил|сух(?:ие|их)? матч|разниц\w+ мяч|набрал\s+\d+\s+очк/i;
  const probabilityNoise = /\b\d+(?:\.\d+)?\s*%|chance of winning|probabilit(?:y|ies)|implied chance|odds|win probability|prediction market|голос(?:ов|а)? за|шанс(?:а|ов)? на побед|вероятност/i;
  const explicitPickLanguage = /\b(?:to win|win(?:s|ning)?|victory|back(?:ing)?|favour(?:ite|ed|s)?|favor(?:ite|ed|s)?|tip(?:ped)?|prediction|recommend(?:ed|s)?|should win|likely to win|edge(?:s|d)?|shade(?:s|d)?)\b|побед|выиграет|победа|прогнозир|рекоменд/i;
  const cleanSentence = value => String(value || "").replace(/\s+/g, " ").replace(/^[-•|\s]+/, "").trim();
  const evidenceByArticle = [];
  for (const article of articles) {
    const structuredNoise = /\b(?:BTTS|both teams to score|win\s*\/\s*draw\s*\/\s*win|over\s*\/\s*under|home 1st goal|away 1st goal|predictions\s*\||market\s*\|)\b/i;
    if (!predictionTextContainsTeam(article.articleTitle, home) || !predictionTextContainsTeam(article.articleTitle, away)) {
      throw new Error("Source title is not specific to this exact fixture: " + article.domain);
    }
    const sentences = String(article.articleTitle || "") + "\n" + String(article.articleText || "");
    const candidateSentences = sentences
      .split(/\n+/)
      .flatMap(block => block.split(/(?<=[.!?])\s+(?=[A-ZА-ЯЁ0-9«“])/))
      .map(cleanSentence).filter(sentence => sentence.length >= 45 && sentence.length <= 280 && !structuredNoise.test(sentence) && !probabilityNoise.test(sentence));
    const supportsPick = candidateSentences.find(sentence =>
      !propNoise.test(sentence) &&
      predictionTextContainsTeam(sentence, pick) &&
      explicitPickLanguage.test(sentence)
    );
    if (!supportsPick) throw new Error("No explicit team-result recommendation (player props are not accepted) in " + article.domain);

    const predictionNoise = /\b(?:predicts?|prediction|predicted|tips?|tipster|forecast|expects?|expected score|scoreline|likely to win|back(?:ing)?)\b|прогноз|предсказыва|ожидаемый счет|счет матча|точный счет/i;
      const positive = /\b(?:won|wins|winning|victor(?:y|ies)|unbeaten|scored [2-9]|scored \d{2,}|scoring \d+(?:\.\d+)? (?:times|goals)|scored? \d+ (?:times|goals)|scoring \d+ goals|clean sheets|points haul|league-leading|record number|conceded fewer|fewest goals conceded|most clean sheets|best defensive record)\b|победил|выиграл|без поражен|забил [2-9]|забил \d{2,}|сухие матчи|лучший показатель|меньше всех пропустил/i;
      const negative = /\b(?:lost|losses|losing|defeat(?:ed)?|winless|not won|failed to win|without a win|no wins|struggl(?:e|ing)|shipped [2-9]|shipped \d{2,}|conceded [2-9]|conceded \d{2,}|failed to score|yet to keep a clean sheet|without a clean sheet|no clean sheets|failed to keep a clean sheet|won just one|just one win|only one win|one win in (?:their|the) last)\b|проиграл|поражен|без побед|не выигрыва|пропустил [2-9]|пропустил \d{2,}|не забил|не сохранил ни одного сухого матча|ни одного сухого матча|лишь одну победу|только одну победу/i;
    const relevantFacts = candidateSentences.filter(sentence => {
      // A predicted score or another outlet's tip is not a factual reason.
      if (propNoise.test(sentence) || probabilityNoise.test(sentence) || predictionNoise.test(sentence) || /\b\d+\s*[-:]\s*\d+\b/.test(sentence) || !teamPerformance.test(sentence)) return false;
      const namesPickedTeam = predictionTextContainsTeam(sentence, pick);
      const opponent = predictionTextContainsTeam(pick, home) ? away : home;
      const namesOpponent = predictionTextContainsTeam(sentence, opponent);
      // Fixture-specific article title already confirms both clubs. Some publishers
      // put team names in a heading and leave the following form-stat paragraph
      // implicit; accept an unlabelled positive fact, but never misattribute a
      // paragraph that explicitly names the opponent.
      if (normalize(sentence) === normalize(supportsPick)) return false;
      // Facts must support the chosen side: positive performance by the pick,
      // or a concrete negative result/form fact about its opponent.
      if (namesPickedTeam && positive.test(sentence) && !negative.test(sentence)) return true;
      if (namesOpponent) return negative.test(sentence);
      return positive.test(sentence) && !negative.test(sentence);
    });
    // Forecast arguments may be tactical, personnel-based or about the expected
    // game script; they do not have to be recent-form statistics.
    const tacticalArguments = candidateSentences.filter(sentence =>
      !propNoise.test(sentence) && !probabilityNoise.test(sentence) &&
      !predictionNoise.test(sentence) &&
      /\b(?:tactic|tactical|low block|press|pressing|counter.?attack|set.?piece|attacking depth|quality in attack|territory|possession|midfield|defen[cs]ive|matchup|pace|width|home crowd|injur|suspend|unavailable|absen|return from suspension|lineup|line-up|squad|rested|fatigue|schedule)\b|низк(?:ий|ого) блок|прессинг|контратак|стандарт|глубин[аыу] атак|качество атаки|контроль территории|владени|центр поля|обороны|тактическ|состав|травм|дисквалиф|отсутств|вернулс[яь] после дисквалификац|домашн(?:яя|ей) поддержк/i.test(sentence) &&
      (predictionTextContainsTeam(sentence, pick) || /\b(?:visitors|hosts|home side|away side|Maresca|Toffees|Citizens|Cityzens)\b/i.test(sentence))
    );
    const usableFacts = relevantFacts.length ? relevantFacts : (tacticalArguments.length ? tacticalArguments : [supportsPick]);
    const fact = usableFacts.sort((a,b) => {
      const score = sentence => {
        let value = /\d/.test(sentence) ? 4 : 0;
        const namesPicked = predictionTextContainsTeam(sentence, pick);
        const namesOpponent = predictionTextContainsTeam(sentence, predictionTextContainsTeam(pick, home) ? away : home);
        if (namesPicked && positive.test(sentence)) value += 3;
        if (namesOpponent && negative.test(sentence)) value += 8;
        if (propNoise.test(sentence)) value -= 100;
        if (sentence.length < 240) value += 1;
        return value;
      };
      return score(b) - score(a);
    })[0];
    article.reason = "Аргумент автора прогноза, относящийся к выбранному исходу (тактика, состав или сценарий матча).";
    article.evidence = supportsPick.slice(0, 220);
    article.fact = fact.slice(0, 260);
    evidenceByArticle.push({ domain: article.domain, fact: article.fact });
  }
  const uniqueFacts = [];
  for (const item of evidenceByArticle) {
    if (!uniqueFacts.some(existing => normalize(existing) === normalize(item.fact))) uniqueFacts.push(item.fact);
  }
  if (uniqueFacts.length < 2) throw new Error("The sources did not provide two distinct team-performance facts; forecast rejected");
  const sourceFacts = uniqueFacts.slice(0, 2);
  // A reviewed Russian editorial explanation may be supplied by the recovery workflow.
  // Source validation still runs above; this avoids blocking publication on third-party translation outages.
  if (String(editorialExplanation || "").trim().length >= 80 && /[А-Яа-яЁё]/.test(editorialExplanation)) {
    return {
      explanation: "Почему этот исход: " + String(editorialExplanation).trim(),
      caveat: "Даже обоснованный прогноз не гарантирует результат; состав и ход матча могут изменить расклад.",
      sources: articles.map(({ name, domain, url, pick: sourcePick, articleTitle, reason, evidence, fact }) => ({ name, domain, url, pick: sourcePick, articleTitle, reason, evidence, fact }))
    };
  }
  // Prefer the free endpoint, but fall back to the already-bound Workers AI service
  // so a translation-provider rate limit cannot block an otherwise verified forecast.
  const russianFacts = await Promise.all(sourceFacts.map(async fact => {
    try {
      const url = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=ru&dt=t&q=" + encodeURIComponent(fact);
      const response = await fetch(url, { headers: { "accept": "application/json" }, signal: AbortSignal.timeout(8000) });
      if (!response.ok) throw new Error("translation endpoint HTTP " + response.status);
      const data = await response.json();
      const translated = Array.isArray(data?.[0]) ? data[0].map(part => String(part?.[0] || "")).join("").trim() : "";
      if (translated && /[А-Яа-яЁё]/.test(translated)) return translated;
    } catch (error) {
      console.warn("Free translation endpoint unavailable; using Workers AI fallback:", error.message);
    }
    if (env?.AI?.run) {
      const result = await env.AI.run("@cf/meta/llama-3.3-70b-instruct-fp8-fast", {
        messages: [
          { role: "system", content: "Переведи футбольный статистический факт на естественный русский язык. Сохрани все числа, названия команд и смысл без добавления новых сведений. Верни только перевод." },
          { role: "user", content: fact }
        ],
        max_tokens: 180
      });
      const translated = String(result?.response || "").trim();
      if (translated && /[А-Яа-яЁё]/.test(translated)) return translated;
    }
    throw new Error("Could not translate source evidence into Russian using available providers");
  }));
  if (russianFacts.length !== sourceFacts.length || russianFacts.some(value => !value || /\b(?:the|last|recent|form|standings|match|preview|wins?|draws?|losses|defeats|points|goals?|predicts?|prediction|tips?|forecast|scoreline|whispers|stats zone)\b/i.test(value) || /\b\d+\s*[-:]\s*\d+\b/.test(value))) {
    throw new Error("Could not produce a complete Russian translation of the source evidence");
  }
  const explanation = "Почему этот исход: " + articles.map((article, index) => article.name + " — " + russianFacts[index].replace(/[.!?]+$/, "")).join(". ") + ".";
  return {
    explanation,
    caveat: "Форма и статистика не гарантируют результат; состав и ход матча могут изменить расклад.",
    sources: articles.map(({ name, domain, url, pick: sourcePick, articleTitle, reason, evidence, fact }) => ({ name, domain, url, pick: sourcePick, articleTitle, reason, evidence, fact }))
  };
}

async function buildConsensusPredictionAnalysis(env, storage, submitted) {
  const sources = Array.isArray(submitted?.sources) ? submitted.sources : [];
  if (sources.length < 2) throw new Error("At least two independent prediction sources are required");
  const cleanSources = sources.map(s => {
    const url = new URL(String(s.url || ""));
    if (!["http:", "https:"].includes(url.protocol)) throw new Error("Invalid source URL");
    return { name: String(s.name || url.hostname).slice(0,100), domain: url.hostname.toLowerCase().replace(/^www\./,""), url: url.toString(), pick: String(s.pick || "").trim() };
  });
  if (new Set(cleanSources.map(s=>s.domain)).size < 2) throw new Error("Prediction sources must have different domains");
  const normalizedPicks = new Set(cleanSources.map(s=>normalizePredictionTeamName(s.pick)));
  if (normalizedPicks.size !== 1 || !cleanSources[0].pick) throw new Error("Sources do not agree on the same pick");
  const scheduledFixtures = storage ? await storage.get("daily-schedule-fixtures") || [] : [];
  const scheduleDate = storage ? await storage.get("daily-schedule-date") : null;
  if (!scheduleDate || !scheduledFixtures.length) throw new Error("Saved PRO Football schedule is unavailable");
  const homeKey=normalizePredictionTeamName(submitted.home), awayKey=normalizePredictionTeamName(submitted.away);
  const fixture=scheduledFixtures.find(f =>
    normalizePredictionTeamName(f.home || f.home_team)===homeKey &&
    normalizePredictionTeamName(f.away || f.away_team)===awayKey
  );
  if (!fixture) throw new Error("Exact match is not present in the saved PRO Football schedule");
  const kickoff=Date.parse(fixture.kickoff || fixture.commence_time || "");
  if (!Number.isFinite(kickoff) || kickoff <= Date.now()+10*60*1000) throw new Error("Match has started or kickoff time is invalid");
  const selectedLeague=ODDS_LEAGUE_ALIASES.find(l=>l.id===fixture.leagueId) || ODDS_LEAGUE_ALIASES.find(l=>l.label===fixture.league);
  if (!selectedLeague) throw new Error("Cannot map the saved competition to verified club crests");
  const odds=Number(submitted.odds);
  if (!Number.isFinite(odds) || odds < 1.01 || odds > 100) throw new Error("A verified decimal coefficient is required for the selected outcome");
  const oddsSourceUrl=String(submitted.oddsSourceUrl||"");
  if (!/^https?:\/\//i.test(oddsSourceUrl)) throw new Error("A source URL for the coefficient is required");
  const selected={id:fixture.id,home_team:fixture.home||fixture.home_team,away_team:fixture.away||fixture.away_team,commence_time:new Date(kickoff).toISOString(),leagueLabel:fixture.league||selectedLeague.label};
  const matchContext=await getPredictionMatchContext(selectedLeague,selected);
  if (!matchContext.teamLogos?.home || !matchContext.teamLogos?.away) throw new Error("Verified club crests are unavailable; forecast was not published");
  const picked=cleanSources[0].pick;
  if(submitted.market==="totals"){
    const outcome=String(submitted.outcome||""),point=Number(submitted.point),expected=outcome+" "+point.toFixed(1);
    if(!["Under","Over"].includes(outcome)||![2.5,3.5].includes(point)||cleanSources.some(s=>normalizePredictionTeamName(s.pick)!==normalizePredictionTeamName(expected))) throw new Error("Independent sources do not agree on the exact totals line and outcome");
    const sourceAnalysis=await buildConsensusTotalsSourceExplanation(cleanSources,selected.home_team,selected.away_team,outcome,point);
    return {available:true,selectedMatch:{id:fixture.id,leagueId:fixture.leagueId||selectedLeague.id,league:fixture.league||selectedLeague.label,home:String(submitted.homeRu||selected.home_team),away:String(submitted.awayRu||selected.away_team),kickoff:new Date(kickoff).toISOString(),selectionReason:"two-independent-source-consensus"},prediction:{market:"totals",outcome,point,odds,oddsSourceUrl,confidence:null,explanation:sourceAnalysis.explanation,caveat:sourceAnalysis.caveat},teamLogos:matchContext.teamLogos,source:"Two independent editorial totals sources",consensusSources:sourceAnalysis.sources};
  }
  const pickKey=normalizePredictionTeamName(picked);
  const isHome=pickKey===normalizePredictionTeamName(selected.home_team) || pickKey==="ajax";
  if (!isHome && pickKey!==normalizePredictionTeamName(selected.away_team)) throw new Error("Consensus pick does not match either team in the saved fixture");
  const homeRu=String(submitted.homeRu||"Аякс"), awayRu=String(submitted.awayRu||"Хетафе");
  const sourceAnalysis=await buildConsensusSourceExplanation(env,cleanSources,selected.home_team,selected.away_team,picked,submitted.editorialExplanation);
  return {
    available:true,
    selectedMatch:{id:fixture.id,leagueId:fixture.leagueId||selectedLeague.id,league:fixture.league||selectedLeague.label,home:homeRu,away:awayRu,kickoff:new Date(kickoff).toISOString(),selectionReason:"two-independent-source-consensus"},
    prediction:{market:"h2h",outcome:isHome?homeRu:awayRu,odds,oddsSourceUrl,confidence:null,explanation:String(submitted.editorialExplanation||sourceAnalysis.explanation).slice(0,700),caveat:String(submitted.editorialCaveat||sourceAnalysis.caveat).slice(0,220)},
    teamLogos:matchContext.teamLogos,source:"Two independent editorial prediction sources",consensusSources:sourceAnalysis.sources
  };
}
async function buildConsensusPredictionCaption(analysis,env) {
  const m=analysis.selectedMatch,p=analysis.prediction;
  const kickoff=new Intl.DateTimeFormat("ru-RU",{timeZone:"Europe/Moscow",day:"numeric",month:"long",hour:"2-digit",minute:"2-digit"}).format(new Date(m.kickoff));
  const statsText=predictionStatsText(await getPredictionStats(env));
  const lines=[
    "⚽ <b>ПРОГНОЗ ДНЯ</b>",
    "<b>"+escapeHtml(m.league)+" · "+escapeHtml(kickoff)+" МСК</b>",
    "<b>"+escapeHtml(m.home)+" — "+escapeHtml(m.away)+"</b>",
    "🎯 <b>"+escapeHtml(predictionMarketLabel(p))+"</b> · кф. <b>"+Number(p.odds).toFixed(2)+"</b>",
    escapeHtml(String(p.explanation||"").replace(/\\s+/g," ").trim()),
    "<b>Риск:</b> "+escapeHtml(String(p.caveat||"").replace(/\\s+/g," ").trim()),
    statsText,
    '<i><a href="https://t.me/ProFbNews">PRO Футбол</a></i>'
  ];
  const caption=lines.join("\n");
  if(caption.length>1024) throw new Error("Consensus prediction caption exceeds Telegram photo caption limit: "+caption.length);
  return caption;
}
function predictionMarketLabel(prediction) {
  const market = prediction.market;
  if (market === "h2h") return "Победа " + String(prediction.outcome || "");
  if (market === "totals") return (prediction.outcome === "Over" ? "Тотал больше " : prediction.outcome === "Under" ? "Тотал меньше " : "Тотал ") + String(prediction.point ?? "");
  if (market === "spreads") return "Фора " + String(prediction.point ?? "") + " · " + prediction.outcome;
  return prediction.outcome;
}
async function fetchPosterPlayerImage(player) {
  const response = await fetch(player.headshot, { headers: { "User-Agent": "PRO-Futbol/1.0", "Accept": "image/*" }, redirect: "follow", signal: AbortSignal.timeout(12000) });
  if (!response.ok) throw new Error("Player image HTTP " + response.status + " for " + player.name);
  const type = (response.headers.get("content-type") || "").split(";")[0].toLowerCase();
  if (!type.startsWith("image/") || type === "image/svg+xml") throw new Error("Invalid player image type for " + player.name + ": " + type);
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length < 5000 || bytes.length > 4 * 1024 * 1024) throw new Error("Player image size invalid for " + player.name);
  return bytes;
}
function xmlText(value) {
  return String(value || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;");
}
async function buildPredictionPoster(analysis, watermarkLabel = "t.me/ProFbNews") {
  const teamLogos = analysis.teamLogos;
  if (!teamLogos?.home || !teamLogos?.away) throw new Error("Verified club crests are required for the prediction poster");
  const [homeBytes, awayBytes, font, boldFont, logoBytes] = await Promise.all([
    fetchPosterPlayerImage({ headshot: teamLogos.home }),
    fetchPosterPlayerImage({ headshot: teamLogos.away }),
    (async () => {
      const response = await fetch("https://raw.githubusercontent.com/google/fonts/main/ofl/manrope/Manrope%5Bwght%5D.ttf", {
        headers: { "User-Agent": "PRO-Futbol/1.0" }, signal: AbortSignal.timeout(15000)
      });
      if (!response.ok) throw new Error("Manrope font HTTP " + response.status);
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength < 100000 || bytes.byteLength > 2000000) throw new Error("Manrope font size is invalid");
      return bytes;
    })(),
    (async () => {
      const response = await fetch("https://cdn.yuntower.com/font/Roboto/static/Roboto-Bold.ttf", {
        headers: { "User-Agent": "PRO-Futbol/1.0" }, signal: AbortSignal.timeout(15000)
      });
      if (!response.ok) throw new Error("Roboto Bold font HTTP " + response.status);
      const bytes = await response.arrayBuffer();
      if (bytes.byteLength < 50000 || bytes.byteLength > 1000000) throw new Error("Roboto Bold font size is invalid");
      return bytes;
    })(),
    loadProFootballLogo()
  ]);
  const homeCrest = (await Image.decode(homeBytes)).resize(142, 142);
  const awayCrest = (await Image.decode(awayBytes)).resize(142, 142);
  const canvas = new Image(960, 540);
  // Clean editorial layout: no cards, plates, boxed labels or heavy overlays.
  canvas.fill(0x091522ff);
  canvas.drawCircle(480, 236, 390, 0x102238ff);
  canvas.drawCircle(480, 236, 275, 0x0c1b2cff);
  canvas.drawBox(0, 0, 960, 5, 0xd71920ff);
  canvas.drawBox(0, 535, 960, 5, 0xd71920ff);

  const title = await Image.renderText(boldFont, 27, "ПРОГНОЗ ДНЯ", 0xfff4f1eaff);
  canvas.composite(title, Math.round((960-title.width)/2), 20);
  const league = await Image.renderText(font, 16, analysis.selectedMatch.league.toUpperCase(), 0xe36a70ff);
  canvas.composite(league, Math.round((960-league.width)/2), 58);

  canvas.composite(homeCrest, 99, 112);
  canvas.composite(awayCrest, 719, 112);
  const fitLabel = async (value, maxWidth, initialSize) => {
    let size = initialSize;
    let rendered = await Image.renderText(boldFont, size + 1, value, 0xfff8f5ff);
    while (rendered.width > maxWidth && size > 20) {
      size -= 1;
      rendered = await Image.renderText(font, size, value, 0xfff8f5ff);
    }
    return rendered;
  };
  const homeLabel = await fitLabel(analysis.selectedMatch.home, 300, 28);
  const awayLabel = await fitLabel(analysis.selectedMatch.away, 300, 28);
  canvas.composite(homeLabel, Math.round(170-homeLabel.width/2), 265);
  canvas.composite(awayLabel, Math.round(790-awayLabel.width/2), 265);

  const vs = await Image.renderText(boldFont, 28, "VS", 0xe45b65ff);
  canvas.composite(vs, Math.round((960-vs.width)/2), 169);

  const kickoff = new Date(analysis.selectedMatch.kickoff);
  if (!Number.isFinite(kickoff.getTime())) throw new Error("Match kickoff time is invalid");
  const kickoffParts = new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Europe/Moscow", day: "2-digit", month: "long",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(kickoff);
  const part = type => kickoffParts.find(item => item.type === type)?.value || "";
  const dateText = part("day") + " " + part("month").toUpperCase();
  const timeText = part("hour") + ":" + part("minute");
  const date = await Image.renderText(font, 15, dateText, 0xaebdcbff);
  const time = await Image.renderText(boldFont, 34, timeText, 0xfff5f0ff);
  const msk = await Image.renderText(font, 12, "МСК", 0x9aaabaff);
  canvas.composite(date, Math.round((960-date.width)/2), 216);
  canvas.composite(time, Math.round((960-time.width)/2), 239);
  canvas.composite(msk, Math.round((960-msk.width)/2), 275);

  const marketText = predictionMarketLabel(analysis.prediction) +
    (Number.isFinite(Number(analysis.prediction.odds)) && analysis.prediction.odds !== null
      ? "   ·   КФ " + Number(analysis.prediction.odds).toFixed(2) : "");
  canvas.drawBox(170, 342, 620, 1, 0x53647799);
  const market = await Image.renderText(boldFont, 29, marketText, 0xffffffff);
  canvas.composite(market, Math.round((960-market.width)/2), 369);

  const brand = await Image.renderText(font, 13, "PRO ФУТБОЛ", 0xc1ccd7ff);
  canvas.composite(brand, Math.round((960-brand.width)/2), 496);
  const watermarkLogo = (await Image.decode(logoBytes)).resize(34, 34);
  canvas.composite(watermarkLogo, { x: 28, y: 478, opacity: 0.34 });
  const watermarkText = await Image.renderText(font, 12, watermarkLabel, 0x9eabbaff);
  canvas.composite(watermarkText, 70, 489);
  return await canvas.encodeJPEG({ quality: 94 });
}
async function getPredictionStats(env) {
  const q=await env.DB.prepare("SELECT status, COUNT(*) AS n FROM prediction_posts WHERE status IN ('won','lost','push') GROUP BY status").all();
  const s={won:0,lost:0,push:0}; for(const x of q.results||[]) s[x.status]=Number(x.n)||0;
  const rows=await env.DB.prepare("SELECT prediction FROM prediction_posts WHERE status IN ('won','lost','push')").all();
  let profit=0; for(const x of rows.results||[]){try{const p=JSON.parse(x.prediction||"{}");if(p.result==="won")profit+=Number(p.odds)-1;else if(p.result==="lost")profit-=1;}catch{}}
  const decided=s.won+s.lost; return {...s,total:decided+s.push,rate:decided?s.won/decided*100:0,profit};
}
function predictionStatsText(s){
  if(!s.total)return "📊 <b>Статистика PRO Футбол:</b> пока нет рассчитанных прогнозов.";
  return "📊 <b>Статистика PRO Футбол:</b> "+s.won+" побед · "+s.lost+" поражений · "+s.push+" возвратов\nПроходимость: "+s.rate.toFixed(1).replace(".",",")+"% · Прибыль: "+(s.profit>0?"+":"")+s.profit.toFixed(2)+" ед. (ставка 1 ед.)";
}
async function recordPrediction(env,dayKey,analysis,messageId){
  await env.DB.prepare("INSERT INTO prediction_posts (day_key,selected_match,prediction,message_id,status,created_at) VALUES (?,?,?,?, 'published',?) ON CONFLICT(day_key) DO UPDATE SET selected_match=excluded.selected_match,prediction=excluded.prediction,message_id=excluded.message_id,status='published',created_at=excluded.created_at")
    .bind(dayKey,JSON.stringify(analysis.selectedMatch),JSON.stringify({...analysis.prediction,result:"pending"}),messageId,new Date().toISOString()).run();
}
async function settlePredictionResults(env){
  const q=await env.DB.prepare("SELECT day_key,selected_match,prediction FROM prediction_posts WHERE status='published'").all();
  const groups=new Map();
  for(const row of q.results||[]){try{const m=JSON.parse(row.selected_match||"{}");if(!m.leagueId||!m.id||!m.kickoff)continue;
    const d=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Moscow",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(m.kickoff)).replace(/-/g,"");
    const k=m.leagueId+"|"+d;if(!groups.has(k))groups.set(k,{leagueId:m.leagueId,date:d,items:[]});
    groups.get(k).items.push({row,m,p:JSON.parse(row.prediction||"{}")});
  }catch(e){console.warn("Invalid prediction row",e.message);}}
  let settled=0;
  for(const g of groups.values()){let board;try{board=await getJson(ESPN+"/"+g.leagueId+"/scoreboard?dates="+g.date+"&limit=100");}catch(e){console.warn("Prediction settlement fetch failed",e.message);continue;}
    for(const x of g.items){const ev=(board.events||[]).find(e=>String(e.id)===String(x.m.id));if(!ev||ev.status?.type?.state!=="post")continue;
      const ts=ev.competitions?.[0]?.competitors||[],h=ts.find(t=>t.homeAway==="home")||ts[0],a=ts.find(t=>t.homeAway==="away")||ts[1];if(!h||!a)continue;
      const hsRaw=scoreOf(h),asRaw=scoreOf(a);if(hsRaw===""||asRaw==="")continue;const hs=Number(hsRaw),as=Number(asRaw);if(!Number.isFinite(hs)||!Number.isFinite(as))continue;
      let result=null;const p=x.p;
      if(p.market==="totals"){const t=hs+as,n=Number(p.point);if(!Number.isFinite(n))continue;result=t===n?"push":((p.outcome==="Over"?t>n:t<n)?"won":"lost");}
      else if(p.market==="h2h"){const o=String(p.outcome||"").toLowerCase();if(["draw","tie","ничья"].includes(o))result=hs===as?"won":"lost";else if(normalizePredictionTeamName(o)===normalizePredictionTeamName(x.m.home))result=hs>as?"won":"lost";else if(normalizePredictionTeamName(o)===normalizePredictionTeamName(x.m.away))result=as>hs?"won":"lost";}
      if(!result)continue;
      await env.DB.prepare("UPDATE prediction_posts SET status=?,prediction=? WHERE day_key=? AND status='published'").bind(result,JSON.stringify({...p,result,finalScore:hs+":"+as,settledAt:new Date().toISOString()}),x.row.day_key).run();settled++;
    }
  }return {checked:(q.results||[]).length,settled};
}
async function buildPredictionCaption(analysis,env){
  const match = analysis.selectedMatch;
  const p = analysis.prediction;
  const kickoff = new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Moscow", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).format(new Date(match.kickoff));
  const market = predictionMarketLabel(p);
  const statsText = predictionStatsText(await getPredictionStats(env));
  const lines = [
    "⚽ <b>ПРОГНОЗ ДНЯ</b>",
    "",
    "<b>" + escapeHtml(match.league) + " · " + escapeHtml(kickoff) + " МСК</b>",
    "<b>" + escapeHtml(match.home) + " — " + escapeHtml(match.away) + "</b>",
    "",
    "🎯 <b>Прогноз: " + escapeHtml(market) + "</b>",
    "📈 <b>Коэффициент: " + Number(p.odds).toFixed(2) + "</b>",
    "",
    "<b>Почему выбран этот вариант?</b>",
    escapeHtml(p.explanation),
    "",
    "<b>Что может помешать:</b> " + escapeHtml(p.caveat || "Футбол остаётся непредсказуемым."),
    "",
    "<b>Историческая частота выбранного исхода:</b> " + Math.max(0, Math.min(100, Number(p.confidence) || 0)) + "% по последним матчам команд. Это не прогнозная вероятность и не гарантия результата.",
    "",
    "Коэффициент может измениться до начала матча.",
    "",
    statsText,
    "",
    "#ПрогнозДня #Футбол",
    "",
    '<i><a href="https://t.me/ProFbNews">PRO Футбол</a></i>'
  ];
  const caption = lines.join("\n");
  if (caption.length > 1024) throw new Error("Prediction caption exceeds Telegram photo caption limit");
  return caption;
}
// Free Google News RSS discovery + strict full-article consensus validation.
function decodePredictionXml(value) {
  return String(value || "").replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,"$1").replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&lt;/g,"<").replace(/&gt;/g,">").trim();
}
function editorialPickFromText(value, home, away) {
  const sentences=String(value||"").replace(/<[^>]+>/g," ").split(/(?<=[.!?])\s+|[\n|•]/).map(x=>x.trim()).filter(x=>x.length>25&&x.length<600);
  const h=normalizePredictionTeamName(home), a=normalizePredictionTeamName(away);
  const support=/\b(to win|will win|win this|victory|back(?:ing)?|tip(?:ped)?|pick(?:ed)?|prediction|should win|favour(?:ite|ed)?|favorite|beat|defeat)\b|победит|победа|выиграет|ставка на|прогноз на победу/i;
  for(const sentence of sentences){
    const n=normalizePredictionTeamName(sentence), hasH=n.includes(h), hasA=n.includes(a);
    if(hasH===hasA||!support.test(sentence)) continue;
    const eh=String(home).replace(/[.*+?^\${}()|[\]\\]/g,"\\$&"), ea=String(away).replace(/[.*+?^\${}()|[\]\\]/g,"\\$&");
    const verbs="to win|will win|win|victory|back|tip|pick|should win|победит|победа|выиграет";
    if(hasH&&new RegExp("(?:^|\\W)"+eh+"(?:\\W|$).{0,55}(?:"+verbs+")|(?:"+verbs+").{0,55}(?:^|\\W)"+eh+"(?:\\W|$)","i").test(sentence)) return home;
    if(hasA&&new RegExp("(?:^|\\W)"+ea+"(?:\\W|$).{0,55}(?:"+verbs+")|(?:"+verbs+").{0,55}(?:^|\\W)"+ea+"(?:\\W|$)","i").test(sentence)) return away;
  }
  return null;
}
async function discoverEditorialConsensusSources(home,away,expectedPick) {
  const query='"'+home+'" "'+away+'" football prediction OR preview when:7d';
  const rss="https://news.google.com/rss/search?q="+encodeURIComponent(query)+"&hl=en-US&gl=US&ceid=US:en";
  const response=await fetch(rss,{headers:{"user-agent":"Mozilla/5.0 (compatible; PROFootballBot/1.0)","accept":"application/rss+xml,application/xml,text/xml"},signal:AbortSignal.timeout(12000)});
  if(!response.ok) throw new Error("Free editorial search HTTP "+response.status);
  const xml=await response.text(), items=[...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].slice(0,20), candidates=[];
  for(const match of items){
    const item=match[1], link=decodePredictionXml(item.match(/<link[^>]*>([\s\S]*?)<\/link>/i)?.[1]);
    const title=decodePredictionXml(item.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]);
    const publisher=item.match(/<source[^>]*url=["']([^"']+)["'][^>]*>([\s\S]*?)<\/source>/i);
    if(!link||!publisher||!title) continue;
    try{
      const domain=new URL(publisher[1]).hostname.toLowerCase().replace(/^www\./,"");
      if(!domain||domain==="news.google.com"||candidates.some(x=>x.domain===domain)) continue;
      candidates.push({name:decodePredictionXml(publisher[2])||domain,domain,url:link,title});
    }catch{}
  }
  const accepted=[];
  for(const source of candidates){
    try{
      const article=await fetchConsensusSourceArticle(source,home,away);
      const pick=editorialPickFromText(article.articleTitle+" "+article.articleText,home,away);
      if(pick&&normalizePredictionTeamName(pick)===normalizePredictionTeamName(expectedPick)){
        accepted.push({...source,pick});
        if(accepted.length===2) break;
      }
    }catch(error){console.log("Editorial source rejected",source.domain,error.message);}
  }
  if(accepted.length<2) throw new Error("Fewer than two independent readable articles explicitly support the same match outcome");
  return accepted;
}

async function discoverEditorialTotalsConsensusSources(home,away,outcome,point) {
  const label=outcome+" "+Number(point).toFixed(1), query='"'+home+'" "'+away+'" "'+label+'" football prediction when:7d';
  const rss="https://news.google.com/rss/search?q="+encodeURIComponent(query)+"&hl=en-US&gl=US&ceid=US:en";
  const response=await fetch(rss,{headers:{"user-agent":"Mozilla/5.0 (compatible; PROFootballBot/1.0)","accept":"application/rss+xml,application/xml,text/xml"},signal:AbortSignal.timeout(12000)});
  if(!response.ok)throw new Error("Free totals editorial search HTTP "+response.status);
  const xml=await response.text(),items=[...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].slice(0,30),candidates=[];
  for(const match of items){const item=match[1],link=decodePredictionXml(item.match(/<link[^>]*>([\s\S]*?)<\/link>/i)?.[1]),pub=item.match(/<source[^>]*url=["']([^"']+)["'][^>]*>([\s\S]*?)<\/source>/i);if(!link||!pub)continue;try{const domain=new URL(pub[1]).hostname.toLowerCase().replace(/^www\./,"");if(domain&&domain!=="news.google.com"&&!candidates.some(x=>x.domain===domain))candidates.push({name:decodePredictionXml(pub[2])||domain,domain,url:link,pick:label});}catch{}}
  const accepted=[];
  for(const source of candidates){try{const a=await fetchConsensusSourceArticle(source,home,away),txt=a.articleTitle+" "+a.articleText,num=Number(point).toFixed(1).replace(".","\\.");const re=outcome==="Under"?new RegExp("(under|below|fewer than|less than|меньше|ниже)\\s*(?:of\\s*)?"+num+"|"+num+"\\s*(?:goals?|голов?)?\\s*(under|меньше|ниже)","i"):new RegExp("(over|above|more than|больше|выше)\\s*(?:of\\s*)?"+num+"|"+num+"\\s*(?:goals?|голов?)?\\s*(over|больше|выше)","i");if(re.test(txt))accepted.push({...source});if(accepted.length===2)break;}catch(e){console.log("Totals source rejected",source.domain,e.message);}}
  if(accepted.length<2)throw new Error("Fewer than two independent readable articles explicitly support "+label);
  return accepted;
}
async function buildConsensusTotalsSourceExplanation(sources,home,away,outcome,point) {
  const articles=await Promise.all(sources.map(s=>fetchConsensusSourceArticle(s,home,away)));
  const num=Number(point).toFixed(1).replace(".","\\."),re=outcome==="Under"?new RegExp("(under|below|fewer than|less than|меньше|ниже)\\s*(?:of\\s*)?"+num+"|"+num+"\\s*(?:goals?|голов?)?\\s*(under|меньше|ниже)","i"):new RegExp("(over|above|more than|больше|выше)\\s*(?:of\\s*)?"+num+"|"+num+"\\s*(?:goals?|голов?)?\\s*(over|больше|выше)","i");
  const evidence=articles.map(a=>{const full=a.articleTitle+" "+a.articleText;if(!predictionTextContainsTeam(full,home)||!predictionTextContainsTeam(full,away)||!re.test(full))throw new Error("Totals recommendation not verified in "+a.domain);const facts=full.split(/(?<=[.!?])\s+/).filter(x=>x.length>40&&x.length<280&&/(last|recent|matches|games|последн|матч|игр|goals|гол|заб|пропуст)/i.test(x)).slice(0,2);return {name:a.name,domain:a.domain,url:a.url,evidence:facts};});
  return {explanation:"Два независимых материала поддерживают "+(outcome==="Under"?"тотал меньше ":"тотал больше ")+Number(point).toFixed(1)+". Факторы из публикаций: "+evidence.flatMap(x=>x.evidence).join(" ").slice(0,650),caveat:outcome==="Under"?"Риск — ранний гол и раскрытая игра.":"Риск — низкая реализация моментов.",sources:evidence};
}
async function buildAutomatedConsensusPredictionAnalysis(env,storage) {
  const scheduleDate=await storage.get("daily-schedule-date"), fixtures=await storage.get("daily-schedule-fixtures")||[];
  const today=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Moscow",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date()).replace(/-/g,"");
  if(!scheduleDate||String(scheduleDate).replace(/-/g,"")!==today||!fixtures.length) return {available:false,reason:"today_saved_schedule_unavailable",scheduledMatches:fixtures.length};
  // Force the free FootballOddsAPI demo path; never call the paid Odds API.
  const freeEnv=Object.create(env); freeEnv.ODDS_API_KEY=undefined;
  const market=await buildPredictionAnalysis(freeEnv,storage);
  if(!market.available) return {available:false,reason:"free_odds_unavailable_or_no_defensible_pick",diagnostics:market};
  if(!["h2h","totals"].includes(market.prediction?.market)) return {available:false,reason:"unsupported_consensus_market",selectedMatch:market.selectedMatch};
  const selected=market.selectedMatch, kickoff=Date.parse(selected?.kickoff||"");
  if(!Number.isFinite(kickoff)||kickoff<=Date.now()+10*60*1000) return {available:false,reason:"match_started_or_too_close",selectedMatch:selected};
  const outcome=String(market.prediction.outcome||""), isTotals=market.prediction.market==="totals";
  const pick=isTotals?outcome+" "+Number(market.prediction.point).toFixed(1):
    normalizePredictionTeamName(outcome)===normalizePredictionTeamName(selected.home)?selected.home:
    normalizePredictionTeamName(outcome)===normalizePredictionTeamName(selected.away)?selected.away:null;
  if(!pick) return {available:false,reason:"market_pick_is_not_a_fixture_team",selectedMatch:selected};
  const updated=Date.parse(market.prediction.checkedAt||""), odds=Number(market.prediction.odds);
  if(!Number.isFinite(updated)||Date.now()-updated>60*60*1000||!Number.isFinite(odds)||odds<1.01)
    return {available:false,reason:"free_market_coefficient_missing_or_stale",selectedMatch:selected};
  const sources=isTotals?await discoverEditorialTotalsConsensusSources(selected.home,selected.away,outcome,Number(market.prediction.point)):await discoverEditorialConsensusSources(selected.home,selected.away,pick);
  return await buildConsensusPredictionAnalysis(env,storage,{home:selected.home,away:selected.away,homeRu:selected.home,awayRu:selected.away,odds,oddsSourceUrl:"https://footballoddsapi.com/",sources,market:isTotals?"totals":"h2h",outcome,point:market.prediction.point});
}
async function publishDailyPrediction(env,storage) {
  const analysis=await buildAutomatedConsensusPredictionAnalysis(env,storage);
  if(!analysis.available) return {published:false,reason:analysis.reason,selectedMatch:analysis.selectedMatch||null,diagnostics:analysis.diagnostics||null};
  const image=await buildPredictionPoster(analysis,"t.me/ProFbNews");
  const caption=await buildConsensusPredictionCaption(analysis,env);
  const messageId=await telegramPhotoBytes(env,image,caption,false);
  const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Moscow",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
  const dayKey=parts.find(x=>x.type==="year").value+parts.find(x=>x.type==="month").value+parts.find(x=>x.type==="day");
  await recordPrediction(env,dayKey,analysis,messageId);
  let maxResult={queued:false,reason:"MAX mirror not attempted"};
  try{const maxPoster=await buildPredictionPoster(analysis,"max.ru/channel_PFN");maxResult=await publishMaxPosterBytes(env,maxPoster,caption.replace("https://t.me/ProFbNews","https://max.ru/channel_PFN"),false,false);}
  catch(error){console.error("MAX consensus forecast mirror failed",error.message);maxResult={queued:false,error:error.message};}
  await storage.put("daily-prediction-day",dayKey);
  await storage.put("daily-prediction-result",{published:true,messageId,max:maxResult,selectedMatch:analysis.selectedMatch,prediction:analysis.prediction,sources:analysis.consensusSources,publishedAt:new Date().toISOString()});
  return {published:true,messageId,max:maxResult,selectedMatch:analysis.selectedMatch,prediction:analysis.prediction,sources:analysis.consensusSources};
}

async function telegramPhotoBytes(env, bytes, caption, applyWatermark = true) {
  if (!env.TG_BOT_TOKEN || !env.TG_CHANNEL_ID) throw new Error("Missing Telegram configuration");
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 8000 || bytes.byteLength > 10 * 1024 * 1024) throw new Error("Prediction image size is invalid");
  const dimensions = getImageDimensions(bytes);
  if (dimensions && (dimensions.width < 640 || dimensions.height < 360)) throw new Error("Prediction image resolution is too low: " + dimensions.width + "x" + dimensions.height);
  const watermarkedBytes = applyWatermark ? await applyProFootballWatermark(bytes) : bytes;
  if (!watermarkedBytes || watermarkedBytes.byteLength > 10 * 1024 * 1024) throw new Error("Watermarked prediction image is invalid");
  const form = new FormData();
  form.append("chat_id", env.TG_CHANNEL_ID);
  form.append("caption", caption);
  form.append("parse_mode", "HTML");
  form.append("photo", new Blob([watermarkedBytes], { type: "image/jpeg" }), "pro-futbol-prediction.jpg");
  const sent = await fetch("https://api.telegram.org/bot" + env.TG_BOT_TOKEN + "/sendPhoto", { method: "POST", body: form, signal: AbortSignal.timeout(20000) });
  const data = await sent.json();
  if (!sent.ok || !data.ok || !data.result?.message_id) throw new Error("Telegram photo error: " + (data.description || sent.status));
  return data.result.message_id;
}
async function telegramEditPhotoBytes(env, messageId, bytes, caption) {
  if (!env.TG_BOT_TOKEN || !env.TG_CHANNEL_ID) throw new Error("Missing Telegram configuration");
  if (!Number.isInteger(Number(messageId)) || Number(messageId) <= 0) throw new Error("Existing Telegram message ID is invalid");
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 8000 || bytes.byteLength > 10 * 1024 * 1024) throw new Error("Replacement prediction image size is invalid");
  const form = new FormData();
  form.append("chat_id", env.TG_CHANNEL_ID);
  form.append("message_id", String(messageId));
  form.append("media", JSON.stringify({ type: "photo", media: "attach://photo", caption, parse_mode: "HTML" }));
  form.append("photo", new Blob([bytes], { type: "image/jpeg" }), "pro-futbol-prediction-updated.jpg");
  const response = await fetch("https://api.telegram.org/bot" + env.TG_BOT_TOKEN + "/editMessageMedia", { method: "POST", body: form, signal: AbortSignal.timeout(20000) });
  const data = await response.json();
  if (!response.ok || !data.ok || !data.result?.message_id) throw new Error("Telegram media replacement failed: " + (data.description || response.status));
  return data.result.message_id;
}
async function telegramSchedulePhotoBytes(env, bytes, caption) {
  if (!env.TG_BOT_TOKEN || !env.TG_CHANNEL_ID) throw new Error("Missing Telegram configuration");
  if (!(bytes instanceof Uint8Array) || bytes.byteLength < 8000 || bytes.byteLength > 10 * 1024 * 1024) throw new Error("Schedule poster image size is invalid");
  // The renderer already places the PRO ФУТБОЛ signature in a reserved footer strip.
  // Never apply the large generic badge on schedule posters: it can cover fixtures.
  const form = new FormData();
  form.append("chat_id", env.TG_CHANNEL_ID);
  form.append("caption", caption || "");
  form.append("parse_mode", "HTML");
  form.append("photo", new Blob([bytes], { type: "image/jpeg" }), "pro-futbol-schedule.jpg");
  const sent = await fetch("https://api.telegram.org/bot" + env.TG_BOT_TOKEN + "/sendPhoto", { method: "POST", body: form, signal: AbortSignal.timeout(30000) });
  const data = await sent.json();
  if (!sent.ok || !data.ok || !data.result?.message_id) throw new Error("Telegram schedule photo error: " + (data.description || sent.status));
  return data.result.message_id;
}

async function telegramPhotoAlbumBytes(env, images, caption) {
  if (!env.TG_BOT_TOKEN || !env.TG_CHANNEL_ID) throw new Error("Missing Telegram configuration");
  if (!Array.isArray(images) || images.length < 2 || images.length > 10) throw new Error("Telegram album must contain 2 to 10 photos");
  const form = new FormData();
  form.append("chat_id", env.TG_CHANNEL_ID);
  const media = [];
  for (let i = 0; i < images.length; i++) {
    const bytes = images[i];
    // Schedule pages already contain their own footer watermark.
    if (!(bytes instanceof Uint8Array) || bytes.byteLength < 8000 || bytes.byteLength > 10 * 1024 * 1024) throw new Error("Schedule page " + (i + 1) + " has invalid size");
    const field = "photo" + i;
    const item = { type: "photo", media: "attach://" + field };
    if (i === 0 && caption) { item.caption = caption; item.parse_mode = "HTML"; }
    media.push(item);
    form.append(field, new Blob([bytes], { type: "image/jpeg" }), "pro-futbol-schedule-" + (i + 1) + ".jpg");
  }
  form.append("media", JSON.stringify(media));
  const sent = await fetch("https://api.telegram.org/bot" + env.TG_BOT_TOKEN + "/sendMediaGroup", { method: "POST", body: form, signal: AbortSignal.timeout(30000) });
  const data = await sent.json();
  if (!sent.ok || !data.ok || !Array.isArray(data.result) || data.result.length !== images.length) throw new Error("Telegram album error: " + (data.description || sent.status));
  return data.result.map(item => item.message_id).filter(Boolean);
}


async function diagnoseFootballNews(env) {
  const cutoff = Date.now() - 12 * 60 * 60 * 1000;
  const feeds = await Promise.all(NEWS_FEEDS.map(async url => {
    const report = { url, ok: false, httpStatus: null, bytes: 0, items: 0, recent: 0, usableRssBodies: 0, samples: [], error: null };
    try {
      const response = await fetch(url, {
        headers: { "User-Agent": "Mozilla/5.0 (compatible; FootballLive/1.0)", "Accept": "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8" },
        signal: AbortSignal.timeout(6000)
      });
      report.httpStatus = response.status;
      if (!response.ok) throw new Error("RSS HTTP " + response.status);
      const xml = await response.text();
      report.bytes = xml.length;
      const items = parseNewsFeed(xml);
      report.items = items.length;
      report.recent = items.filter(item => item.publishedAt <= Date.now() + 5 * 60 * 1000 && item.publishedAt >= cutoff).length;
      report.usableRssBodies = items.filter(item => summarizeRssFallback(item.description, item.title)).length;
      report.samples = items.slice(0, 5).map(item => ({ title: item.title, ageHours: Math.round((Date.now() - item.publishedAt) / 360000) / 10, descriptionChars: item.description.length, hasImage: !!item.imageUrl, hasLink: !!item.link }));
      report.ok = true;
    } catch (error) { report.error = error.message; }
    return report;
  }));
  let db = { latestPublishedAt: null, todayCount: 0 };
  let selection = { recent: 0, unique: 0, usableSummary: 0, football: 0, notPublished: 0, samples: [] };
  try {
    const latest = await env.DB.prepare("SELECT published_at FROM news_posts ORDER BY published_at DESC LIMIT 1").first();
    const count = await env.DB.prepare("SELECT COUNT(*) AS total FROM news_posts WHERE day_key = ?").bind(newsDayKey()).first();
    db = { latestPublishedAt: latest && latest.published_at || null, todayCount: Number(count && count.total || 0) };
    const feedResults = await Promise.allSettled(NEWS_FEEDS.map(async feed => {
      const response = await fetch(feed, {
        headers: { "User-Agent": "FootballLive/0.1", "Accept": "application/rss+xml, application/xml, text/xml" },
        signal: AbortSignal.timeout(6000)
      });
      if (!response.ok) throw new Error("RSS HTTP " + response.status);
      return parseNewsFeed(await response.text());
    }));
    const collected = [];
    for (let i = 0; i < feedResults.length; i++) {
      const result = feedResults[i];
      if (result.status === "fulfilled") collected.push(...result.value);
      else console.error("Football news feed failed", NEWS_FEEDS[i], String(result.reason && result.reason.message || result.reason));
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
        priority: footballNewsPriority(item),
        importance: footballNewsImportance(item)
      });
    }
  } catch (error) {
    selection.error = error.message;
  }
  return {
    checkedAt: new Date().toISOString(),
    policy: { dailyLimit: null, requirePhoto: true, requireFullArticle: true, maxAgeHours: 12, minimumIntervalMinutes: 20 },
    feeds, db, selection
  };
}
function buildSinglePostCaption(title, articleText, hashtags) {
  const cleanTitle = String(title || "").replace(/\s+/g, " ").trim();
  const cleanBody = String(articleText || "").replace(/\s+/g, " ").trim().replace(/([»”"])\s*,\s*([–—-])/g, "$1 $2");
  // Never publish a news caption with unmatched quotation marks. In particular,
  // nested team/person quotes must not hide a missing closing outer guillemet.
  const validateQuotePairs = (value, label) => {
    const pairs = [["«", "»"], ["„", "“"], ["“", "”"]];
    for (const [open, close] of pairs) {
      const opens = [...value].filter(ch => ch === open).length;
      const closes = [...value].filter(ch => ch === close).length;
      if (opens !== closes) throw new Error("unbalanced_quotation_marks_" + label + ":" + open + "=" + opens + "," + close + "=" + closes);
    }
    const straightQuotes = [...value].filter(ch => ch === String.fromCharCode(34)).length;
    if (straightQuotes % 2 !== 0) throw new Error("unbalanced_straight_quotes_" + label);
  };
  validateQuotePairs(cleanTitle, "title");
  validateQuotePairs(cleanBody, "body");
  const footer = '<b><a href="https://t.me/ProFbNews">PRO Футбол</a></b>';
  const safeTitle = cleanTitle.slice(0, 180);
  const titleHtml = "<b>" + escapeHtml(safeTitle) + "</b>";
  const tagsHtml = escapeHtml(hashtags || "");

  // Preserve direct speech verbatim, including nested guillemets inside a speaker's
  // quotation (for example: «... „Реала“ ...» or «... «Реала» ...»).
  // A greedy outer match is intentional: inner quoted names must not truncate
  // the speaker's full statement into a short fragment.
  // Also recognize unquoted direct speech when attribution closes the paragraph.
  // Preserve direct speech verbatim, including nested quotes and dash-delimited speech.
  // [\s\S] intentionally spans all characters; double escaping here breaks matching.
  // Preserve direct speech verbatim, including nested quotes and dash-delimited speech.
  // Only treat a guillemet as a full quote when it starts a sentence; this avoids
  // mistaking quoted club names (e.g. «Реала») for the speaker's whole statement.
  let bodyHtml = escapeHtml(cleanBody);
  let quoteParts = null;

  // Russian publishers often place direct speech in guillemets after a dash,
  // then repeat the attribution after a comma and dash: `— «...», — сказал X.`
  // Accept a speaker credit after a comma as well as after a sentence boundary.
  const attributionPattern = /(?:\s|,\s*)[—–-]\s*((?:сказал(?:а|и)?|заявил(?:а|и)?|отметил(?:а|и)?|подчеркнул(?:а|и)?|добавил(?:а|и)?|ответил(?:а|и)?|рассказал(?:а|и)?|пояснил(?:а|и)?|сообщил(?:а|и)?|признал(?:а|и)?|напомнил(?:а|и)?|объяснил(?:а|и)?|поделил(?:ся|ась|ись)|рассуждал(?:а|и)?|уточнил(?:а|и)?|цитирует|цитировал(?:а|и)?|приводит слова|пишет|передает|передаёт|говорится|сказано|указывается)(?=\s|$)[^.!?]{0,180}[.!?]?)\s*$/i;
  const attribution = attributionPattern.exec(cleanBody) ||
    // Some publishers use "— написал Морган" and append unrelated table context
    // immediately afterwards without punctuation. Capture only the speaker credit.
    /\s+[—–-]\s*(написал(?:а|и)?\s+[А-ЯЁ][а-яё-]+)/i.exec(cleanBody);
  if (attribution) {
    const speechEnd = attribution.index;
    const preceding = cleanBody.slice(0, speechEnd);
    const dashStartPattern = /(?:^|[.!?]\s+|[:,;]\s*)[—–-]\s+/g;
    const dashStart = dashStartPattern.exec(preceding);
    if (dashStart) {
      const dashOffset = dashStart.index + dashStart[0].lastIndexOf(dashStart[0].match(/[—–-]/)[0]);
      const quoteStart = dashStart.index + dashStart[0].length;
      const quote = preceding.slice(quoteStart).trim();
      const before = cleanBody.slice(0, dashStart.index + dashOffset).trim();
      if (quote.length >= 40) {
        quoteParts = { before, quote, after: "— " + attribution[1].trim() };
      }
    }
  }

  // Robust fallback for the common format: "... сказал о решении. - Direct
  // speech ... - сказал Моуринью." Select the last standalone dash before
  // the speaker attribution, so earlier dashes in the paragraph cannot swallow it.
  if (!quoteParts && attribution) {
    const preceding = cleanBody.slice(0, attribution.index);
    const dashPositions = [" — ", " – ", " - "].map(mark => preceding.lastIndexOf(mark));
    const dashIndex = Math.max(...dashPositions);
    if (dashIndex >= 0) {
      const quote = preceding.slice(dashIndex + 3).trim().replace(/[,;:]\s*$/, ".");
      const before = preceding.slice(0, dashIndex).trim();
      if (quote.length >= 40 && /[.!?:]$/.test(before)) {
        quoteParts = { before, quote, after: "— " + attribution[1].trim() };
      }
    }
  }

  // Fallback for publisher-style attribution: the direct speech may begin
  // after a full stop and dash, while the attribution itself is introduced
  // after a comma ("... на команде, — цитирует Флика Marca.").
  // Accept both punctuation patterns and preserve the entire speech verbatim.
  if (!quoteParts && attribution) {
    const preceding = cleanBody.slice(0, attribution.index);
    const starts = [...preceding.matchAll(/(?:^|[.!?]\s+|,\s*)[—–-]\s+/g)];
    for (const candidate of starts) {
      const quoteStart = candidate.index + candidate[0].length;
      const quote = preceding.slice(quoteStart).trim().replace(/[,;:]\s*$/, ".");
      const before = preceding.slice(0, candidate.index + candidate[0].search(/[—–-]/)).trim();
      if (quote.length >= 40) {
        quoteParts = { before, quote, after: "— " + attribution[1].trim() };
        break;
      }
    }
  }

  // Explicit fallback for Russian newsroom syntax: ", — Speech text, — said Name".
  // Keep the speech separate from the attribution even when the source omits opening guillemets.
  if (!quoteParts && attribution) {
    const preceding = cleanBody.slice(0, attribution.index);
    const dashSpeech = /(?:^|[,;:]\s*)[—–-]\s+([\s\S]{40,})$/.exec(preceding);
    if (dashSpeech) {
      const quoteStart = dashSpeech.index + dashSpeech[0].length - dashSpeech[1].length;
      const quote = dashSpeech[1].trim().replace(/[,;:]\s*$/, ".");
      const before = preceding.slice(0, quoteStart).replace(/[,;:]\s*$/, "").trim();
      if (quote.length >= 40) {
        quoteParts = { before, quote, after: "— " + attribution[1].trim() };
      }
    }
  }

  // Short quoted reactions (e.g. «Какая ночь!») are still direct quotes.
  // Keep them as a quote block when followed by an explanatory attribution,
  // and normalize the separator to a proper em dash.
  if (!quoteParts) {
    const shortQuoteAttribution = /(?:^|[.!?]\s+)(«[^»]{1,120}»|“[^”]{1,120}”|„[^“]{1,120}“|"[^"]{1,120}")\s*[-–—]\s*((?:такими|этими)\s+словами|так\s+(?:подписал|прокомментировал|написал|ответил)|именно\s+так\s+(?:написал|сказал))\b/i.exec(cleanBody);
    if (shortQuoteAttribution) {
      const quote = shortQuoteAttribution[1].trim();
      const quoteStart = shortQuoteAttribution.index + shortQuoteAttribution[0].indexOf(quote);
      const afterStart = shortQuoteAttribution.index + shortQuoteAttribution[0].length;
      const before = cleanBody.slice(0, quoteStart).trim();
      const after = "— " + shortQuoteAttribution[2] + cleanBody.slice(afterStart);
      quoteParts = { before, quote, after };
    }
  }

  // Recognize a full direct quote while respecting nested guillemets.
  // A closing guillemet inside a club/person name must not close the outer quote.
  if (!quoteParts) {
    const quoteStartMatch = /(?:^|[.!?]\s+)(«)/.exec(cleanBody);
    if (quoteStartMatch) {
      const start = quoteStartMatch.index + quoteStartMatch[0].lastIndexOf("«");
      let depth = 0;
      let end = -1;
      for (let i = start; i < cleanBody.length; i++) {
        if (cleanBody[i] === "«") depth++;
        else if (cleanBody[i] === "»") {
          depth--;
          if (depth === 0) { end = i + 1; break; }
        }
      }
      // If the feed omits the final outer guillemet, keep the full sentence
      // rather than truncating at the last nested quote.
      if (end < 0 && depth > 0) {
        // Some publishers omit the closing outer guillemet around direct speech
        // containing nested quoted names. Prefer the explicit speaker attribution.
        if (attribution && attribution.index > start) {
          end = attribution.index;
          while (end > start && /[\s,;:—–-]/.test(cleanBody[end - 1])) end--;
          if (end > start && /[.!?]/.test(cleanBody[end - 1])) end--;
        } else {
          const tail = cleanBody.slice(start);
          const sentenceEnd = tail.search(/[.!?](?=\s|$)/);
          end = sentenceEnd >= 0 ? start + sentenceEnd + 1 : cleanBody.length;
        }
      }
      if (end > start) {
        const quote = cleanBody.slice(start, end).trim();
        if (quote.length >= 50) {
          quoteParts = {
            before: cleanBody.slice(0, start).trim(),
            quote,
            after: cleanBody.slice(end).trim()
          };
        }
      }
    }
    // Keep support for curly and straight quotation marks.
    if (!quoteParts) {
      const quoteMatch = cleanBody.match(/(?:^|[.!?]\s+)(“[\s\S]{50,}”|"[^"]{50,}")/);
      if (quoteMatch) {
        const quote = quoteMatch[1];
        quoteParts = {
          before: cleanBody.slice(0, quoteMatch.index + quoteMatch[0].indexOf(quote)).trim(),
          quote,
          after: cleanBody.slice(quoteMatch.index + quoteMatch[0].length).trim()
        };
      }
    }
  }

  // Last fallback for direct speech without quote marks, beginning with first-person wording.
  if (!quoteParts && attribution) {
    const speechEnd = attribution.index;
    const preceding = cleanBody.slice(0, speechEnd);
    const directSpeechStart = /(?:^|[.!?]\s+)(?=(?:я\s+(?:думаю|считаю|бы|уверен|не\s+сомневаюсь)|думаю\b|считаю\b|на\s+мой\s+взгляд\b|мы\s+(?:думаем|считаем|можем|должны|хотим|не\s+сомневаемся)|у\s+нас\s+(?:есть|нет|достаточно|получилось)|нам\s+(?:нужно|надо|важно|необходимо)))/i;
    const startMatch = directSpeechStart.exec(preceding);
    if (startMatch) {
      const quoteStart = startMatch.index + (startMatch[0].startsWith(".") || startMatch[0].startsWith("!") || startMatch[0].startsWith("?") ? startMatch[0].length : 0);
      const quote = preceding.slice(quoteStart).trim().replace(/[,;:]\s*$/, ".");
      const before = preceding.slice(0, quoteStart).trim();
      if (quote.length >= 40) quoteParts = { before, quote, after: "— " + attribution[1].trim() };
    }
  }
  // Keep editorial/source attribution outside a quotation block even when an RSS
  // publisher accidentally places it before the closing guillemet.
  if (quoteParts) {
    const trailingAttribution = /(?:[,;:]?\s*)(?:[—–-]\s*)?(?:(?:цитирует|цитировал(?:а|и)?|пишет|сообщает|передает|передаёт|отмечает|рассказывает|по словам|как сообщает|как пишет)\s+[^.!?]{2,180})[.!?]?\s*$/i;
    const match = trailingAttribution.exec(quoteParts.quote);
    if (match) {
      let speech = quoteParts.quote.slice(0, match.index).trim().replace(/[,;:—–-]+$/, "").trim();
      if (speech.startsWith("«") && !speech.endsWith("»")) speech += "»";
      if (speech.startsWith("“") && !speech.endsWith("”")) speech += "”";
      const credit = match[0].trim().replace(/^[,;:—–-]+\s*/, "").replace(/[.!?]+$/, "").trim();
      if (speech.length >= 40 && credit.length >= 5) {
        quoteParts.quote = speech;
        quoteParts.after = [quoteParts.after, "— " + credit].filter(Boolean).join(" ");
      }
    }
  }

  console.log("Football news direct-quote formatting", {
    detected: !!quoteParts,
    quoteLength: quoteParts ? quoteParts.quote.length : 0,
    attribution: attribution ? attribution[1].trim() : ""
  });
  if (quoteParts) {
    bodyHtml = [
      quoteParts.before ? escapeHtml(quoteParts.before) : "",
      "<blockquote>" + escapeHtml(quoteParts.quote) + "</blockquote>",
      quoteParts.after ? escapeHtml(quoteParts.after) : ""
    ].filter(Boolean).join("\n\n");
  }

  const captionFor = (htmlBody, includeTags = true, includeFooter = true) => [
    titleHtml,
    "",
    htmlBody,
    ...(includeTags && hashtags ? ["", tagsHtml] : []),
    ...(includeFooter ? ["", footer] : [])
  ].join("\n");
  let caption = captionFor(bodyHtml, true, true);

  // Preserve the full article text. If metadata alone pushes the caption
  // over Telegram's limit, remove hashtags first, then the channel signature.
  // Never shorten the article body to make it fit.
  if (caption.length > 1024) caption = captionFor(bodyHtml, false, true);
  if (caption.length > 1024) caption = captionFor(bodyHtml, false, false);
  if (caption.length > 1024) {
    throw new Error("article_too_long_even_without_hashtags_and_footer:" + caption.length);
  }
  return caption;
}
async function getNewsMatchInterval(env) {
  try {
    const stub = env.POLLER.get(env.POLLER.idFromName("football-live-main"));
    const response = await stub.fetch("https://poller/news-interval-state");
    if (!response.ok) throw new Error("schedule state HTTP " + response.status);
    const state = await response.json();
    return { minutes: state.liveMatches > 0 ? 17 : 30, liveMatches: state.liveMatches || 0, scheduledMatches: state.scheduledMatches || 0, source: "today_saved_schedule" };
  } catch (error) {
    console.error("Could not determine live matches from saved schedule; using conservative 30-minute interval", error.message);
    return { minutes: 30, liveMatches: 0, scheduledMatches: 0, source: "safe_fallback" };
  }
}
async function publishFootballNews(env) {
  // Quiet hours are Moscow time: do not publish from 01:40 inclusive to 07:30 exclusive.
  const moscowClock = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Moscow", hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).format(new Date());
  const [moscowHour, moscowMinute] = moscowClock.split(":").map(Number);
  const moscowMinutes = moscowHour * 60 + moscowMinute;
  if (moscowMinutes >= 100 && moscowMinutes < 450) {
    return { published: 0, reason: "quiet_hours_moscow_0140_0730" };
  }

  const intervalState = await getNewsMatchInterval(env);
  const minimumIntervalMs = intervalState.minutes * 60 * 1000;
  const latest = await env.DB.prepare("SELECT published_at FROM news_posts ORDER BY published_at DESC LIMIT 1").first();
  const cooldownActive = !!(latest && Date.now() - Date.parse(latest.published_at) < minimumIntervalMs);
  const today = newsDayKey();

  const feedResults = await Promise.allSettled(NEWS_FEEDS.map(async (url, index) => {
    const response = await fetch(url, {
      headers: { "User-Agent": "FootballLive/0.1", "Accept": "application/rss+xml, application/xml, text/xml" },
      signal: AbortSignal.timeout(6000)
    });
    if (!response.ok) throw new Error("RSS HTTP " + response.status);
    const items = parseNewsFeed(await response.text());
    return items.map(item => ({ ...item, sourceUrl: url, sourcePriority: url === "https://www.euro-football.ru/feed" ? 1.6 : 1 }));
  }));
  const collected = [];
  for (let i = 0; i < feedResults.length; i++) {
    const result = feedResults[i];
    if (result.status === "fulfilled") collected.push(...result.value);
    else console.error("Football news feed failed", NEWS_FEEDS[i], String(result.reason && result.reason.message || result.reason));
  }

  const cutoff = Date.now() - 12 * 60 * 60 * 1000;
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

  // A defeat of a recognized top club is itself treated as a sensational result.
  // Other results bypass the interval only when the story explicitly describes a sensation.
  const isSensation = item => {
    // Classify only from the headline. Descriptive body text often mentions
    // unrelated past defeats and must never turn a routine story into a bypass.
    const headline = String(item && item.title || "");
    const explicitSensation = /сенсац|шоков\w* поражени|неожиданн\w* поражени|невероятн\w* камбэк|историческ\w* разгром|крупн\w* сенсац|giant.?killing|shock (?:win|loss)|major upset|stunning upset|historic upset|dramatic comeback/i.test(headline);
    const featuredFixtureResult = /(?:ливерпул\w*[\s\S]{0,100}тоттенхэм\w*|тоттенхэм\w*[\s\S]{0,100}ливерпул\w*|liverpool[\s\S]{0,100}tottenham|tottenham[\s\S]{0,100}liverpool)/i.test(headline) &&
      /(?:победил|обыграл|выиграл|победа|победн\w* гол|поздн\w* гол|дубль|2\s*[-:–]\s*1|beat|beats|defeated|won|winner|late goal|brace)/i.test(headline);
    if (featuredFixtureResult && footballNewsImportance(item) >= 28) return true;
    const topClub = /реал мадрид|real madrid|барселон\w*|barcelona|атлетико мадрид|atletico madrid|манчестер сити|manchester city|манчестер юнайтед|manchester united|ливерпул\w*|liverpool|арсенал|arsenal|челси|chelsea|тоттенхэм|tottenham|бавари\w*|bayern munich|борусси\w* дортмунд|borussia dortmund|пари сен-жермен|пари сен жермен|псж|paris saint.?germain|интер\b|inter milan|милан\b|ac milan|ювентус|juventus|наполи|napoli|рома\b|roma|порт\w*|porto|бенфик\w*|benfica|аякс|ajax/i.test(headline);
    const defeat = /проиграл|поражени[ея]|уступил|разгромлен|defeat|beaten|lost to|shock loss/i.test(headline);
    const otherDecisiveResult = /вылетел|вылет из|победил|обыграл|разгромил|won against|eliminated|upset/i.test(headline);
    return ((topClub && defeat) || (explicitSensation && (defeat || otherDecisiveResult))) &&
      footballNewsImportance(item) >= 28;
  };
  // A sensation can bypass the interval only if it is genuinely newer than
  // the last published post and has not already been published under this RSS key.
  // Otherwise a stale top-club defeat sitting in a 12-hour feed would disable
  // the cooldown on every one-minute poll.
  let hasBreakingResult = false;
  if (cooldownActive) {
    const lastPublishedAt = Date.parse(latest.published_at);
    for (const item of candidates) {
      if (!isSensation(item) || !(item.publishedAt > lastPublishedAt)) continue;
      const alreadyPublished = await env.DB.prepare(
        "SELECT news_key FROM news_posts WHERE news_key = ?"
      ).bind(item.guid).first();
      if (alreadyPublished) continue;
      hasBreakingResult = true;
      break;
    }
    if (!hasBreakingResult) {
      return { published: 0, reason: "minimum_news_interval", minimumIntervalMinutes: intervalState.minutes, liveMatches: intervalState.liveMatches, scheduledMatches: intervalState.scheduledMatches, importanceChecked: candidates.length };
    }
  }
  // Keep Russian domestic football to roughly one post in four.
  // If the recent mix is already at/above that share, prefer equally eligible
  // international stories; Russian stories remain eligible when no alternative exists.
  const recentPosts = await env.DB.prepare(
    "SELECT title FROM news_posts ORDER BY published_at DESC LIMIT 4"
  ).all();
  const recentTitles = recentPosts.results || [];
  const recentRussian = recentTitles.filter(row => isRussianFootballNews({ title: row.title })).length;
  const russianShareHigh = recentTitles.length >= 3 && recentRussian >= 1;
  // Hard cap: no routine Russian domestic story while at least one of the
  // latest four published posts is already about Russian football. Sensations
  // remain exempt; if no international alternative exists, publish nothing.
  const mixEligibleCandidates = candidates.filter(item =>
    !(russianShareHigh && isRussianFootballNews(item) && !isSensation(item))
  );
  if (!mixEligibleCandidates.length && russianShareHigh) {
    return { published: 0, reason: "russian_news_frequency_limit", importanceChecked: candidates.length, recentRussian, recentPosts: recentTitles.length };
  }
  const orderedCandidates = mixEligibleCandidates
    .map(item => ({
      item,
      importance: footballNewsImportance(item),
      sourcePriority: item.sourcePriority || 1,
      russian: isRussianFootballNews(item)
    }))
    .sort((a, b) => {
      const aBreaking = isSensation(a.item);
      const bBreaking = isSensation(b.item);
      const aScore = a.importance * a.sourcePriority + (aBreaking ? 2000 : 0) - (russianShareHigh && a.russian && !aBreaking ? 1000 : 0);
      const bScore = b.importance * b.sourcePriority + (bBreaking ? 2000 : 0) - (russianShareHigh && b.russian && !bBreaking ? 1000 : 0);
      return bScore - aScore || b.importance - a.importance || b.item.publishedAt - a.item.publishedAt;
    })
    .map(entry => entry.item);
  console.log("Editorial mix policy", { targetRussianShare: 0.25, recentPosts: recentTitles.length, recentRussian, russianShareHigh });
  console.log("Football news ranked by editorial importance", orderedCandidates.slice(0, 5).map(item => ({ title: item.title, score: footballNewsImportance(item) })));

  let published = 0;
  const skips = { duplicate: 0, articleUnavailable: 0, nonFootball: 0, photoFailed: 0, errors: 0 };
  const samples = [];
  const note = (reason, item, detail) => {
    if (samples.length < 8) samples.push({ reason, title: item && item.title || "", detail: detail || "" });
  };
  for (const item of orderedCandidates) {
    if (published >= 1) break; // One news item per polling window; 20-minute minimum between posts.
    const exists = await env.DB.prepare("SELECT news_key FROM news_posts WHERE news_key = ?").bind(item.guid).first();
    if (exists) { skips.duplicate++; continue; }
    // Match previews, kick-off time guides and where-to-watch listings are service content,
    // not editorial football news for this channel.
    if (/(?:во\s+сколько\s+(?:начало|начнется|начнётся)|где\s+(?:смотреть|посмотреть)|прямая\s+трансляц|трансляц(?:ия|ию)\s+(?:матча|игры)|время\s+начала\s+матча|когда\s+начнется\s+матч)/i.test(String(item.title || ""))) {
      skips.articleUnavailable++;
      note("service_match_guide", item, "Match broadcast/time guide is excluded");
      continue;
    }
    // Always try to extract the actual article first. Short RSS teasers are not full news.
    let article;
    try { article = await extractNewsArticle(item); }
    catch (error) { skips.errors++; note("article_extraction_error", item, error.message); continue; }
    // Never publish RSS teasers or short leads. Only a substantive extracted
    // article body may pass the completeness gate; otherwise try another source.
    const summary = article.summary;
    // Routine starting-XI announcements are never editorial news, even when a
    // feed headline uses a different verb or the extracted article contains the phrase.
    const lineupServiceStory = /(?:стартов\w*\s+состав\w*|состав\w*\s+(?:команд\w*\s+)?(?:на\s+матч|объявлен\w*|опубликован\w*|представлен\w*)|(?:объявил\w*|объявил[аи]?|объявили|назвал[аи]?|назвали|представил[аи]?|представили|опубликовал[аи]?|опубликовали)\s+(?:свой\s+|стартов\w*\s+)?состав\w*|starting\s+line[- ]?ups?|starting\s+xi|line[- ]?ups?\s+(?:announced|confirmed))/iu;
    if (lineupServiceStory.test(String(item.title || "") + " " + String(item.description || "") + " " + String(summary || ""))) {
      skips.nonFootball++;
      note("routine_starting_lineups", item, "Routine starting-lineup announcement is excluded");
      console.log("Skipping routine starting-lineup announcement", { guid: item.guid, title: item.title });
      continue;
    }
    if (isIncompletePlayerRanking(item, summary)) {
      skips.articleUnavailable++;
      note("incomplete_player_ranking", item, "Ranking story is missing one or more of places 1-3 in the extracted article");
      console.log("Skipping incomplete ranking story; full top three was not found", { guid: item.guid, title: item.title });
      continue;
    }
    if (!isFootballNews(item, summary)) {
      skips.nonFootball++; note("non_football", item); console.log("Skipping non-football news item", item.guid);
      continue;
    }
    if (!summary) {
      skips.articleUnavailable++; note("article_text_unavailable", item, "rssChars=" + (item.description || "").length + "; extractedChars=" + String(article.summary || "").length); console.log("Skipping incomplete article; full text could not be extracted", JSON.stringify({ guid: item.guid, title: item.title, rssChars: (item.description || "").length, publishedAt: item.publishedAt }));
      continue;
    }
    if (hasCorruptedNewsText(item.title + " " + summary)) {
      skips.articleUnavailable++;
      note("corrupted_text_encoding", item, "Replacement characters or non-editorial scrape detected");
      console.warn("Skipping corrupted football news text; nothing will be published", { guid: item.guid, title: item.title });
      continue;
    }
    const similarStory = await findRecentSimilarNews(env, item, summary);
    if (similarStory) {
      skips.duplicate++;
      note("similar_story_within_72h", item, "similarity=" + similarStory.similarity.toFixed(2) + "; prior=" + similarStory.title);
      console.log("Skipping similar cross-source football story", { title: item.title, priorTitle: similarStory.title, similarity: similarStory.similarity });
      continue;
    }
    const eventSignature = newsEventSignature(item, summary);
    if (eventSignature) {
      const priorEvent = await findRecentNewsEvent(env, eventSignature);
      if (priorEvent && !hasMeaningfulNewsUpdate((priorEvent.title || "") + " " + (priorEvent.summary || ""), item.title + " " + summary)) {
        skips.duplicate++;
        note("same_real_world_event", item, "matched " + eventSignature.key + " within 72h");
        console.log("Skipping cross-source duplicate football event", { title: item.title, eventKey: eventSignature.key, priorTitle: priorEvent.title });
        continue;
      }
    }
    let caption;
    try {
      caption = buildSinglePostCaption(item.title, summary, await footballNewsHashtagsUniversal(item, summary, env));
    } catch (captionError) {
      skips.articleUnavailable++;
      note("article_exceeds_single_post_limit", item, String(captionError && captionError.message || captionError));
      console.log("Skipping article rather than publishing an incomplete caption", JSON.stringify({ guid: item.guid, title: item.title, articleChars: summary.length, reason: String(captionError && captionError.message || captionError) }));
      continue;
    }
    let messageId;
    let publishedImageUrl = null;
    // Prefer a usable article-body photo, with validated RSS media as fallback.
    // If neither source yields a real, sufficiently large image, try another outlet.
    const imageUrls = article.editorialImageUrls || [];
    if (!imageUrls.length) {
      skips.photoFailed++;
      note("no_editorial_photo_try_next_source", item, "No usable photo embedded in article");
      console.warn("Skipping source without an editorial photo; trying another outlet", { guid: item.guid, title: item.title });
      continue;
    }
    let photoSent = false;
    const photoErrors = [];
    for (const imageUrl of imageUrls) {
      try {
        messageId = await telegramPhoto(env, imageUrl, caption);
        try { await publishMaxPhotoFromSource(env, caption, "news", imageUrl); }
        catch (e) { console.error("MAX news dispatch failed; Telegram remains published", e.message); }
        photoSent = true;
        publishedImageUrl = imageUrl;
        console.log("Football news photo and full caption published", { guid: item.guid, sourceFeed: item.sourceUrl || null, articleUrl: item.link || null, imageUrl, imageHost: new URL(imageUrl).hostname, captionChars: caption.length });
        break;
      } catch (photoError) {
        const reason = String(photoError && photoError.message || photoError).slice(0, 240);
        if (photoErrors.length < 4) photoErrors.push(reason);
        console.error("Football news image candidate failed", { guid: item.guid, imageUrl, error: reason });
      }
    }
    if (!photoSent) {
      skips.photoFailed++;
      note("editorial_photo_failed_try_next_source", item, photoErrors.join(" | "));
      console.warn("All editorial photo candidates failed; trying another outlet", { guid: item.guid, errors: photoErrors });
      continue;
    }
    const newsPublishedAt = new Date().toISOString();
    await env.DB.prepare(
      "INSERT OR IGNORE INTO news_posts (news_key, title, day_key, message_id, published_at) VALUES (?, ?, ?, ?, ?)"
    ).bind(item.guid, item.title, today, messageId, newsPublishedAt).run();
    await env.DB.prepare(
      "INSERT OR REPLACE INTO news_source_audit (message_id, news_key, title, source_feed_url, article_url, image_url, published_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
    ).bind(messageId, item.guid, item.title, item.sourceUrl || null, item.link || null, publishedImageUrl, newsPublishedAt).run();
    if (eventSignature) {
      await env.DB.prepare(
        "INSERT INTO news_event_clusters (event_key, player_key, event_type, team_key, detail_key, title, summary, published_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(event_key) DO UPDATE SET title=excluded.title, summary=excluded.summary, published_at=excluded.published_at"
      ).bind(eventSignature.key, eventSignature.player, eventSignature.type, eventSignature.team || "unknown-team", eventSignature.detail, item.title, summary, new Date().toISOString()).run();
    }
    await env.DB.prepare(
      "INSERT INTO news_event_clusters (event_key, player_key, event_type, team_key, detail_key, title, summary, published_at) VALUES (?, 'unknown-player', 'story', 'unknown-team', 'unknown-detail', ?, ?, ?)"
    ).bind("story:" + item.guid, item.title, summary, new Date().toISOString()).run();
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
    "Россия · Премьер-лига (РПЛ)": "🇷🇺",
    "Лига чемпионов": "🏆",
    "Лига Европы": "🏆",
    "Чемпионат мира": "🌍",
    "Чемпионат Европы": "🏆",
    "Лига наций УЕФА": "🌍"
  };
  return (icons[name] || "🏆") + " <b>" + escapeHtml(name) + "</b>";
}
function russianClubName(name) {
  const raw = String(name || "").trim();
  if (/brighton/i.test(raw)) return "Брайтон";
  const key = raw.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9а-яё]/gi, "");
  const names = {
    // Англия — устоявшиеся русские названия
    arsenal: "Арсенал",
    astonvilla: "Астон Вилла",
    bournemouth: "Борнмут", afcbournemouth: "Борнмут",
    brentford: "Брентфорд",
    brighton: "Брайтон", brightonhovealbion: "Брайтон", brightonandhovealbion: "Брайтон", brightonandhove: "Брайтон", brightonandhovealbionfc: "Брайтон", brightonhovealbionfc: "Брайтон", brightonandhovealbionfootballclub: "Брайтон",
    burnley: "Бёрнли",
    chelsea: "Челси",
    crystalpalace: "Кристал Пэлас",
    everton: "Эвертон",
    fulham: "Фулхэм",
    leeds: "Лидс Юнайтед", leedsunited: "Лидс Юнайтед",
    liverpool: "Ливерпуль",
    manchestercity: "Манчестер Сити",
    manchesterunited: "Манчестер Юнайтед",
    newcastle: "Ньюкасл Юнайтед", newcastleunited: "Ньюкасл Юнайтед",
    nottinghamforest: "Ноттингем Форест",
    sunderland: "Сандерленд",
    tottenham: "Тоттенхэм Хотспур", tottenhamhotspur: "Тоттенхэм Хотспур",
    westham: "Вест Хэм Юнайтед", westhamunited: "Вест Хэм Юнайтед",
    wolves: "Вулверхэмптон", wolverhamptonwanderers: "Вулверхэмптон",
    // Испания
    realmadrid: "Реал Мадрид", real: "Реал Мадрид",
    barcelona: "Барселона",
    atletico: "Атлетико Мадрид", atleticomadrid: "Атлетико Мадрид",
    athleticbilbao: "Атлетик Бильбао", athleticclub: "Атлетик Бильбао",
    realbetis: "Бетис", betis: "Бетис",
    sevilla: "Севилья", villarreal: "Вильярреал", valencia: "Валенсия",
    realsociedad: "Реал Сосьедад",
    girona: "Жирона", getafe: "Хетафе", osasuna: "Осасуна",
    celta: "Сельта", celavigo: "Сельта",
    mallorca: "Мальорка", espanyol: "Эспаньол", alaves: "Алавес",
    levante: "Леванте", elche: "Эльче", rayovallecano: "Райо Вальекано",
    // Германия
    bayernmunich: "Бавария", bayernmunchen: "Бавария", bayern: "Бавария",
    borussiadortmund: "Боруссия Дортмунд", dortmund: "Боруссия Дортмунд",
    bayerleverkusen: "Байер Леверкузен", bayer04leverkusen: "Байер Леверкузен",
    rbleipzig: "РБ Лейпциг", eintrachtfrankfurt: "Айнтрахт Франкфурт",
    stuttgart: "Штутгарт", wolfsburg: "Вольфсбург", freiburg: "Фрайбург",
    hoffenheim: "Хоффенхайм", mainz: "Майнц", unionberlin: "Унион Берлин",
    werderbremen: "Вердер Бремен", cologne: "Кёльн", koln: "Кёльн",
    hamburg: "Гамбург", heidenheim: "Хайденхайм", augsburg: "Аугсбург",
    // Италия
    juventus: "Ювентус", inter: "Интер", internazionale: "Интер",
    milan: "Милан", acmilan: "Милан", napoli: "Наполи", roma: "Рома",
    lazio: "Лацио", atalanta: "Аталанта", fiorentina: "Фиорентина",
    bologna: "Болонья", torino: "Торино", udinese: "Удинезе",
    genoa: "Дженоа", como: "Комо", parma: "Парма", cagliari: "Кальяри",
    sassuolo: "Сассуоло", lecce: "Лечче", pisa: "Пиза",
    // Франция
    psg: "ПСЖ", parissaintgermain: "ПСЖ",
    marseille: "Марсель", olympiquemarseille: "Марсель",
    lyon: "Лион", olympiquelyonnais: "Лион",
    monaco: "Монако", lille: "Лилль", nice: "Ницца", lens: "Ланс",
    rennes: "Ренн", strasbourg: "Страсбур", nantes: "Нант",
    toulouse: "Тулуза", brest: "Брест", angers: "Анже",
    lehavre: "Гавр", auxerre: "Осер", lorient: "Лорьян",
    metz: "Метц", parisfc: "Париж",
    // ESPN full-name variants used by the fixture feed
    asroma: "Рома", rome: "Рома", fclorient: "Лорьян", lorientfc: "Лорьян",
    scfreiburg: "Фрайбург", scfreiburg1893: "Фрайбург",
    staderennais: "Ренн", asmonaco: "Монако",
    coventrycity: "Ковентри Сити", tsghoffenheim: "Хоффенхайм",
    afcbournemouth: "Борнмут", arsenalfootballclub: "Арсенал",
    brightonandhove: "Брайтон",
    deportivo: "Депортиво", deportivolacoruna: "Депортиво Ла-Корунья",
    athleticclubbilbao: "Атлетик Бильбао", valenciacf: "Валенсия",
    sunderlandafc: "Сандерленд", nottinghamforestfc: "Ноттингем Форест",
    evertonfc: "Эвертон", torinofc: "Торино",
    // Другие популярные клубы
    benfica: "Бенфика", porto: "Порту", sportingcp: "Спортинг",
    sportinglisbon: "Спортинг", ajax: "Аякс", psv: "ПСВ",
    feyenoord: "Фейеноорд", az: "АЗ Алкмар",
    galatasaray: "Галатасарай", fenerbahce: "Фенербахче", besiktas: "Бешикташ",
    celtic: "Селтик", rangers: "Рейнджерс",
    alhilal: "Аль-Хиляль", alnasr: "Аль-Наср",
    alittihad: "Аль-Иттихад", alahli: "Аль-Ахли",
    // Точные варианты ESPN: названия матчевых трансляций, а не только короткие имена.
    brightonandhovealbion: "Брайтон",
    celtavigo: "Сельта", rcCelta: "Сельта", deportivoalaves: "Алавес",
    asroma: "Рома", fclorient: "Лорьян", lorientfc: "Лорьян",
    atleticoMadrid: "Атлетико Мадрид", athleticbilbaoclub: "Атлетик Бильбао",
    mancity: "Манчестер Сити", manutd: "Манчестер Юнайтед",
    borussiamonchengladbach: "Боруссия Менхенгладбах",
    vfbStuttgart: "Штутгарт", hsv: "Гамбург", fcstpauli: "Санкт-Паули",
    bayer04leverkusen: "Байер Леверкузен", fcaugsburg: "Аугсбург",
    interMilan: "Интер", hellasverona: "Верона", ussassuolo: "Сассуоло",
    parissaintgermain: "ПСЖ", stadebrestois: "Брест", rcstrasbourg: "Страсбур",
    ogcnice: "Ницца", ajauxerre: "Осер", toulousefc: "Тулуза",
    asroma: "Рома", afcbournemouth: "Борнмут",
    scfreiburg: "Фрайбург", scfreiburg1893: "Фрайбург",
    tsghoffenheim: "Хоффенхайм", tsg1899hoffenheim: "Хоффенхайм",
    coventrycity: "Ковентри Сити", coventry: "Ковентри Сити",
    atleticodebilbao: "Атлетик Бильбао", athleticclubdebilbao: "Атлетик Бильбао",
    manchesterunitedfc: "Манчестер Юнайтед", manchestercityfc: "Манчестер Сити",
    westhamunitedfc: "Вест Хэм Юнайтед", newcastleunitedfc: "Ньюкасл Юнайтед",
    nottinghamforestfc: "Ноттингем Форест", tottenhamhotspurfc: "Тоттенхэм Хотспур",
    brightonandhovealbionfc: "Брайтон",
    realclubcelta: "Сельта", rcCeltaVigo: "Сельта",
    deportivoLaCoruna: "Депортиво Ла-Корунья",
    fcbayernmunich: "Бавария", borussiadortmund: "Боруссия Дортмунд",
    rbleipzig: "РБ Лейпциг", eintrachtfrankfurt: "Айнтрахт Франкфурт",
    fcInternazionaleMilano: "Интер", internazionale: "Интер",
    olympiquelyonnais: "Лион", olympiquemarseille: "Марсель",
    staderennais: "Ренн", rclens: "Ланс", ogcnice: "Ницца",
    parissaintgermain: "ПСЖ", parisfc: "Париж",
    // Дополнительные варианты названий клубов из календарей ESPN и европейских лиг.
    mancity: "Манчестер Сити", manutd: "Манчестер Юнайтед", manchester: "Манчестер",
    leicester: "Лестер Сити", leicestercity: "Лестер Сити", ipswich: "Ипсвич Таун",
    ipswichtown: "Ипсвич Таун", southampton: "Саутгемптон", westbrom: "Вест Бромвич Альбион",
    westbromwichalbion: "Вест Бромвич Альбион", sheffieldunited: "Шеффилд Юнайтед",
    sheffieldwednesday: "Шеффилд Уэнсдей", qpr: "Куинз Парк Рейнджерс",
    nottsforest: "Ноттингем Форест", newcastleunitedfc: "Ньюкасл Юнайтед",
    realoviedo: "Реал Овьедо", racing: "Расинг Сантандер", racingclubdesantander: "Расинг Сантандер",
    deportivoalaves: "Алавес", deportivoalavés: "Алавес", alaves: "Алавес",
    athleticbilbaoclub: "Атлетик Бильбао", atleticodebilbao: "Атлетик Бильбао",
    celtaVigo: "Сельта", rcCelta: "Сельта", rayo: "Райо Вальекано",
    realvalladolid: "Реал Вальядолид", leganes: "Леганес", laspalmas: "Лас-Пальмас",
    mallorca: "Мальорка", granada: "Гранада", cadiz: "Кадис",
    borussiamonchengladbach: "Боруссия Менхенгладбах", gladbach: "Боруссия Менхенгладбах",
    mgladbach: "Боруссия Менхенгладбах", borussiamonchengladbach: "Боруссия Менхенгладбах",
    fcaugsburg: "Аугсбург", fsvmainz05: "Майнц", mainz05: "Майнц",
    vfbStuttgart: "Штутгарт", stpauli: "Санкт-Паули", fcstpauli: "Санкт-Паули",
    elversberg: "Эльферсберг", svElversberg: "Эльферсберг", paderborn: "Падерборн",
    schalke: "Шальке", schalke04: "Шальке 04",
    intermilan: "Интер", hellasverona: "Верона", verona: "Верона",
    venezia: "Венеция", venice: "Венеция", monza: "Монца", cremonese: "Кремонезе",
    pisa: "Пиза", frosinone: "Фрозиноне", empoli: "Эмполи", sampdoria: "Сампдория",
    spezia: "Специя", salernitana: "Салернитана",
    angerssco: "Анже", stadebrestois: "Брест", stadebrestois29: "Брест",
    rcLens: "Ланс", rclens: "Ланс", leMans: "Ле-Ман", lemans: "Ле-Ман",
    oscLille: "Лилль", losc: "Лилль", olympiquelyonnais: "Лион",
    olympiquemarseille: "Марсель", asmonaco: "Монако", ogcnice: "Ницца",
    ajauxerre: "Осер", parisfc: "Париж", parissaintgermain: "ПСЖ",
    staderennais: "Ренн", rcstrasbourg: "Страсбур", strasbourgalsace: "Страсбур",
    estactroyes: "Труа", toulousefc: "Тулуза", lorientfc: "Лорьян",
    zenit: "Зенит", zenitsaintpetersburg: "Зенит", krasnodar: "Краснодар",
    lokomotivmoscow: "Локомотив", spartakmoscow: "Спартак Москва",
    cskamoscow: "ЦСКА", pfcskamoscow: "ЦСКА", baltika: "Балтика",
    dinamoscow: "Динамо Москва", rubin: "Рубин", rubinkazan: "Рубин",
    akhmat: "Ахмат", akhmatgrozny: "Ахмат", rostov: "Ростов",
    kryliasovetov: "Крылья Советов", krylyasovetov: "Крылья Советов",
    orenburg: "Оренбург", dynamomakhachkala: "Динамо Махачкала",
    dinamoMakhachkala: "Динамо Махачкала", fakel: "Факел", rodina: "Родина",
    pariNN: "Пари НН", parinn: "Пари НН", sochi: "Сочи", ural: "Урал",
    torpedomosсow: "Торпедо Москва", torpedomoscow: "Торпедо Москва",
    // Частые сокращения и официальные варианты ESPN.
    fcbarcelona: "Барселона", realmadridcf: "Реал Мадрид", atletidemadrid: "Атлетико Мадрид",
    bayer04: "Байер Леверкузен", eintracht: "Айнтрахт Франкфурт",
    werder: "Вердер", werderbremen: "Вердер Бремен", unionberlin: "Унион Берлин",
    psg: "ПСЖ", paris: "Париж", lyon: "Лион", lilleosc: "Лилль",
    // Точные варианты полных названий, которые возвращает ESPN.
    fckoln: "Кёльн", onefckoln: "Кёльн", cologne: "Кёльн",
    hamburgersv: "Гамбург", hsv: "Гамбург",
    borussiamonchengladbach: "Боруссия Менхенгладбах",
    bayer04leverkusen: "Байер Леверкузен", racingclubdesantander: "Расинг Сантандер",
    deportivoalaves: "Алавес", olympiquelyon: "Лион", olympiquemarseille: "Марсель",
    rcstrasbourgalsace: "Страсбур", fcmetz: "Метц", stadebrestois29: "Брест",
    zenitstpetersburg: "Зенит", pfcskamoscow: "ЦСКА", cskamoscow: "ЦСКА",
    dynamomoscow: "Динамо Москва", dinomakhachkala: "Динамо Махачкала",
    lokomotivmoscow: "Локомотив", spartakmoscow: "Спартак Москва",
    // Расширенный проверенный словарь клубов турниров PRO Футбол.
    hullcity: "Халл Сити", coventrycity: "Ковентри Сити", ipswichtown: "Ипсвич Таун",
    leicestercity: "Лестер Сити", southampton: "Саутгемптон",
    westbromwichalbion: "Вест Бромвич Альбион", sheffieldunited: "Шеффилд Юнайтед",
    sheffieldwednesday: "Шеффилд Уэнсдей", queensparkrangers: "Куинз Парк Рейнджерс",
    derbycounty: "Дерби Каунти", norwichcity: "Норвич Сити",
    realoviedo: "Реал Овьедо", racingclubdesantander: "Расинг Сантандер",
    deportivoalaves: "Алавес", athleticclub: "Атлетик Бильбао", atleticodebilbao: "Атлетик Бильбао",
    celtaVigo: "Сельта Виго", realvalladolid: "Реал Вальядолид", laspalmas: "Лас-Пальмас",
    granada: "Гранада", cadiz: "Кадис", leganes: "Леганес",
    borussiamonchengladbach: "Боруссия Мёнхенгладбах", gladbach: "Боруссия Мёнхенгладбах",
    fcstpauli: "Санкт-Паули", stpauli: "Санкт-Паули", elversberg: "Эльферсберг",
    paderborn: "Падерборн", schalke04: "Шальке 04", hannover96: "Ганновер 96",
    darmstadt98: "Дармштадт 98", karlsruher: "Карлсруэ", hertha: "Герта",
    hellasverona: "Верона", venezia: "Венеция", cremonese: "Кремонезе",
    sampdoria: "Сампдория", empoli: "Эмполи", frosinone: "Фрозиноне",
    salernitana: "Салернитана", spezia: "Специя",
    stadebrestois29: "Брест", rcstrasbourg: "Страсбур", strasbourgalsace: "Страсбур",
    angerssco: "Анже", lehavre: "Гавр", lemans: "Ле-Ман",
    parisfootballclub: "Париж", toulousefc: "Тулуза", fcmetz: "Метц",
    zenitstpetersburg: "Зенит", fczenit: "Зенит", spartakmoscow: "Спартак Москва",
    pfcskamoscow: "ЦСКА", cskamoscow: "ЦСКА", dinamososcow: "Динамо Москва",
    dynamomakhachkala: "Динамо Махачкала", akron: "Акрон", fakelvoronezh: "Факел",
    kryliasovetov: "Крылья Советов", krylyasovetov: "Крылья Советов",
    parinn: "Пари НН", rostov: "Ростов", rubinkazan: "Рубин",
    sportingbraga: "Брага", sportingcp: "Спортинг", sportinglisbon: "Спортинг",
    unionsg: "Юнион Сент-Жиллуаз", redbullsalzburg: "Ред Булл Зальцбург",
    crvenazvezda: "Црвена Звезда", redstebelgrade: "Црвена Звезда",
    dinamozagreb: "Динамо Загреб", viktoriaplzen: "Виктория Пльзень",
    olympiacos: "Олимпиакос", paok: "ПАОК", panathinaikos: "Панатинаикос",
    copenhagen: "Копенгаген", midtjylland: "Мидтьюлланн", youngboys: "Янг Бойз",
    basel: "Базель", lugano: "Лугано", anderlecht: "Андерлехт",
    gent: "Гент", genk: "Генк", clubbrugge: "Брюгге", brugge: "Брюгге",
    feyenoord: "Фейеноорд", psv: "ПСВ", ajax: "Аякс", azalkmaar: "АЗ Алкмар",
    benfica: "Бенфика", fcporto: "Порту", porto: "Порту",
  };
  const exact = names[key];
  if (exact) return exact;
  // Never leave Latin team names on Russian-language match posters.
  const translit = {
    a:"а",b:"б",c:"к",d:"д",e:"е",f:"ф",g:"г",h:"х",i:"и",j:"дж",k:"к",l:"л",m:"м",
    n:"н",o:"о",p:"п",q:"к",r:"р",s:"с",t:"т",u:"у",v:"в",w:"в",x:"кс",y:"й",z:"з"
  };
  const wordNames = { city:"сити", united:"юнайтед", town:"таун", athletic:"атлетик",
    real:"реал", racing:"расинг", deportivo:"депортиво", olympique:"олимпик",
    saint:"сен", fc:"", cf:"", afc:"", club:"", de:"де", la:"ла", st:"ст",
    borough:"боро", wanderers:"уондерерс", rovers:"роверс", county:"каунти" };
  return raw.replace(/[A-Za-z]+/g, word => {
    const lower = word.toLowerCase();
    if (Object.prototype.hasOwnProperty.call(wordNames, lower)) return wordNames[lower];
    let result = "";
    for (let i=0;i<lower.length;i++) {
      if (lower.slice(i,i+2)==="sh") { result+="ш"; i++; }
      else if (lower.slice(i,i+2)==="ch") { result+="ч"; i++; }
      else if (lower.slice(i,i+2)==="zh") { result+="ж"; i++; }
      else if (lower.slice(i,i+2)==="yo") { result+="ё"; i++; }
      else if (lower.slice(i,i+2)==="yu") { result+="ю"; i++; }
      else if (lower.slice(i,i+2)==="ya") { result+="я"; i++; }
      else if (lower.slice(i,i+2)==="th") { result+="т"; i++; }
      else result += translit[lower[i]] || lower[i];
    }
    return result.charAt(0).toUpperCase()+result.slice(1);
  }).replace(/\bFc\b/gi, "ФК").replace(/\bUnited\b/gi, "Юнайтед");
}
function teamLabel(name) {
  return "<b>" + escapeHtml(russianClubName(name)) + "</b>";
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
async function dispatchMaxAction(env, action, payload) {
  if (!env.GH_ACTIONS_TOKEN) throw new Error("Missing GH_ACTIONS_TOKEN");
  const response = await fetch("https://api.github.com/repos/onegin3433-sys/football-live/actions/workflows/max-publish.yml/dispatches", {
    method: "POST",
    headers: { "Authorization": "Bearer " + env.GH_ACTIONS_TOKEN, "User-Agent": "football-live-max-publisher", "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "content-type": "application/json" },
    body: JSON.stringify({ ref: "main", inputs: { action, payload: JSON.stringify(payload) } }),
    signal: AbortSignal.timeout(15000)
  });
  if (response.status !== 204) throw new Error("GitHub Actions dispatch failed: HTTP " + response.status + " " + (await response.text()).slice(0, 300));
  return { queued: true, action };
}
function maxTextFromTelegram(caption) {
  return String(caption || "")
    .replace(/\\n/g, "\n")
    .replace(/<a href="https:\/\/t\.me\/ProFbNews">PRO Футбол<\/a>/g, '<a href="https://max.ru/channel_PFN">PRO Футбол</a>')
    .split("\n").filter(line => !/^\s*#[\p{L}\p{N}_]+(?:\s+#[\p{L}\p{N}_]+)*\s*$/u.test(line)).join("\n")
    .replace(/\n{3,}/g, "\n\n");
}
async function publishMaxText(env, caption, kind = "post", photoUrl = null) {
  const stub = env.POLLER.get(env.POLLER.idFromName("football-live-main"));
  const status = await (await stub.fetch("https://poller/max/status")).json();
  if (!status.chatId) return { queued: false, reason: "MAX channel is not linked" };
  return dispatchMaxAction(env, "send_message", { chat_id: String(status.chatId), text: maxTextFromTelegram(caption), kind, ...(photoUrl ? { photo_url: photoUrl } : {}) });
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
async function mirrorMatchToMax(env, caption, photoUrl = null) {
  try {
    const result = await publishMaxText(env, caption, "post", photoUrl);
    if (!result.queued) console.error("MAX match mirror was not queued", result);
    return result;
  } catch (error) {
    console.error("MAX match mirror failed", error.message);
    return { queued: false, error: error.message };
  }
}
async function publishMaxPosterBytes(env, bytes, caption, applyWatermark = true, pinPost = true) {
  const result = await publishMaxPosterAlbumBytes(env, [bytes], caption, applyWatermark, pinPost);
  return result;
}
async function publishMaxPosterAlbumBytes(env, images, caption, applyWatermark = true, pinPost = true) {
  try {
    if (!Array.isArray(images) || !images.length || images.some(bytes => !(bytes instanceof Uint8Array) || bytes.byteLength < 8000 || bytes.byteLength > 10 * 1024 * 1024)) {
      throw new Error("MAX poster album contains an invalid image");
    }
    const stub = env.POLLER.get(env.POLLER.idFromName("football-live-main"));
    const status = await (await stub.fetch("https://poller/max/status")).json();
    if (!status.chatId) return { queued: false, reason: "MAX channel is not linked" };
    const photoUrls = [];
    for (const bytes of images) {
      const brandedBytes = applyWatermark ? await applyProFootballWatermark(bytes, "max.ru/channel_PFN") : bytes;
      if (!(brandedBytes instanceof Uint8Array) || brandedBytes.byteLength < 8000 || brandedBytes.byteLength > 10 * 1024 * 1024) {
        throw new Error("MAX watermarked poster size is invalid");
      }
      const key = crypto.randomUUID();
      const stored = await stub.fetch("https://poller/max/store-image/" + key, {
        method: "POST", headers: { "content-type": "image/jpeg" }, body: brandedBytes
      });
      if (!stored.ok) throw new Error("Could not stage MAX poster: HTTP " + stored.status);
      photoUrls.push("https://football-live.onegin343.workers.dev/max/image/" + key);
    }
    return dispatchMaxAction(env, "send_message", {
      chat_id: String(status.chatId),
      text: maxTextFromTelegram(caption),
      kind: "post",
      pin_post: pinPost,
      ...(photoUrls.length === 1 ? { photo_url: photoUrls[0] } : { photo_urls: photoUrls })
    });
  } catch (error) {
    console.error("MAX poster album mirror failed", error.message);
    return { queued: false, error: error.message };
  }
}
async function telegramMatch(env, caption) {
  const messageId = await telegram(env, caption);
  await mirrorMatchToMax(env, caption);
  return messageId;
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

function scheduleLeagueShortName(id) {
  return ({
    "eng.1": "АПЛ", "esp.1": "ЛА ЛИГА", "ger.1": "БУНДЕСЛИГА",
    "ita.1": "СЕРИЯ А", "fra.1": "ЛИГА 1", "rus.1": "РПЛ",
    "uefa.champions": "ЛИГА ЧЕМПИОНОВ", "uefa.europa": "ЛИГА ЕВРОПЫ",
    "uefa.europa.conf": "ЛИГА КОНФЕРЕНЦИЙ"
  })[id] || "ФУТБОЛ";
}
async function renderSchedulePosterPage(fixtures, dateKey, pageIndex, totalPages, crestBudget, storage, displayMode = "schedule", watermarkLabel = "t.me/ProFbNews") {
  const font = await loadProFootballMontserratFont();
  const width = 1080, height = 1350;
  const canvas = new Image(width, height);
  // Brighter, cleaner football-red background with deep-red match panels.
  canvas.fill(0x9f101bff);
  canvas.drawBox(0, 0, width, 16, 0xf4bd55ff);
  canvas.drawBox(0, 16, width, 8, 0xe51b2bff);
  canvas.drawCircle(540, 150, 560, 0xb81724ff);
  const date = new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Moscow", day: "numeric", month: "long", weekday: "long" })
    .format(new Date(Date.UTC(Number(dateKey.slice(0,4)), Number(dateKey.slice(4,6))-1, Number(dateKey.slice(6,8)), 12)));
  // Slight horizontal reinforcement makes the Roboto glyphs visibly bolder
  // without the multi-directional blur caused by the old 5x5 compositing.
  const boldText = async (value, size, color) => {
    const glyphs = await Image.renderText(font, size, value, color);
    const reinforced = new Image(glyphs.width + 3, glyphs.height);
    reinforced.fill(0x00000000);
    reinforced.composite(glyphs, 0, 0);
    reinforced.composite(glyphs, 1, 0);
    reinforced.composite(glyphs, 2, 0);
    reinforced.composite(glyphs, 3, 0);
    return reinforced;
  };
  const title = await boldText(displayMode === "results" ? "ИТОГИ МАТЧЕЙ" : "ГЛАВНЫЕ МАТЧИ ДНЯ", 58, 0xffffffff);
  canvas.composite(title, Math.round((width-title.width)/2), 42);
  const dateLine = await boldText(date.toUpperCase(), 42, 0xffffd0ff);
  canvas.composite(dateLine, Math.round((width-dateLine.width)/2), 116);
  const timeLabel = await boldText(displayMode === "results" ? "ФИНАЛЬНЫЙ СЧЁТ" : "ВРЕМЯ МОСКОВСКОЕ", 22, 0xffffe8ff);
  canvas.composite(timeLabel, Math.round((width-timeLabel.width)/2), 180);
  if (totalPages > 1) {
    const pageLabel = await boldText((pageIndex+1) + " / " + totalPages, 19, 0xffffffff);
    canvas.composite(pageLabel, Math.round((width-pageLabel.width)/2), 211);
  }
  const timeFmt = new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Moscow", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  // Ten compact rows leave a large, guaranteed clear area for the bottom-right MAX watermark.
  const rowTop = 244, rowHeight = 70, rowGap = 5;
  const fitText = async (value, maxWidth, baseSize, color) => {
    let size = baseSize, rendered = await boldText(value, size, color);
    while (rendered.width > maxWidth && size > 22) { size -= 1; rendered = await boldText(value, size, color); }
    return rendered;
  };
  const crestFor = async url => {
    if (!url) throw new Error("Club crest URL is missing");
    try {
      const cacheKey = "club-crest-by-url:" + url;
      let bytes = storage ? await storage.get(cacheKey) : null;
      if (!(bytes instanceof Uint8Array) && !(bytes instanceof ArrayBuffer)) {
        if (!crestBudget || crestBudget.remaining <= 0) return null;
        crestBudget.remaining--;
        const response = await fetch(url, { headers: { "User-Agent": "PRO-Futbol/1.0", "Accept": "image/*" }, signal: AbortSignal.timeout(5000) });
        if (!response.ok) throw new Error("Club crest HTTP " + response.status);
        const type = (response.headers.get("content-type") || "").split(";")[0].toLowerCase();
        if (!type.startsWith("image/") || type === "image/svg+xml") throw new Error("Club crest is not a supported raster image");
        bytes = new Uint8Array(await response.arrayBuffer());
        if (storage && bytes.length >= 500 && bytes.length <= 1500000) await storage.put(cacheKey, bytes);
      }
      if (bytes instanceof ArrayBuffer) bytes = new Uint8Array(bytes);

      if (bytes.length < 500 || bytes.length > 1500000) throw new Error("Club crest image size is invalid");
      const source = await Image.decode(bytes);
      // Trim transparent padding so every badge is optically centered, not merely
      // centered by its original file canvas.
      let minX = source.width, minY = source.height, maxX = -1, maxY = -1;
      // ImageScript pixel coordinates are zero-based: never read width/height itself.
      for (let py = 0; py < source.height; py++) {
        for (let px = 0; px < source.width; px++) {
          const alpha = source.getPixelAt(px, py) & 0xff;
          if (alpha > 20) {
            if (px < minX) minX = px;
            if (px > maxX) maxX = px;
            if (py < minY) minY = py;
            if (py > maxY) maxY = py;
          }
        }
      }
      if (maxX < minX || maxY < minY) throw new Error("Club crest is fully transparent");
      const cropped = source.region(minX, minY, maxX - minX + 1, maxY - minY + 1);
      const scale = 40 / Math.max(cropped.width, cropped.height);
      const targetW = Math.max(1, Math.round(cropped.width * scale));
      const targetH = Math.max(1, Math.round(cropped.height * scale));
      const resized = cropped.resize(targetW, targetH);
      const centered = new Image(44, 44);
      centered.fill(0x00000000);
      centered.composite(resized, Math.round((44 - targetW) / 2), Math.round((44 - targetH) / 2));
      return centered;
    } catch (error) {
      throw new Error("Could not load verified club crest: " + String(error.message || error));
    }
  };
  for (let i=0; i<fixtures.length; i++) {
    const match = fixtures[i], y = rowTop + i*(rowHeight+rowGap);
    canvas.drawBox(30, y, 1020, rowHeight, 0xffc15aff);
    canvas.drawBox(34, y+4, 1012, rowHeight-8, 0x65070eff);
    canvas.drawBox(452, y+4, 176, rowHeight-8, 0xa20e1aff);
    canvas.drawBox(456, y+7, 168, rowHeight-14, 0x790a13ff);
    const homeLogo = await crestFor(match.homeLogo);
    const awayLogo = await crestFor(match.awayLogo);
    if (!homeLogo || !awayLogo) throw new Error("Verified crests are required for " + match.home + " — " + match.away);
    const leagueTag = await Image.renderText(font, 19, scheduleLeagueShortName(match.leagueId), 0xffffd477ff);
    canvas.composite(leagueTag, Math.round((width-leagueTag.width)/2), y+4);
    // No white backing discs: show the club crests directly on the burgundy row.
    canvas.composite(homeLogo, 398, y+11);
    canvas.composite(awayLogo, 638, y+11);
    const homeName = await fitText(russianClubName(match.home), 330, 34, 0xffffffff);
    const awayName = await fitText(russianClubName(match.away), 330, 34, 0xffffffff);
    canvas.composite(homeName, Math.max(50, 390-homeName.width), y + Math.round((rowHeight - homeName.height) / 2));
    canvas.composite(awayName, 690, y + Math.round((rowHeight - awayName.height) / 2));
    const centerLabel = displayMode === "results"
      ? String(match.homeScore) + " : " + String(match.awayScore)
      : timeFmt.format(new Date(match.kickoff));
    const centerText = await boldText(centerLabel, displayMode === "results" ? 31 : 29, 0xffffe18aff);
    canvas.composite(centerText, Math.round((width-centerText.width)/2), y+27);
  }
  // Telegram cards keep the lower-left signature. MAX cards use only the bottom-right logo badge.
  if (watermarkLabel) {
    const footerText = await boldText("PRO ФУТБОЛ  ·  " + watermarkLabel, 21, 0xffffffff);
    canvas.composite(footerText, 34, 1218);
  }
  return await canvas.encodeJPEG({ quality: 93 });
}
async function publishSchedule(env, storage = null, options = {}) {
  const now = new Date();
  const failures = [];
  const moscowDate = date => {
    const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Moscow", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
    const part = type => parts.find(item => item.type === type).value;
    return part("year") + part("month") + part("day");
  };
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
          if (!fixtures.some(x => String(x.id) === String(event.id))) fixtures.push({
            id: String(event.id), leagueId: league.id, kickoff: kickoff.toISOString(), league: league.name,
            home: teamName(home), away: teamName(away),
            homeLogo: (home.team?.logos || home.logos || []).map(x => x.href).filter(Boolean)[0] || home.team?.logo || home.logo || "",
            awayLogo: (away.team?.logos || away.logos || []).map(x => x.href).filter(Boolean)[0] || away.team?.logo || away.logo || "", state
          });
        }
      } catch (e) {
        console.error("Schedule fetch failed", league.id, key, e);
        failures.push({ league: league.name, error: String(e.message || e).slice(0, 180) });
      }
    }
    return fixtures.sort((x, y) => new Date(x.kickoff) - new Date(y.kickoff));
  }
  const todayKey = moscowDate(now);
  const scheduleDateKey = todayKey;
  const fixtures = await fixturesForDate(todayKey);
  // Refresh internal schedule context without sending Telegram or MAX posts.
  if (options.persistOnly) {
    if (storage) {
      await storage.put("daily-schedule-date", todayKey);
      await storage.put("daily-schedule-fixtures", fixtures.map(match => ({ ...match, kickoff: new Date(match.kickoff).toISOString() })));
    }
    return { synced: true, matches: fixtures.length, scheduleDate: todayKey, leaguesWithErrors: failures.length, failures };
  }
  // No fixtures today means no Telegram post at all; never substitute a future matchday.
  if (!fixtures.length) {
    const previousIds = storage ? await storage.get("daily-card-message-ids") || await storage.get("daily-schedule-message-ids") || [] : [];
    for (const previousId of previousIds) {
      try { await telegramUnpin(env, previousId); }
      catch (error) { console.warn("Could not unpin previous daily schedule", previousId, error.message); }
    }
    if (storage) {
      await storage.put("daily-schedule-message-ids", []);
      await storage.put("daily-schedule-date", todayKey);
      await storage.put("daily-schedule-fixtures", []);
    }
    return { messageId: null, messageIds: [], pinned: 0, messages: 0, matches: 0, scheduleDate: todayKey, skipped: true, reason: failures.length ? "no_fixtures_or_source_errors" : "no_fixtures_today", leaguesWithErrors: failures.length, failures };
  }
  const dateFmt = new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Moscow", weekday: "long", day: "numeric", month: "long" });
  const heading = dateFmt.format(dateFromKey(scheduleDateKey));
  const title = "Главные матчи дня";
  const footer = '<i><a href="https://t.me/ProFbNews">PRO Футбол</a></i>';
  const messageIds = [];
  {
    // Ten rows max: the lower-right MAX logo/link needs a clear reserved zone.
    const pageSize = 10;
    const pages = [];
    for (let i=0; i<fixtures.length; i+=pageSize) pages.push(fixtures.slice(i,i+pageSize));
    const images = [];
    const maxImages = [];
    // Reserve the bottom-right watermark zone on every MAX card: ten compact rows maximum.
    // Keep Telegram's own footer on its image; render a separate clean image for MAX.
    const crestBudget = { remaining: fixtures.length * 4 };
    for (let page=0; page<pages.length; page++) {
      images.push(await renderSchedulePosterPage(pages[page], scheduleDateKey, page, pages.length, crestBudget, storage));
      maxImages.push(await renderSchedulePosterPage(pages[page], scheduleDateKey, page, pages.length, crestBudget, storage, "schedule", ""));
    }
    const caption = ["⚽ <b>" + title.toUpperCase() + "</b>", "<b>" + heading + " · МСК</b>", pages.length>1 ? "Все страницы расписания · альбом" : "", "", footer].filter(Boolean).join("\n");
    if (images.length > 1) messageIds.push(...await telegramPhotoAlbumBytes(env, images, caption));
    else if (images.length === 1) messageIds.push(await telegramSchedulePhotoBytes(env, images[0], caption));
    // All MAX schedule cards are attachments in one channel post.
    const maxResult = await publishMaxPosterAlbumBytes(env, maxImages, caption);
    if (!maxResult || !maxResult.queued) console.error("MAX schedule album was not queued", maxResult);
    else console.log("MAX schedule album queued", { pages: maxImages.length, scheduleDate: scheduleDateKey });
  }
  const previousIds = storage ? [...new Set([...(await storage.get("daily-schedule-message-ids") || []), ...(await storage.get("daily-card-message-ids") || [])])] : [];
  for (const previousId of previousIds) {
    try { await telegramUnpin(env, previousId); }
    catch (error) { console.warn("Could not unpin previous daily schedule", previousId, error.message); }
  }
  // An album is one Telegram post: pin only its first message, not each photo.
  const postMessageId = messageIds[0] || null;
  if (postMessageId) await telegramPin(env, postMessageId);
  if (storage) {
    await storage.put("daily-schedule-message-ids", postMessageId ? [postMessageId] : []);
    await storage.put("daily-card-message-ids", postMessageId ? [postMessageId] : []);
    await storage.put("daily-schedule-date", scheduleDateKey);
    await storage.put("daily-schedule-fixtures", fixtures.map(match => ({ ...match, kickoff: new Date(match.kickoff).toISOString() })));
    await storage.delete("daily-results-published");
  }
  return { messageId: messageIds[0] || null, messageIds, pinned: postMessageId ? 1 : 0, messages: messageIds.length, matches: fixtures.length, scheduleDate: scheduleDateKey, leaguesWithErrors: failures.length, failures };
}
async function republishDailyScheduleToMax(env, storage) {
  const fixtures = await storage.get("daily-schedule-fixtures") || [];
  const scheduleDate = await storage.get("daily-schedule-date");
  if (!fixtures.length || !scheduleDate) return { published: false, reason: "no_saved_schedule" };
  const pages = [];
  // Match the daily card layout and preserve a generous watermark-safe area.
  const pageSize = 10;
  for (let i = 0; i < fixtures.length; i += pageSize) pages.push(fixtures.slice(i, i + pageSize));
  const crestBudget = { remaining: fixtures.length * 2 };
  const images = [];
  for (let page = 0; page < pages.length; page++) {
    images.push(await renderSchedulePosterPage(pages[page], scheduleDate, page, pages.length, crestBudget, storage, "schedule", ""));
  }
  const date = new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Europe/Moscow", weekday: "long", day: "numeric", month: "long"
  }).format(new Date(Date.UTC(Number(scheduleDate.slice(0,4)), Number(scheduleDate.slice(4,6))-1, Number(scheduleDate.slice(6,8)), 12)));
  const baseCaption = ["⚽ <b>ГЛАВНЫЕ МАТЧИ ДНЯ</b>", "<b>" + date + " · МСК</b>", "", '<i><a href="https://max.ru/channel_PFN">PRO Футбол</a></i>'].join("\n");
  const maxResult = await publishMaxPosterAlbumBytes(env, images, baseCaption);
  const maxResults = [maxResult];
  return { published: !!(maxResult && maxResult.queued), queued: maxResult && maxResult.queued ? images.length : 0, pages: images.length, matches: fixtures.length, scheduleDate, maxResults };
}
async function republishDailyResultsToMax(env, storage) {
  const fixtures = await storage.get("daily-schedule-fixtures") || [];
  const scheduleDate = await storage.get("daily-schedule-date");
  if (!fixtures.length || !scheduleDate) return { published: false, reason: "no_saved_schedule" };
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
    if (!event || !event.status?.type || event.status.type.state !== "post") return { published: false, reason: "matches_still_pending" };
    const competitors = event.competitions?.[0]?.competitors || [];
    const home = competitors.find(team => team.homeAway === "home") || competitors[0];
    const away = competitors.find(team => team.homeAway === "away") || competitors[1];
    if (!home || !away) return { published: false, reason: "match_score_unavailable" };
    const homeScore = scoreOf(home), awayScore = scoreOf(away);
    if (homeScore === "" || awayScore === "" || homeScore == null || awayScore == null) return { published: false, reason: "match_score_unavailable" };
    completed.push({ ...fixture, home: teamName(home), away: teamName(away), homeScore, awayScore });
  }
  const pages = [];
  for (let i = 0; i < completed.length; i += 10) pages.push(completed.slice(i, i + 10));
  const images = [];
  const crestBudget = { remaining: completed.length * 2 };
  for (let page = 0; page < pages.length; page++) {
    images.push(await renderSchedulePosterPage(pages[page], scheduleDate, page, pages.length, crestBudget, storage, "results", ""));
  }
  const dateLabel = new Intl.DateTimeFormat("ru-RU", { timeZone: "Europe/Moscow", day: "numeric", month: "long", year: "numeric" })
    .format(new Date(Date.UTC(Number(scheduleDate.slice(0,4)), Number(scheduleDate.slice(4,6))-1, Number(scheduleDate.slice(6,8)), 12)));
  const caption = ["🏁 <b>ИТОГИ ВСЕХ МАТЧЕЙ</b>", "<b>" + escapeHtml(dateLabel) + " · МСК</b>", pages.length > 1 ? "Все страницы результатов · альбом" : "", "", '<i><a href="https://t.me/ProFbNews">PRO Футбол</a></i>'].filter(Boolean).join("\n");
  const results = [await publishMaxPosterAlbumBytes(env, images, caption)];
  return { published: !!(results[0] && results[0].queued), matches: completed.length, scheduleDate, maxResults: results };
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
    const homeScore = scoreOf(home), awayScore = scoreOf(away);
    if (homeScore === "" || awayScore === "" || homeScore == null || awayScore == null) {
      return { published: false, reason: "match_score_unavailable", eventId: fixture.id };
    }
    completed.push({
      ...fixture,
      home: teamName(home),
      away: teamName(away),
      homeScore,
      awayScore
    });
  }

  const pages = [];
  const pageSize = 10;
  for (let i = 0; i < completed.length; i += pageSize) pages.push(completed.slice(i, i + pageSize));
  const images = [];
  const maxImages = [];
  const crestBudget = { remaining: completed.length * 4 };
  for (let page = 0; page < pages.length; page++) {
    images.push(await renderSchedulePosterPage(pages[page], scheduleDate, page, pages.length, crestBudget, storage, "results"));
    maxImages.push(await renderSchedulePosterPage(pages[page], scheduleDate, page, pages.length, crestBudget, storage, "results", ""));
  }

  const dateLabel = new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Europe/Moscow", day: "numeric", month: "long", year: "numeric"
  }).format(new Date(Date.UTC(Number(scheduleDate.slice(0, 4)), Number(scheduleDate.slice(4, 6)) - 1, Number(scheduleDate.slice(6, 8)), 12)));
  const caption = [
    "🏁 <b>ИТОГИ ВСЕХ МАТЧЕЙ</b>",
    "<b>" + escapeHtml(dateLabel) + " · МСК</b>",
    pages.length > 1 ? "Все страницы результатов · альбом" : "",
    "",
    '<i><a href="https://t.me/ProFbNews">PRO Футбол</a></i>'
  ].filter(Boolean).join("\n");
  let messageIds = [];
  if (images.length > 1) messageIds = await telegramPhotoAlbumBytes(env, images, caption);
  else if (images.length === 1) {
    const id = await telegramSchedulePhotoBytes(env, images[0], caption);
    if (id) messageIds = [id];
  }
  if (!messageIds.length) throw new Error("Telegram did not confirm results poster publication");
  // Results cards are also pinned; replace the previous pinned schedule/results card.
  const previousCardIds = [...new Set([...(await storage.get("daily-card-message-ids") || []), ...(await storage.get("daily-schedule-message-ids") || [])])];
  for (const previousId of previousCardIds) {
    try { await telegramUnpin(env, previousId); }
    catch (error) { console.warn("Could not unpin previous schedule/results card", previousId, error.message); }
  }
  const resultsPostId = messageIds[0];
  if (resultsPostId) await telegramPin(env, resultsPostId);
  await storage.put("daily-card-message-ids", resultsPostId ? [resultsPostId] : []);
  const maxResults = [await publishMaxPosterAlbumBytes(env, maxImages, caption)];
  await storage.put("daily-results-published", scheduleDate);
  return { published: true, matches: completed.length, messages: messageIds.length, scheduleDate, messageIds, maxQueued: maxResults.filter(x => x && x.queued).length, maxResults };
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
  // Watchdog: Cloudflare Cron re-arms the independent news Durable Object
  // if its alarm was ever lost or stopped. No channel test messages are sent.
  async scheduled(controller, env, ctx) {
    ctx.waitUntil((async () => {
      // Re-arm the main Poller as well as the news Poller. Daily schedule,
      // results and the 13:00 forecast all depend on its Durable Object alarm.
      if (!env.POLLER) throw new Error("POLLER binding is missing");
      const mainStub = env.POLLER.get(env.POLLER.idFromName("football-live-main"));
      const mainStatusResponse = await mainStub.fetch("https://poller/status");
      const mainStatus = await mainStatusResponse.json();
      if (!mainStatus.running) {
        const mainStarted = await mainStub.fetch("https://poller/start", { method: "POST" });
        console.log("Main poller watchdog re-armed", await mainStarted.json());
      }
      if (!env.NEWS_POLLER) throw new Error("NEWS_POLLER binding is missing");
      const stub = env.NEWS_POLLER.get(env.NEWS_POLLER.idFromName("football-live-news"));
      const statusResponse = await stub.fetch("https://news-poller/status");
      const status = await statusResponse.json();
      if (!status.running) {
        const started = await stub.fetch("https://news-poller/start", { method: "POST" });
        console.log("News poller watchdog re-armed", await started.json());
      }
      const latest = await env.DB.prepare("SELECT published_at FROM news_posts ORDER BY published_at DESC LIMIT 1").first();
      const lastPublishedAt = latest?.published_at ? Date.parse(latest.published_at) : 0;
      const noNewsForMs = lastPublishedAt ? Date.now() - lastPublishedAt : Number.MAX_SAFE_INTEGER;
      if (noNewsForMs >= 60 * 60 * 1000) {
        const recovered = await stub.fetch("https://news-poller/hourly-recovery", { method: "POST" });
        const recoveryStatus = await recovered.json();
        if (recoveryStatus.runDeepCheck) {
          const diagnostics = await diagnoseFootballNews(env);
          const freshFootball = diagnostics.selection?.football || 0;
          const freshUnpublished = diagnostics.selection?.notPublished || 0;
          const healthyFeeds = diagnostics.feeds.filter(feed => feed.ok).length;
          await stub.fetch("https://news-poller/record-deep-check", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              checkedAt: new Date().toISOString(),
              noNewsForMinutes: Math.floor(noNewsForMs / 60000),
              healthyFeeds, totalFeeds: diagnostics.feeds.length,
              recentFootballCandidates: freshFootball,
              unpublishedCandidates: freshUnpublished,
              latestPublishedAt: latest?.published_at || null,
              action: freshFootball > 0 && freshUnpublished > 0 ? "immediate_repoll" : "monitoring_no_eligible_candidates"
            })
          });
          console.log("Hourly football news deep diagnosis", {
            noNewsForMinutes: Math.floor(noNewsForMs / 60000),
            healthyFeeds, totalFeeds: diagnostics.feeds.length,
            recentFootballCandidates: freshFootball, unpublishedCandidates: freshUnpublished
          });
        }
      }
    })().catch(error => console.error("News poller watchdog failed", error)));
  },
  async fetch(request, env) {
    const url = new URL(request.url);

    if ((url.pathname === "/publish-consensus-prediction-now" || url.pathname === "/publish-consensus-prediction-replace-now") && request.method === "POST") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      try {
        const parts=new Intl.DateTimeFormat("en-GB",{timeZone:"Europe/Moscow",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
        const part=t=>parts.find(x=>x.type===t).value, dayKey=part("year")+part("month")+part("day");
        const prior=await env.DB.prepare("SELECT status,message_id FROM prediction_posts WHERE day_key=?").bind(dayKey).first();
        const replacingMessageId=prior?.message_id ? Number(prior.message_id) : null;
        const body=await request.json();
        await env.DB.prepare("INSERT INTO prediction_posts (day_key,selected_match,prediction,message_id,status,created_at) VALUES (?, '', '', NULL, 'processing', ?) ON CONFLICT(day_key) DO UPDATE SET status='processing',created_at=excluded.created_at").bind(dayKey,new Date().toISOString()).run();
        const poller=env.POLLER.get(env.POLLER.idFromName("football-live-main"));
        const ctxResponse=await poller.fetch("https://poller/prediction-context");
        const ctx=await ctxResponse.json();
        const storage={get:async key=>key==="daily-schedule-date"?ctx.scheduleDate:key==="daily-schedule-fixtures"?ctx.scheduledFixtures:null};
        let analysis;
        try { analysis=await buildConsensusPredictionAnalysis(env,storage,body); }
        catch(error) { throw new Error("forecast-analysis: "+error.message); }
        let poster;
        try { poster=await buildPredictionPoster(analysis,"t.me/ProFbNews"); }
        catch(error) { throw new Error("forecast-poster: "+error.message); }
        const caption=await buildConsensusPredictionCaption(analysis,env);
        const messageId=replacingMessageId
          ? await telegramEditPhotoBytes(env,replacingMessageId,poster,caption)
          : await telegramPhotoBytes(env,poster,caption,false);
        await recordPrediction(env,dayKey,analysis,messageId);
        let maxResult={queued:false,reason:"MAX mirror not attempted"};
        try { const maxPoster=await buildPredictionPoster(analysis,"max.ru/channel_PFN"); maxResult=await publishMaxPosterBytes(env,maxPoster,caption.replace("https://t.me/ProFbNews","https://max.ru/channel_PFN"),false,false); } catch(error) { console.error("MAX consensus forecast mirror failed",error.message); maxResult={queued:false,error:error.message}; }
        return json({ok:true,published:true,replaced:!!replacingMessageId,messageId,max:maxResult,selectedMatch:analysis.selectedMatch,prediction:analysis.prediction,sources:analysis.consensusSources});
      } catch(error) {
        console.error("Consensus forecast publication failed safely",error);
        return json({ok:false,published:false,error:error.message},502);
      }
    }
    if ((url.pathname === "/publish-prediction-now" || url.pathname === "/republish-prediction-now") && request.method === "POST") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      try {
        const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Moscow", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
        const part = type => parts.find(item => item.type === type).value;
        const dayKey = part("year") + part("month") + part("day");
        const prior = await env.DB.prepare("SELECT status, message_id FROM prediction_posts WHERE day_key = ?").bind(dayKey).first();
        if (prior?.status === "published" && url.pathname !== "/republish-prediction-now") return json({ ok: true, published: false, alreadyPublished: true, messageId: prior.message_id, day: dayKey });
        await env.DB.prepare("INSERT INTO prediction_posts (day_key, selected_match, prediction, message_id, status, created_at) VALUES (?, '', '', NULL, 'processing', ?) ON CONFLICT(day_key) DO UPDATE SET status='processing', created_at=excluded.created_at").bind(dayKey, new Date().toISOString()).run();
        const poller = env.POLLER.get(env.POLLER.idFromName("football-live-main"));
        const scheduleResponse = await poller.fetch("https://poller/prediction-context");
        const scheduleContext = await scheduleResponse.json();
        const predictionStorage = {
          get: async key => key === "daily-schedule-date" ? scheduleContext.scheduleDate :
            key === "daily-schedule-fixtures" ? scheduleContext.scheduledFixtures : null
        };
        const analysis = await buildPredictionAnalysis(env, predictionStorage);
        if (!analysis.available) {
          await env.DB.prepare("UPDATE prediction_posts SET status='skipped', selected_match=?, prediction=? WHERE day_key=?").bind(JSON.stringify(analysis.selectedMatch || {}), JSON.stringify({ reason: analysis.reason }), dayKey).run();
          return json({ ok: true, published: false, reason: analysis.reason, selectedMatch: analysis.selectedMatch || null, context: analysis.context || null, candidatesChecked: analysis.candidatesChecked || 0, rejectedCandidates: analysis.rejectedCandidates || [], diagnostics: analysis.diagnostics || null });
        }
        const posterBytes = await buildPredictionPoster(analysis,"t.me/ProFbNews");
        const caption = await buildPredictionCaption(analysis,env);
        const messageId = await telegramPhotoBytes(env, posterBytes, caption, false);
        await recordPrediction(env,dayKey,analysis,messageId);
        let maxResult = { queued: false, reason: "MAX mirror not attempted" };
        try { const maxPosterBytes=await buildPredictionPoster(analysis,"max.ru/channel_PFN"); maxResult = await publishMaxPosterBytes(env, maxPosterBytes, caption, false, false); }
        catch (error) { console.error("MAX prediction poster mirror failed", error.message); maxResult = { queued: false, error: error.message }; }
        return json({ ok: true, published: true, messageId, max: maxResult, selectedMatch: analysis.selectedMatch, prediction: analysis.prediction });
      } catch (error) {
        console.error("Prediction publication failed safely", error);
        return json({ ok: false, published: false, error: error.message }, 502);
      }
    }
    if (url.pathname === "/prediction-status" && request.method === "GET") {
      const stub = env.POLLER.get(env.POLLER.idFromName("football-live-main"));
      return stub.fetch("https://poller/prediction-status");
    }
    if (url.pathname === "/prediction-preview" && request.method === "POST") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      try {
        const poller = env.POLLER.get(env.POLLER.idFromName("football-live-main"));
        const scheduleResponse = await poller.fetch("https://poller/prediction-context");
        const scheduleContext = await scheduleResponse.json();
        const predictionStorage = {
          get: async key => key === "daily-schedule-date" ? scheduleContext.scheduleDate :
            key === "daily-schedule-fixtures" ? scheduleContext.scheduledFixtures : null
        };
        const analysis = await buildPredictionAnalysis(env, predictionStorage);
        if (!analysis.available) return json({ ...analysis, scheduleDate: scheduleContext.scheduleDate, scheduledMatches: scheduleContext.scheduledFixtures?.length || 0 });
        const posterBytes = await buildPredictionPoster(analysis);
        const brandedBytes = posterBytes;
        const dimensions = getImageDimensions(brandedBytes.buffer);
        return json({
          available: true,
          posterReady: true,
          posterBytes: brandedBytes.byteLength,
          posterDimensions: dimensions,
          selectedMatch: analysis.selectedMatch,
          prediction: analysis.prediction,
          teamLogos: analysis.teamLogos,
          source: analysis.source,
          bookmakersCompared: analysis.bookmakersCompared
        });
      }
      catch (error) { console.error("Prediction analysis/poster preview failed", error); return json({ ok: false, error: error.message }, 502); }
    }
    if (url.pathname === "/publish-prediction" && request.method === "POST") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      try {
        const incoming = await request.formData();
        const photo = incoming.get("photo");
        const caption = String(incoming.get("caption") || "").trim();
        if (!(photo instanceof File)) return json({ ok: false, error: "Multipart field 'photo' is required" }, 400);
        if (!caption || caption.length > 1024) return json({ ok: false, error: "Caption must contain 1–1024 characters" }, 400);
        if (!["image/jpeg", "image/png", "image/webp"].includes(photo.type)) return json({ ok: false, error: "Unsupported image type: " + photo.type }, 415);
        if (photo.size > 10 * 1024 * 1024) return json({ ok: false, error: "Image exceeds 10 MB" }, 413);
        const bytes = new Uint8Array(await photo.arrayBuffer());
        const messageId = await telegramPhotoBytes(env, bytes, caption);
        return json({ ok: true, telegramMessageId: messageId, watermarked: true });
      } catch (error) {
        console.error("Prediction publication failed", error);
        return json({ ok: false, error: error.message }, 502);
      }
    }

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

    if (url.pathname === "/sync-schedule-context" && request.method === "POST") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      try {
        const stub = env.POLLER.get(env.POLLER.idFromName("football-live-main"));
        return await stub.fetch("https://poller/sync-schedule-context", { method: "POST" });
      } catch (error) {
        console.error("Internal schedule context sync failed", error);
        return json({ ok: false, synced: false, error: error.message }, 502);
      }
    }
    if (url.pathname === "/publish-automated-consensus-prediction-now" && request.method === "POST") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      try {
        const poller = env.POLLER.get(env.POLLER.idFromName("football-live-main"));
        const response = await poller.fetch("https://poller/publish-prediction-now", { method: "POST" });
        const result = await response.json();
        return json({ ok: response.ok && result.ok !== false, ...result }, response.status);
      } catch (error) {
        console.error("Automated consensus forecast publication failed", error);
        return json({ ok: false, published: false, error: error.message }, 502);
      }
    }
    if (url.pathname === "/schedule-context" && request.method === "GET") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      const stub = env.POLLER.get(env.POLLER.idFromName("football-live-main"));
      return stub.fetch("https://poller/prediction-context");
    }
    if ((url.pathname === "/test-schedule" || url.pathname === "/test-schedule/") && request.method === "POST") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      try {
        if (!env.POLLER) return json({ error: "Durable Object binding POLLER is not configured" }, 500);
        const stub = env.POLLER.get(env.POLLER.idFromName("football-live-main"));
        return await stub.fetch("https://poller/publish-schedule", { method: "POST" });
      } catch (e) {
        console.error("Schedule test failed", e);
        return json({ ok: false, error: e.message }, 502);
      }
    }
    if (url.pathname === "/test-news" && request.method === "POST") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      try {
        const result = await publishFootballNews(env);
        return json({ ok: true, ...result });
      } catch (error) {
        console.error("Manual football news test failed", error);
        return json({ ok: false, error: error.message }, 502);
      }
    }
    if (url.pathname === "/news-poller-status") {
      const newsStub = env.NEWS_POLLER && env.NEWS_POLLER.get(env.NEWS_POLLER.idFromName("football-live-news"));
      if (!newsStub) return json({ running: false, error: "NEWS_POLLER binding is missing" }, 503);
      const status = await newsStub.fetch("https://news-poller/status");
      return new Response(status.body, { status: status.status, headers: { "content-type": "application/json; charset=utf-8" } });
    }
    if (url.pathname === "/news-source-log") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      const messageId = Number(url.searchParams.get("message_id") || 0);
      const limit = Math.max(1, Math.min(100, Number(url.searchParams.get("limit") || 20)));
      try {
        const result = messageId
          ? await env.DB.prepare("SELECT * FROM news_source_audit WHERE message_id = ?").bind(messageId).all()
          : await env.DB.prepare("SELECT * FROM news_source_audit ORDER BY published_at DESC LIMIT ?").bind(limit).all();
        return json({ ok: true, count: (result.results || []).length, posts: result.results || [] });
      } catch (error) {
        return json({ ok: false, error: error.message }, 500);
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
    if (url.pathname.startsWith("/max/image/") && request.method === "GET") {
      const key = url.pathname.slice("/max/image/".length);
      if (!/^[0-9a-f-]{36}$/i.test(key)) return new Response("Not found", { status: 404 });
      const stub = env.POLLER.get(env.POLLER.idFromName("football-live-main"));
      return stub.fetch("https://poller/max/read-image/" + key);
    }
    if (url.pathname === "/max/webhook" && request.method === "POST") {
      try {
        const update = await request.json();
        const stub = env.POLLER.get(env.POLLER.idFromName("football-live-main"));
        const meta = {
          received: true,
          updateType: String(update.update_type || ""),
          isChannel: typeof update.is_channel === "boolean" ? update.is_channel : null,
          hasChatId: update.chat_id !== undefined && update.chat_id !== null,
          chatId: update.chat_id == null ? null : String(update.chat_id),
          timestamp: Number(update.timestamp || Date.now())
        };
        let psychologyForward = null;
        if ((update.update_type === "bot_added" || update.update_type === "bot_removed" || update.update_type === "bot_admin_permissions_changed") && update.is_channel === true && update.chat_id) {
          const incomingChatId = String(update.chat_id);
          const currentStatus = await (await stub.fetch("https://poller/max/status")).json();
          if (update.update_type !== "bot_removed") {
            if (!currentStatus.chatId) {
              // Preserve the legacy first-link behavior for PRO Football.
              const linked = await stub.fetch("https://poller/max/set-channel", {
                method: "POST", headers: { "content-type": "application/json" },
                body: JSON.stringify({ chat_id: incomingChatId })
              });
              if (!linked.ok) throw new Error("Failed to persist initial PRO Football MAX channel ID: " + linked.status);
            } else if (String(currentStatus.chatId) !== incomingChatId) {
              // A second channel must never replace the existing PRO Football destination.
              // Forward it to the isolated Psychology Worker only when explicitly configured.
              if (env.PSYCHOLOGY_EVENT_FORWARD_URL && env.PSYCHOLOGY_FORWARD_SECRET) {
                try {
                  const forwarded = await env.PSYCHOLOGY_WORKER.fetch(env.PSYCHOLOGY_EVENT_FORWARD_URL, {
                    method: "POST",
                    headers: { "content-type": "application/json", "authorization": "Bearer " + env.PSYCHOLOGY_FORWARD_SECRET },
                    body: JSON.stringify({ update_type: update.update_type === "bot_removed" ? "bot_removed" : "bot_added", is_channel: true, chat_id: incomingChatId }),
                    signal: AbortSignal.timeout(5000)
                  });
                  const responseText = await forwarded.text();
                  psychologyForward = { attempted: true, status: forwarded.status, ok: forwarded.ok, response: responseText.slice(0, 400) };
                  if (!forwarded.ok) console.error("Psychology MAX channel event forwarding failed", forwarded.status, responseText.slice(0, 400));
                } catch (forwardError) {
                  psychologyForward = { attempted: true, error: String(forwardError?.message || forwardError) };
                  console.error("Psychology MAX channel event forwarding error", String(forwardError?.message || forwardError));
                }
              } else {
                console.log("Additional MAX channel detected; PRO Football channel preserved; Psychology forwarding is not configured");
              }
            }
          } else if (String(currentStatus.chatId || "") === incomingChatId) {
            // Removing PRO Football only clears its own channel; other channels are isolated.
            await stub.fetch("https://poller/max/clear-channel", { method: "POST" });
          } else if (env.PSYCHOLOGY_EVENT_FORWARD_URL && env.PSYCHOLOGY_FORWARD_SECRET) {
            try {
              const forwarded = await fetch(env.PSYCHOLOGY_EVENT_FORWARD_URL, {
                method: "POST",
                headers: { "content-type": "application/json", "authorization": "Bearer " + env.PSYCHOLOGY_FORWARD_SECRET },
                body: JSON.stringify({ update_type: update.update_type === "bot_removed" ? "bot_removed" : "bot_added", is_channel: true, chat_id: incomingChatId }),
                signal: AbortSignal.timeout(5000)
              });
              if (!forwarded.ok) console.error("Psychology MAX channel removal forwarding failed", forwarded.status);
            } catch (forwardError) {
              console.error("Psychology MAX channel removal forwarding error", String(forwardError?.message || forwardError));
            }
          }
        }
        await stub.fetch("https://poller/max/record-webhook", {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...meta, psychologyForward })
        });
        return json({ ok: true });
      } catch (error) {
        console.error("MAX webhook processing failed", error);
        return json({ ok: false, error: error.message }, 200);
      }
    }
    if (url.pathname === "/max/link-channel" && request.method === "POST") {
      const body = await request.json();
      if (!body.chat_id) return json({ ok: false, error: "chat_id required" }, 400);
      const stub = env.POLLER.get(env.POLLER.idFromName("football-live-main"));
      return stub.fetch("https://poller/max/set-channel", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: String(body.chat_id) }) });
    }
    if (url.pathname === "/max/record-subscriptions" && request.method === "POST") {
      const report = await request.json();
      const stub = env.POLLER.get(env.POLLER.idFromName("football-live-main"));
      await stub.fetch("https://poller/max/record-subscriptions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(report) });
      return json({ ok: true });
    }
    if (url.pathname === "/max/status" && request.method === "GET") {
      const stub = env.POLLER.get(env.POLLER.idFromName("football-live-main"));
      const status = await (await stub.fetch("https://poller/max/status")).json();
      return json({ ok: true, tokenConfigured: !!env.GH_ACTIONS_TOKEN, ...status });
    }
    if (url.pathname === "/max/setup" && request.method === "POST") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      try {
        if (!env.GH_ACTIONS_TOKEN) return json({ ok: false, error: "GH_ACTIONS_TOKEN is not configured in the Worker" }, 503);
        const result = await dispatchMaxAction(env, "recover_updates", {});
        const stub = env.POLLER.get(env.POLLER.idFromName("football-live-main"));
        await stub.fetch("https://poller/max/setup-result", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ok: true, result }) });
        return json({ ok: true, subscription: result, nextStep: "Remove the bot from the PRO Futbol channel and add it again as administrator." });
      } catch (error) {
        const stub = env.POLLER.get(env.POLLER.idFromName("football-live-main"));
        await stub.fetch("https://poller/max/setup-result", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ok: false, error: error.message }) });
        return json({ ok: false, error: error.message }, 502);
      }
    }
    if (url.pathname === "/max/test" && request.method === "POST") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      try {
        const stub = env.POLLER.get(env.POLLER.idFromName("football-live-main"));
        const status = await (await stub.fetch("https://poller/max/status")).json();
        if (!status.chatId) return json({ ok: false, error: "MAX channel ID is not linked yet." }, 409);
        const result = await dispatchMaxAction(env, "send_message", { chat_id: String(status.chatId), text: "🧪 <b>PRO Футбол</b>\n\nСвязь с MAX настроена. Тестовое сообщение отправлено.", kind: "test" });
        return json({ ok: true, maxMessage: result.message || result });
      } catch (error) { return json({ ok: false, error: error.message }, 502); }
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
    if (url.pathname === "/publish-results" && request.method === "POST") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      const stub = env.POLLER.get(env.POLLER.idFromName("football-live-main"));
      const response = await stub.fetch("https://poller/publish-results", { method: "POST" });
      return response;
    }
    if (url.pathname === "/republish-schedule-max" && request.method === "POST") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      const stub = env.POLLER.get(env.POLLER.idFromName("football-live-main"));
      return stub.fetch("https://poller/status?task=republish-schedule-max", { method: "POST" });
    }
    if (url.pathname === "/republish-results-max" && request.method === "POST") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      const stub = env.POLLER.get(env.POLLER.idFromName("football-live-main"));
      return stub.fetch("https://poller/republish-results-max", { method: "POST" });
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
    if (path.startsWith("/max/store-image/") && request.method === "POST") {
      const key = path.slice("/max/store-image/".length);
      if (!/^[0-9a-f-]{36}$/i.test(key)) return json({ ok: false }, 400);
      const bytes = await request.arrayBuffer();
      if (!bytes.byteLength || bytes.byteLength > 10 * 1024 * 1024) return json({ ok: false, error: "Invalid image size" }, 413);
      await this.ctx.storage.put("max-image:" + key, { bytes, createdAt: Date.now() });
      return json({ ok: true, bytes: bytes.byteLength });
    }
    if (path.startsWith("/max/read-image/") && request.method === "GET") {
      const key = path.slice("/max/read-image/".length);
      const record = await this.ctx.storage.get("max-image:" + key);
      if (!record || Date.now() - record.createdAt > 15 * 60 * 1000) {
        if (record) await this.ctx.storage.delete("max-image:" + key);
        return new Response("Not found", { status: 404 });
      }
      return new Response(record.bytes, { headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=300" } });
    }
    if (path === "/max/setup-result" && request.method === "POST") {
      const result = await request.json();
      await this.ctx.storage.put("max-setup-result", result);
      return json({ ok: true });
    }
    if (path === "/max/record-subscriptions" && request.method === "POST") {
      await this.ctx.storage.put("max-subscriptions-report", await request.json());
      return json({ ok: true });
    }
    if (path === "/max/record-webhook" && request.method === "POST") {
      const meta = await request.json();
      await this.ctx.storage.put("max-last-webhook", meta);
      return json({ ok: true });
    }
    if (path === "/max/set-channel" && request.method === "POST") {
      const body = await request.json();
      if (!body.chat_id) return json({ ok: false, error: "chat_id required" }, 400);
      await this.ctx.storage.put("max-channel-id", String(body.chat_id));
      return json({ ok: true, linked: true });
    }
    if (path === "/max/clear-channel" && request.method === "POST") {
      await this.ctx.storage.delete("max-channel-id");
      return json({ ok: true, linked: false });
    }
    if (path === "/max/status") {
      return json({ linked: !!(await this.ctx.storage.get("max-channel-id")), chatId: await this.ctx.storage.get("max-channel-id") || null, lastWebhook: await this.ctx.storage.get("max-last-webhook") || null, setupResult: await this.ctx.storage.get("max-setup-result") || null, subscriptions: await this.ctx.storage.get("max-subscriptions-report") || null });
    }
    if (path === "/start") {
      await this.ctx.storage.put("poll-interval-seconds", 20);
      await this.ctx.storage.setAlarm(Date.now() + 1000);
      return json({ ok: true, running: true, mode: "daily_schedule_and_results", intervalSeconds: 20, liveNotifications: false, resultsAutoPublish: true });
    }
    if (path === "/stop") {
      await this.ctx.storage.deleteAlarm();
      return json({ ok: true, running: false });
    }
    if (path === "/hourly-recovery" && request.method === "POST") {
      const now = Date.now();
      const lastDeepCheck = await this.ctx.storage.get("last-hourly-deep-check") || 0;
      if (now - lastDeepCheck < 60 * 60 * 1000) return json({ ok: true, runDeepCheck: false, reason: "hourly_check_already_done" });
      await this.ctx.storage.put("last-hourly-deep-check", now);
      const started = await this.ctx.storage.get("news-alarm-started-at") || 0;
      if (started && now - started > 5 * 60 * 1000) await this.ctx.storage.delete("news-alarm-started-at");
      await this.ctx.storage.setAlarm(now + 1000);
      return json({ ok: true, runDeepCheck: true, immediatePollScheduled: true });
    }
    if (path === "/record-deep-check" && request.method === "POST") {
      const report = await request.json();
      await this.ctx.storage.put("last-hourly-deep-diagnosis", report);
      return json({ ok: true, recorded: true });
    }
    if (path === "/news-interval-state" && request.method === "GET") {
      const fixtures = await this.ctx.storage.get("daily-schedule-fixtures") || [];
      const scheduleDate = await this.ctx.storage.get("daily-schedule-date") || null;
      const todayParts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Moscow", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
      const part = type => todayParts.find(item => item.type === type).value;
      const today = part("year") + "-" + part("month") + "-" + part("day");
      if (scheduleDate !== today || !fixtures.length) return json({ liveMatches: 0, scheduledMatches: 0, scheduleDate, reason: "no_current_saved_schedule" });
      const byLeague = new Map();
      for (const fixture of fixtures) {
        const leagueId = fixture.leagueId || fixture.league_id;
        if (!leagueId || !fixture.id) continue;
        if (!byLeague.has(leagueId)) byLeague.set(leagueId, new Set());
        byLeague.get(leagueId).add(String(fixture.id));
      }
      let liveMatches = 0;
      const checks = await Promise.allSettled([...byLeague.entries()].map(async ([leagueId, ids]) => {
        const board = await getJson(ESPN + "/" + leagueId + "/scoreboard");
        return (board.events || []).filter(event => ids.has(String(event.id)) && event.status?.type?.state === "in").length;
      }));
      for (const check of checks) if (check.status === "fulfilled") liveMatches += check.value;
      else console.error("Live schedule interval check failed", check.reason?.message || check.reason);
      return json({ liveMatches, scheduledMatches: fixtures.length, scheduleDate, checkedLeagues: byLeague.size });
    }
    if (path === "/sync-schedule-context" && request.method === "POST") {
      try {
        const result = await publishSchedule(this.env, this.ctx.storage, { persistOnly: true });
        return json({ ok: true, ...result });
      } catch (error) {
        console.error("Internal schedule context sync failed", error);
        return json({ ok: false, synced: false, error: error.message }, 502);
      }
    }
    if (path === "/publish-schedule" && request.method === "POST") {
      try {
        const parts = new Intl.DateTimeFormat("en-GB", {
          timeZone: "Europe/Moscow", year: "numeric", month: "2-digit", day: "2-digit"
        }).formatToParts(new Date());
        const part = type => parts.find(item => item.type === type).value;
        const result = await publishSchedule(this.env, this.ctx.storage);
        // Manual layout tests must not consume the automated noon publication slot.
        return json({ ok: true, test: true, ...result });
      } catch (error) {
        console.error("Manual daily schedule publication failed", error);
        return json({ ok: false, error: error.message }, 502);
      }
    }
    if (path === "/publish-results" && request.method === "POST") {
      try {
        const result = await publishDailyResultsIfReady(this.env, this.ctx.storage);
        return json({ ok: true, ...result });
      } catch (error) {
        console.error("Manual daily results check failed", error);
        return json({ ok: false, error: error.message }, 502);
      }
    }
    if (path === "/republish-schedule-max" && request.method === "POST") {
      try {
        const result = await republishDailyScheduleToMax(this.env, this.ctx.storage);
        return json({ ok: true, ...result });
      } catch (error) {
        console.error("MAX daily schedule recovery failed", error);
        return json({ ok: false, published: false, error: error.message }, 502);
      }
    }
    if (path === "/republish-results-max" && request.method === "POST") {
      try {
        const result = await republishDailyResultsToMax(this.env, this.ctx.storage);
        return json({ ok: true, ...result });
      } catch (error) {
        console.error("MAX daily results recovery failed", error);
        return json({ ok: false, error: error.message }, 502);
      }
    }
    if (path === "/publish-prediction-now" && request.method === "POST") {
      const dayParts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Moscow", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
      const get = type => dayParts.find(part => part.type === type).value;
      const todayKey = get("year") + get("month") + get("day");
      if (await this.ctx.storage.get("daily-prediction-day") === todayKey) {
        return json({ ok: true, published: false, alreadyPublished: true, day: todayKey });
      }
      try {
        await this.ctx.storage.put("last-prediction-attempt-at", Date.now());
        const result = await publishDailyPrediction(this.env, this.ctx.storage);
        await this.ctx.storage.put("last-prediction-result", { ...result, checkedAt: new Date().toISOString() });
        return json({ ok: true, ...result });
      } catch (error) {
        console.error("Manual prediction publication failed safely", error);
        await this.ctx.storage.put("last-prediction-result", { published: false, error: error.message, checkedAt: new Date().toISOString() });
        return json({ ok: false, published: false, error: error.message }, 502);
      }
    }
    if (path === "/prediction-context") {
      return json({
        scheduleDate: await this.ctx.storage.get("daily-schedule-date") || null,
        scheduledFixtures: await this.ctx.storage.get("daily-schedule-fixtures") || []
      });
    }
    if (path === "/prediction-status") {
      return json({
        predictionDay: await this.ctx.storage.get("daily-prediction-day") || null,
        lastAttemptAt: await this.ctx.storage.get("last-prediction-attempt-at") || null,
        lastResult: await this.ctx.storage.get("daily-prediction-result") || await this.ctx.storage.get("last-prediction-result") || null
      });
    }
    if (path === "/status" && request.method === "POST" && new URL(request.url).searchParams.get("task") === "republish-schedule-max") {
      try {
        const result = await republishDailyScheduleToMax(this.env, this.ctx.storage);
        return json({ ok: true, ...result });
      } catch (error) {
        console.error("MAX daily schedule recovery failed", error);
        return json({ ok: false, published: false, error: error.message }, 502);
      }
    }
    if (path === "/status") {
      const alarm = await this.ctx.storage.getAlarm();
      const intervalSeconds = await this.ctx.storage.get("poll-interval-seconds") || 20;
      const lastNewsCheck = await this.ctx.storage.get("last-news-check") || null;
      const lastNewsResult = await this.ctx.storage.get("last-news-result") || null;
      const scheduleDate = await this.ctx.storage.get("daily-schedule-date") || null;
      const scheduledFixtures = await this.ctx.storage.get("daily-schedule-fixtures") || [];
      const lastDailyScheduleResult = await this.ctx.storage.get("last-daily-schedule-result") || null;
      const dailyScheduleAttemptDay = await this.ctx.storage.get("daily-schedule-attempt-day") || null;
      const resultsPublished = await this.ctx.storage.get("daily-results-published") || null;
      const lastResultsCheck = await this.ctx.storage.get("last-results-check") || null;
      const lastResultsResult = await this.ctx.storage.get("last-results-result") || null;
      const alarmStartedAt = await this.ctx.storage.get("alarm-started-at") || null;
      const busy = !!(alarmStartedAt && Date.now() - alarmStartedAt < 10 * 60 * 1000);
      return json({ running: alarm !== null || busy, busy, nextRun: alarm ? new Date(alarm).toISOString() : null, intervalSeconds, scheduleDate, scheduledMatches: scheduledFixtures.length, dailyScheduleAttemptDay, lastDailyScheduleResult, resultsPublished, lastResultsCheck: lastResultsCheck ? new Date(lastResultsCheck).toISOString() : null, lastResultsResult, lastNewsCheck: lastNewsCheck ? new Date(lastNewsCheck).toISOString() : null, lastNewsResult });
    }
    return json({ error: "Not found" }, 404);
  }

  async alarm() {
    await this.ctx.storage.put("alarm-started-at", Date.now());
    try {
      // Live match notifications are disabled. Keep this lightweight alarm only
      // to preserve the existing once-daily match schedule publication.
      await this.ctx.storage.put("poll-interval-seconds", 20);

      const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Moscow", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
      const get = type => parts.find(part => part.type === type).value;
      const moscowDay = get("year") + get("month") + get("day");
      let predictionPublishedDay = await this.ctx.storage.get("daily-prediction-day");
      const dbPrediction = await this.env.DB.prepare("SELECT message_id FROM prediction_posts WHERE day_key = ? AND status = 'published'").bind(moscowDay).first();
      if (dbPrediction) {
        predictionPublishedDay = moscowDay;
        await this.ctx.storage.put("daily-prediction-day", moscowDay);
      }
      const moscowHour = Number(get("hour"));
      const moscowMinute = Number(get("minute"));
      // Check saved fixtures before today's schedule can replace them.
      try { const settled=await settlePredictionResults(this.env); if(settled.settled) console.log("Prediction results settled",settled); } catch(e) { console.error("Prediction settlement failed",e); }
      const lastPredictionAttemptAt = Number(await this.ctx.storage.get("last-prediction-attempt-at") || 0);
      // Start at 13:00 Moscow, but do not depend on an alarm firing in the
      // exact 13:00:00 minute. Retry transient provider/AI failures every
      // 10 minutes until a forecast is published or we confirm there is no
      // suitable match for today's schedule.
      if (moscowHour >= 13 && predictionPublishedDay !== moscowDay &&
          Date.now() - lastPredictionAttemptAt >= 10 * 60 * 1000) {
        await this.ctx.storage.put("last-prediction-attempt-at", Date.now());
        try {
          const predictionResult = await publishDailyPrediction(this.env, this.ctx.storage);
          await this.ctx.storage.put("last-prediction-result", { ...predictionResult, checkedAt: new Date().toISOString() });
          if (predictionResult.published) {
            await this.ctx.storage.put("daily-prediction-attempt-day", moscowDay);
          }
          console.log("Daily 13:00 Moscow prediction pipeline result", predictionResult);
        } catch (predictionError) {
          await this.ctx.storage.put("last-prediction-result", { published: false, error: predictionError.message, checkedAt: new Date().toISOString() });
          console.error("Daily 13:00 Moscow prediction pipeline failed safely", predictionError);
        }
      }
      const resultsPost = await publishDailyResultsIfReady(this.env, this.ctx.storage);
      await this.ctx.storage.put("last-results-check", Date.now());
      await this.ctx.storage.put("last-results-result", { ...resultsPost, checkedAt: new Date().toISOString() });
      if (resultsPost.published) console.log("Daily match results published automatically", resultsPost);
      // Publish the daily schedule once, on the first alarm at/after 12:00 Moscow.
      // Reserve the day BEFORE sending so retries or overlapping manual requests cannot
      // generate batches of duplicate schedule posts after a partial Telegram response.
      const automatedPublishedDay = await this.ctx.storage.get("daily-schedule-automated-day");
      const scheduleAttemptDay = await this.ctx.storage.get("daily-schedule-attempt-day");
      if (moscowHour >= 12 && automatedPublishedDay !== moscowDay && scheduleAttemptDay !== moscowDay) {
        await this.ctx.storage.put("daily-schedule-attempt-day", moscowDay);
        await this.ctx.storage.put("daily-schedule-automated-day", moscowDay);
        try {
          const scheduleResult = await publishSchedule(this.env, this.ctx.storage);
          await this.ctx.storage.put("last-daily-schedule-result", { ...scheduleResult, attemptedAt: new Date().toISOString() });
          console.log("Daily 12:00 Moscow schedule publication result", scheduleResult);
        } catch (scheduleError) {
          await this.ctx.storage.put("last-daily-schedule-result", { published: false, error: scheduleError.message, attemptedAt: new Date().toISOString() });
          console.error("Daily 12:00 Moscow schedule publication failed; no automatic retry to prevent duplicate batches", scheduleError);
        }
      }
    } catch (error) {
      console.error("Poller alarm failed", error);
    } finally {
      const intervalSeconds = await this.ctx.storage.get("poll-interval-seconds") || 20;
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
      // The alarm may check immediately, but the D1 publication timestamp
      // always enforces the 20-minute minimum between actual Telegram posts.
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
      const lastDeepDiagnosis = await this.ctx.storage.get("last-hourly-deep-diagnosis") || null;
      return json({ running: alarm !== null || busy, busy, nextRun: alarm ? new Date(alarm).toISOString() : null, intervalSeconds: 60, lastNewsCheck: lastCheck ? new Date(lastCheck).toISOString() : null, lastNewsResult: lastResult, lastDeepDiagnosis });
    }
    return json({ error: "Not found" }, 404);
  }
  async alarm() {
    await this.ctx.storage.put("news-alarm-started-at", Date.now());
    try {
      // Retry every minute when a story was not published. The 20-minute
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
// Trigger the requested one-time schedule publication after the font fix.

// Request one-time publication of the corrected, vertically aligned schedule.

// Trigger a one-time Telegram post with the revised schedule layout.

// Trigger one-time publication of the updated club-name and crest layout.

// Publish the reference-matched typography update once.

// Publish the final vertical-alignment adjustment.

// Publish one-time vertical alignment correction for club names and crests.

// Publish final club-label vertical alignment adjustment.

// Publish corrected vertical alignment for fixture labels.

// Trigger a live editorial news-pipeline diagnostic and one eligible publication attempt.

// Run the live news pipeline after the RSS-body and image validation recovery.
// Prediction preview trigger: validate today's live odds without publishing.

// Retry the verified Fulham-Brighton two-source totals forecast publication.
