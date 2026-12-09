const LEAGUES = [
  { id: "eng.1", name: "Англия · Премьер-лига" },
  { id: "esp.1", name: "Испания · Ла Лига" },
  { id: "ger.1", name: "Германия · Бундеслига" },
  { id: "ita.1", name: "Италия · Серия А" },
  { id: "fra.1", name: "Франция · Лига 1" },
  { id: "uefa.champions", name: "Лига чемпионов" },
  { id: "uefa.europa", name: "Лига Европы" }
];
const ESPN = "https://site.api.espn.com/apis/site/v2/sports/soccer";
const json = (data, status = 200) => new Response(JSON.stringify(data, null, 2), { status, headers: { "content-type": "application/json; charset=utf-8" } });
async function getJson(url) {
  const r = await fetch(url, { headers: { "User-Agent": "FootballLive/0.1" } });
  if (!r.ok) throw new Error("Source HTTP " + r.status + ": " + url);
  return r.json();
}
const teamName = c => c && c.team && (c.team.displayName || c.team.name) || "Команда";
const scoreOf = c => Number.isFinite(Number(c && c.score)) ? Number(c.score) : 0;
const statusOf = e => e && e.status && e.status.type && (e.status.type.detail || e.status.type.shortDetail || e.status.type.name) || "Неизвестно";
const minuteOf = p => { const raw = p && (p.clock && (typeof p.clock === "string" ? p.clock : p.clock.displayValue || p.clock.value) || p.displayClock || p.minute); return raw ? String(raw).replace(/:00$/, "").replace(/\u0027$/, "") : ""; };
function goalPlays(summary, competition) {
  // Soccer scoreboard embeds a compact event list in competitions[].details.
  const details = competition && Array.isArray(competition.details) ? competition.details : [];
  const fromDetails = details.filter(p => p.scoringPlay === true && !p.shootout);
  if (fromDetails.length) return fromDetails;

  // Soccer summaries use keyEvents (not the American-football scoringPlays field).
  const keyEvents = summary && Array.isArray(summary.keyEvents) ? summary.keyEvents : [];
  const fromKeyEvents = keyEvents.filter(p => p.scoringPlay === true && !p.shootout);
  if (fromKeyEvents.length) return fromKeyEvents;

  // Defensive fallbacks for alternate ESPN payload shapes.
  for (const list of [summary && summary.scoringPlays, summary && summary.plays, summary && summary.commentary]) {
    if (!Array.isArray(list)) continue;
    const found = list.filter(p => {
      const t = [p.text, p.type && p.type.text, p.type && p.type.name, p.shortText, p.scoringType && p.scoringType.name].filter(Boolean).join(" ").toLowerCase();
      return p.scoringPlay === true || /goal|гол|penalty scored|own goal/.test(t);
    });
    if (found.length) return found;
  }
  return [];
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
const goalKey = (id, p) => id + ":goal:" + (p.id || p.uid || (minuteOf(p) + ":" + scorerOf(p)));
const CLUB_EMOJI = [
  // England
  [/^(?:arsenal|aston villa|bournemouth|brentford|brighton(?: and hove)?|burnley|chelsea|crystal palace|everton|fulham|ipswich town|leeds united|leicester city|liverpool|manchester city|manchester united|newcastle united|nottingham forest|southampton|sunderland|tottenham(?: hotspur)?|west ham united|wolverhampton wanderers|wolves)$/i, "🇬🇧"],
  // Spain
  [/^(?:alaves|athletic(?: club)? bilbao|atletico madrid|barcelona|cadiz|celta vigo|elche|espanyol|getafe|girona|granada|las palmas|leganes|levante|mallorca|osasuna|rayo vallecano|real betis|real madrid|real sociedad|real valladolid|sevilla|valencia|villarreal)$/i, "🇪🇸"],
  // Italy
  [/^(?:atalanta|bologna|cagliari|como|cremonese|fiorentina|genoa|hellas verona|inter(?: milan)?|juventus|lazio|lecce|milan|monza|napoli|parma|pisa|roma|sampdoria|sassuolo|torino|udinese)$/i, "🇮🇹"],
  // Germany
  [/^(?:augsburg|bayer leverkusen|bayern(?: munich)?|bochum|borussia dortmund|borussia monchengladbach|darmstadt|eintracht frankfurt|freiburg|hamburger sv|heidenheim|hoffenheim|holstein kiel|mainz(?: 05)?|rb leipzig|schalke 04|st pauli|union berlin|vfb stuttgart|werder bremen|wolfsburg)$/i, "🇩🇪"],
  // France
  [/^(?:angers|auxerre|brest|clermont foot|le havre|lens|lille|lorient|lyon|metz|monaco|montpellier|nantes|nice|olympique lyonnais|olympique de marseille|marseille|paris saint-germain|paris fc|psg|reims|rennes|saint-etienne|strasbourg|toulouse)$/i, "🇫🇷"],
  // Netherlands
  [/^(?:ajax|az alkmaar|feyenoord|fortuna sittard|go ahead eagles|nec nijmegen|psv(?: eindhoven)?|sc heerenveen|sparta rotterdam|fc twente|utrecht)$/i, "🇳🇱"],
  // Portugal
  [/^(?:benfica|braga|fc porto|porto|sporting(?: cp| lisbon)?|vitoria guimaraes)$/i, "🇵🇹"],
  // Other regular European participants
  [/^(?:anderlecht|club brugge|genk|union saint-gilloise)$/i, "🇧🇪"],
  [/^(?:celtic|rangers)$/i, "🏴"],
  [/^(?:galatasaray|fenerbahce|besiktas|trabzonspor)$/i, "🇹🇷"],
  [/^(?:red bull salzburg|rapid vienna|sturm graz|lask)$/i, "🇦🇹"],
  [/^(?:shakhtar donetsk|dynamo kyiv|dinamo kyiv)$/i, "🇺🇦"],
  [/^(?:olympiacos|panathinaikos|paok)$/i, "🇬🇷"],
  [/^(?:fc copenhagen|fc københavn|midtjylland)$/i, "🇩🇰"],
  [/^(?:malmo|malmo ff|fc basel|young boys)$/i, "🇸🇪"],
  [/^(?:bodo glimt|molde|rosenborg)$/i, "🇳🇴"],
  [/^(?:sporting lisbon|sporting clube de portugal)$/i, "🇵🇹"]
];
const LEAGUE_COUNTRY_FLAG = {
  "Англия · Премьер-лига": "🇬🇧",
  "Испания · Ла Лига": "🇪🇸",
  "Германия · Бундеслига": "🇩🇪",
  "Италия · Серия А": "🇮🇹",
  "Франция · Лига 1": "🇫🇷"
};
function clubEmoji(name, leagueName) {
  const normalized = String(name || "").trim()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\b(?:fc|afc|cf|sc|ac|as|sv|vfb|rb)\b/g, " ")
    .replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
  const entry = CLUB_EMOJI.find(([pattern]) => pattern.test(normalized));
  // Domestic competitions provide a reliable country for every participating club,
  // including promoted clubs and teams not yet present in the alias list.
  return entry ? entry[1] : (LEAGUE_COUNTRY_FLAG[leagueName] || "⚽");
}
function teamLabel(name, leagueName) {
  return clubEmoji(name, leagueName) + " <b>" + escapeHtml(name) + "</b>";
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

async function publishSchedule(env) {
  const now = new Date();
  const fixtures = [];
  const failures = [];
  // Build today's calendar date in Moscow, then query ESPN for that date only.
  const moscowParts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Moscow", year: "numeric", month: "2-digit", day: "2-digit"
  }).formatToParts(now);
  const part = type => moscowParts.find(x => x.type === type).value;
  const dateKey = part("year") + part("month") + part("day");

  for (const league of LEAGUES) {
    try {
      const board = await getJson(ESPN + "/" + league.id + "/scoreboard?dates=" + dateKey + "&limit=100");
      for (const event of board.events || []) {
        const kickoff = new Date(event.date);
        if (!Number.isFinite(kickoff.getTime())) continue;
        const comp = event.competitions && event.competitions[0];
        const cs = comp && comp.competitors || [];
        if (cs.length < 2) continue;
        const state = event.status && event.status.type && event.status.type.state;
        if (state === "post") continue;
        // Keep only fixtures whose kickoff belongs to today's Moscow calendar date.
        const kickoffDate = new Intl.DateTimeFormat("en-CA", {
          timeZone: "Europe/Moscow", year: "numeric", month: "2-digit", day: "2-digit"
        }).format(kickoff).replace(/-/g, "");
        if (kickoffDate !== dateKey) continue;
        const home = cs.find(c => c.homeAway === "home") || cs[0];
        const away = cs.find(c => c.homeAway === "away") || cs[1];
        if (!fixtures.some(x => String(x.id) === String(event.id))) {
          fixtures.push({ id: event.id, kickoff, league: league.name, home: teamName(home), away: teamName(away), state });
        }
      }
    } catch (e) {
      console.error("Schedule fetch failed", league.id, e);
      failures.push({ league: league.name, error: String(e.message || e).slice(0, 180) });
    }
  }

  fixtures.sort((a, b) => a.kickoff - b.kickoff);
  const dateFmt = new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Europe/Moscow", weekday: "long", day: "numeric", month: "long"
  });
  const timeFmt = new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Europe/Moscow", hour: "2-digit", minute: "2-digit", hour12: false
  });
  const heading = dateFmt.format(now);
  const header = [
    "⚽ МАТЧИ НА СЕГОДНЯ",
    heading.charAt(0).toUpperCase() + heading.slice(1) + " · МСК",
    "━━━━━━━━━━━━━━━━━━"
  ];
  if (!fixtures.length) {
    header.push("", "Сегодня предстоящих матчей нет.");
  }
  if (failures.length) {
    header.push("", "⚠️ Не удалось загрузить: " + failures.map(x => x.league).join(", "));
  }
  header.push("", "━━━━━━━━━━━━━━━━━━", "FOOTBALL LIVE");
  let messageId = await telegram(env, header.join("\n"));
  if (fixtures.length) {
    for (const match of fixtures) {
      const liveLabel = match.state === "in" ? " 🔴 LIVE" : "";
      const caption = [
        "🏆 <b>" + escapeHtml(match.league) + "</b>",
        "🕒 " + timeFmt.format(match.kickoff) + " · МСК" + liveLabel,
        teamLabel(match.home, match.league) + " — " + teamLabel(match.away, match.league)
      ].join("\n");
      const sentId = await telegramMatch(env, caption);
      if (!messageId) messageId = sentId;
    }
  }
  if (header.join("\n").length > 3900) throw new Error("Schedule message is too long");
  return { messageId, matches: fixtures.length, leaguesWithErrors: failures.length, failures };
}

async function processLeague(env, league) {
  const board = await getJson(ESPN + "/" + league.id + "/scoreboard");
  const events = board.events || [];
  let checked = 0, published = 0;
  for (const event of events) {
    const comp = event.competitions && event.competitions[0];
    const cs = comp && comp.competitors || [];
    if (cs.length < 2) continue;
    const home = cs.find(c => c.homeAway === "home") || cs[0];
    const away = cs.find(c => c.homeAway === "away") || cs[1];
    const id = String(event.id);
    const hs = scoreOf(home), as = scoreOf(away);
    const state = event.status && event.status.type && event.status.type.state;
    const previous = await env.DB.prepare("SELECT status FROM matches WHERE event_id = ?").bind(id).first();
    const firstSeen = !previous;
    const previousState = previous && previous.status;
    await env.DB.prepare("INSERT INTO matches (event_id, league, home_team, away_team, home_score, away_score, status, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(event_id) DO UPDATE SET home_score=excluded.home_score, away_score=excluded.away_score, status=excluded.status, updated_at=excluded.updated_at").bind(id, league.name, teamName(home), teamName(away), hs, as, state || "unknown", new Date().toISOString()).run();
    if (state !== "in" && state !== "post") continue;
    const summary = await getJson(ESPN + "/" + league.id + "/summary?event=" + encodeURIComponent(id));
    checked++;
    const goals = goalPlays(summary, comp);

    // First sighting is a baseline: don't flood the channel with goals scored before setup.
    if (firstSeen) {
      for (const play of goals) {
        const key = goalKey(id, play);
        await env.DB.prepare("INSERT OR IGNORE INTO published_events (event_key, event_id, event_type, message_id, published_at) VALUES (?, ?, 'baseline', NULL, ?)").bind(key, id, new Date().toISOString()).run();
      }
      continue;
    }

    // Only announce a full-time result on the actual live -> finished transition.
    if (state === "post" && previousState === "in") {
      const finalKey = id + ":final";
      const sent = await env.DB.prepare("SELECT event_key FROM published_events WHERE event_key = ?").bind(finalKey).first();
      if (!sent) {
        const finalMessage = ["🏁 <b>МАТЧ ОКОНЧЕН</b>", "", "🏆 <b>" + escapeHtml(league.name) + "</b>", teamLabel(teamName(home), league.name) + " — " + teamLabel(teamName(away), league.name), "🔢 Итоговый счёт: <b>" + hs + " : " + as + "</b>", "", "FOOTBALL LIVE"].join("\n");
        const messageId = await telegramMatch(env, finalMessage);
        await env.DB.prepare("INSERT INTO published_events (event_key, event_id, event_type, message_id, published_at) VALUES (?, ?, 'final', ?, ?)").bind(finalKey, id, messageId, new Date().toISOString()).run();
      }
    }

    for (const play of goals) {
      const key = goalKey(id, play);
      const exists = await env.DB.prepare("SELECT event_key FROM published_events WHERE event_key = ?").bind(key).first();
      if (exists) continue;
      const minute = minuteOf(play);
      const message = ["⚽ <b>ГООООЛ!</b>", "", "🏆 <b>" + escapeHtml(league.name) + "</b>", teamLabel(teamName(home), league.name) + " — " + teamLabel(teamName(away), league.name), "🔢 Счёт: <b>" + hs + " : " + as + "</b>", "⏱ " + escapeHtml(minute ? minute + "′" : "Гол"), "🥅 Автор: " + escapeHtml(scorerOf(play)), "", "FOOTBALL LIVE"].join("\n");
      const messageId = await telegramMatch(env, message);
      await env.DB.prepare("INSERT INTO published_events (event_key, event_id, event_type, message_id, published_at) VALUES (?, ?, ?, ?, ?)").bind(key, id, "goal", messageId, new Date().toISOString()).run();
      published++;
    }
  }
  return { league: league.id, matches: events.length, summariesChecked: checked, goalsPublished: published };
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
    if (url.pathname === "/health") return json({ ok: true, service: "Football Live", version: "0.1.0" });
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
      return json({ results: await poll(env) });
    }
    if (url.pathname === "/start" && request.method === "POST") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      if (!env.POLLER) return json({ error: "Durable Object binding POLLER is not configured" }, 500);
      const stub = env.POLLER.get(env.POLLER.idFromName("football-live-main"));
      return stub.fetch("https://poller/start", { method: "POST" });
    }
    if (url.pathname === "/stop" && request.method === "POST") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      const stub = env.POLLER.get(env.POLLER.idFromName("football-live-main"));
      return stub.fetch("https://poller/stop", { method: "POST" });
    }
    if (url.pathname === "/poller-status") {
      const stub = env.POLLER.get(env.POLLER.idFromName("football-live-main"));
      return stub.fetch("https://poller/status");
    }
    return json({ service: "Football Live", status: "setup_required", endpoints: ["/health", "/leagues", "/test-source", "POST /run", "POST /start", "POST /stop", "/poller-status", "POST /test-telegram"] });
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
      await this.ctx.storage.setAlarm(Date.now() + 1000);
      return json({ ok: true, running: true, intervalSeconds: 20 });
    }
    if (path === "/stop") {
      await this.ctx.storage.deleteAlarm();
      return json({ ok: true, running: false });
    }
    if (path === "/status") {
      const alarm = await this.ctx.storage.getAlarm();
      return json({ running: alarm !== null, nextRun: alarm ? new Date(alarm).toISOString() : null, intervalSeconds: 20 });
    }
    return json({ error: "Not found" }, 404);
  }

  async alarm() {
    try {
      await poll(this.env);
    } catch (error) {
      console.error("Poller alarm failed", error);
    } finally {
      // Reschedule after the current cycle completes to prevent overlapping runs.
      await this.ctx.storage.setAlarm(Date.now() + 20000);
    }
  }
}