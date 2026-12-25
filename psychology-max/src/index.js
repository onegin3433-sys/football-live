// Deployment trigger: reconcile every missing native MAX scheduled slot.
const MOSCOW = "Europe/Moscow";
// Hard destination allowlist: psychology content must never enter PRO Football.
const PSYCHOLOGY_CHANNEL_ID = "-76855273923200";
function assertPsychologyChannel(chatId) {
  if (String(chatId || "") !== PSYCHOLOGY_CHANNEL_ID) throw new Error("Refusing to queue Psychology content: MAX destination is not the dedicated Psychology channel");
}
const TEXT_MODEL = "@cf/meta/llama-3.1-8b-instruct-fast";
const IMAGE_MODEL = "@cf/black-forest-labs/flux-2-klein-4b";

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8" } });
}

function localParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: MOSCOW, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(date);
  return Object.fromEntries(parts.map(p => [p.type, p.value]));
}

function cleanJson(raw) {
  const value = String(raw || "").trim().replace(/^\x60{3}(?:json)?\s*/i, "").replace(/\s*\x60{3}$/i, "");
  const start = value.indexOf("{"), end = value.lastIndexOf("}");
  if (start < 0 || end <= start) throw new Error("AI did not return a JSON object");
  const source = value.slice(start, end + 1);
  let repaired = "", inString = false, escaped = false;
  for (const ch of source) {
    const code = ch.charCodeAt(0);
    if (inString && code < 0x20) {
      repaired += code === 10 ? "\\n" : code === 13 ? "\\r" : code === 9 ? "\\t" : " ";
      continue;
    }
    repaired += ch;
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\\\") escaped = true;
      else if (ch === '"') inString = false;
    } else if (ch === '"') inString = true;
  }
  return JSON.parse(repaired);
}

function ensurePostEmojis(value) {
  const emojiPattern = /\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?(?:\u200D\p{Extended_Pictographic}(?:\uFE0F|\uFE0E)?)*/gu;
  let paragraphs = String(value || "").trim().split(/\n\s*\n/u).map(part => part.trim()).filter(Boolean);
  const count = () => [...paragraphs.join("\n\n").matchAll(emojiPattern)].length;
  if (count() > 4) {
    let kept = 0;
    paragraphs = paragraphs.map(paragraph => paragraph.replace(emojiPattern, emoji => (++kept <= 4 ? emoji : "")));
  }
  if (count() < 2) {
    const addToSentence = (pattern, emoji) => {
      if (count() >= 2) return;
      for (let p = 0; p < paragraphs.length && count() < 2; p++) {
        const sentences = paragraphs[p].split(/(?<=[.!?])\s+/u);
        const index = sentences.findIndex(sentence => pattern.test(sentence) && !/\p{Extended_Pictographic}/u.test(sentence));
        emojiPattern.lastIndex = 0;
        if (index >= 0) {
          sentences[index] = sentences[index].replace(/([.!?…])?$/u, ending => ending + " " + emoji);
          paragraphs[p] = sentences.join(" ");
        }
      }
    };
    addToSentence(/мысл|чувств|тревог|сомнен|вниман|напряж|устал|разговор|оцен|сравнен|пережив/iu, "💭");
    addToSentence(/попроб|выбер|запиш|сдел|спрос|начн|план|пау|шаг|отмет|решен|действ/iu, "🧭");
    if (count() < 2) {
      for (let p = 0; p < paragraphs.length && count() < 2; p++) {
        if (paragraphs[p].length > 45 && !/\p{Extended_Pictographic}/u.test(paragraphs[p])) paragraphs[p] += " 🌿";
      }
    }
  }
  return paragraphs.join("\n\n");
}
function validateDraft(draft) {
  const title = String(draft?.title || "").trim();
  const body = ensurePostEmojis(draft?.body || "");
  const imagePrompt = String(draft?.image_prompt || "").trim();
  if (title.length < 8 || title.length > 100) throw new Error("Invalid post title length");
  if (body.length < 450 || body.length > 1800) throw new Error("Post body must be 450–1800 characters");
  if (!imagePrompt || imagePrompt.length > 900) throw new Error("Invalid image prompt");
  if (/https?:\/\/|#\w+|\b(?:диагноз|лечить|лекарств)\b/i.test(body)) throw new Error("Post contains disallowed link, hashtag, or medical claim wording");
  return { title, body, imagePrompt };
}

function normalizePostText(value) {
  return String(value || "").replace(/<[^>]*>/g, " ").replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;/gi, "'")
    .replace(/&lt;/gi, "<").replace(/&gt;/gi, ">").toLocaleLowerCase("ru-RU")
    .replace(/ё/g, "е").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}
const CONTENT_STOPWORDS = new Set("это как так что чтобы если когда тогда или но а и в во на по к ко с со от до из у за для при про без над под мы вы они он она оно их его ее мне нам вам себя же ли бы не ни да то уже еще очень можно нужно просто иногда часто всегда".split(" "));
function contentFingerprint(value) {
  const tokens = normalizePostText(value).split(/\s+/u).filter(word => word.length > 2 && !CONTENT_STOPWORDS.has(word));
  const words = new Set(tokens), shingles = new Set();
  for (let i = 0; i + 2 < tokens.length; i++) shingles.add(tokens.slice(i, i + 3).join(" "));
  return { normalized: normalizePostText(value), words, shingles };
}
function setSimilarity(a, b) {
  if (!a.size || !b.size) return 0;
  let common = 0;
  for (const value of a) if (b.has(value)) common++;
  return common / (a.size + b.size - common);
}
function findContentConflict(candidate, previousPosts) {
  const current = contentFingerprint(candidate.title + " " + candidate.body);
  const titleFingerprint = contentFingerprint(candidate.title);
  for (const post of previousPosts || []) {
    const priorText = String(post?.title || "") + " " + String(post?.body || post?.text || "");
    if (!priorText.trim()) continue;
    const prior = contentFingerprint(priorText);
    if (current.normalized && current.normalized === prior.normalized) return { title: String(post.title || "").slice(0, 100), reason: "exact_text" };
    const wordScore = setSimilarity(current.words, prior.words);
    const phraseScore = setSimilarity(current.shingles, prior.shingles);
    const titleScore = setSimilarity(titleFingerprint.words, contentFingerprint(post.title || "").words);
    if (wordScore >= 0.52 || phraseScore >= 0.24 || titleScore >= 0.68) {
      return { title: String(post.title || "").slice(0, 100), reason: "similarity", wordScore: Number(wordScore.toFixed(3)), phraseScore: Number(phraseScore.toFixed(3)), titleScore: Number(titleScore.toFixed(3)) };
    }
  }
  return null;
}
async function loadExistingChannelPosts(env, currentPublicationKey) {
  const stored = await env.DB.prepare("SELECT title, body FROM publications WHERE body IS NOT NULL AND publication_key != ?").bind(currentPublicationKey).all();
  const posts = (stored.results || []).map(row => ({ title: row.title || "", body: row.body || "" }));
  const response = await fetch("https://platform-api2.max.ru/messages?chat_id=" + encodeURIComponent("-76855273923200") + "&count=100", {
    headers: { Authorization: env.MAX_BOT_TOKEN }, signal: AbortSignal.timeout(15000)
  });
  const raw = await response.text();
  if (!response.ok) throw new Error("Cannot verify published MAX history before drafting: HTTP " + response.status + " " + raw.slice(0, 300));
  const payload = JSON.parse(raw || "{}");
  for (const entry of payload.messages || []) {
    const body = entry.message || entry.body || {};
    const text = String(body.text || entry.text || "");
    if (text.trim()) posts.push({ title: "", body: text });
  }
  // Also compare against every current native scheduled post, excluding only
  // the exact slot being regenerated so its old copy can be safely replaced.
  const keyParts = String(currentPublicationKey || "").match(/^(\\d{4}-\\d{2}-\\d{2}):(morning|evening)$/);
  if (!keyParts) throw new Error("Invalid publication key while checking scheduled content");
  const targetAt = scheduledAtMs(keyParts[1], keyParts[2]);
  const scheduledResponse = await fetch("https://platform-api2.max.ru/scheduled-messages?chat_id=" + encodeURIComponent("-76855273923200") + "&count=100", {
    headers: { Authorization: env.MAX_BOT_TOKEN }, signal: AbortSignal.timeout(15000)
  });
  const scheduledRaw = await scheduledResponse.text();
  if (!scheduledResponse.ok) throw new Error("Cannot verify scheduled MAX history before drafting: HTTP " + scheduledResponse.status + " " + scheduledRaw.slice(0, 300));
  const scheduledPayload = JSON.parse(scheduledRaw || "{}");
  for (const entry of scheduledPayload.messages || scheduledPayload.items || []) {
    const scheduledAt = Number(entry.scheduled_at || entry.scheduledAt || entry.message?.scheduled_at || entry.body?.scheduled_at || 0);
    if (scheduledAt === targetAt) continue;
    const body = entry.message || entry.body || {};
    const text = String(body.text || entry.text || "");
    if (text.trim()) posts.push({ title: "", body: text });
  }
  return posts;
}

function fallbackDraft(key, recentTopics = []) {
  const drafts = [
    {
      title: "Почему мы откладываем даже важные для себя дела",
      body: "Иногда дело не в лени и не в отсутствии силы воли. Мы откладываем задачу, когда она кажется слишком большой, неопределённой или связанной с риском ошибиться. Мозг выбирает короткое облегчение: переключиться на что-то простое. Но незавершённое дело продолжает занимать внимание.\n\nПопробуйте приём «первого физического шага». Не пишите в планах «заняться проектом». Сформулируйте действие, которое займёт не больше пяти минут: открыть документ, выписать три пункта, найти нужный файл. Поставьте таймер и разрешите себе остановиться после этого шага. Часто начать оказывается сложнее, чем продолжить.\n\nЕсли задача всё ещё вызывает сопротивление, спросите себя: что именно здесь непонятно или пугает? Иногда достаточно уменьшить объём, уточнить следующий шаг или попросить помощи. Не требуйте от себя идеального рывка — создайте условия, в которых начать проще.",
      image_prompt: "Фотореалистичная редакционная фотография: человек спокойно начинает работу за чистым письменным столом, открытый блокнот, мягкий утренний свет из окна, ощущение ясности и небольшого первого шага, минималистичная композиция, 16:9, без текста."
    },
    {
      title: "Как перестать прокручивать неприятный разговор",
      body: "После сложного разговора мысли иногда возвращаются к одним и тем же фразам: «надо было ответить иначе», «почему я промолчал», «что теперь обо мне подумают». Кажется, будто повторный разбор поможет всё исправить, но часто он лишь усиливает напряжение.\n\nПопробуйте разделить факты и догадки. Запишите две колонки: «что действительно произошло» и «что я предполагаю». В первой — только наблюдаемые слова и действия. Во второй — ваши объяснения чужих мотивов и прогнозы. Это не обесценивает чувства, а помогает не принимать тревожную версию за доказанный факт.\n\nЗатем выберите один полезный шаг: уточнить недопонимание, спокойно обозначить границу или признать, что сейчас изменить разговор уже нельзя. Если шага нет, договоритесь с собой вернуться к ситуации завтра на десять минут. Не каждую мысль нужно решать прямо сейчас.",
      image_prompt: "Фотореалистичная редакционная фотография человека у окна с блокнотом, задумчивое спокойное выражение, вечерний мягкий свет, уютная нейтральная обстановка, визуальная тема осмысления и отпускания мыслей, 16:9, без текста."
    },
    {
      title: "Почему отдых не всегда приносит облегчение",
      body: "Можно провести свободный вечер и всё равно чувствовать усталость. Иногда тело остановилось, а внимание продолжает перескакивать между уведомлениями, незавершёнными делами и тревожными мыслями. Такой отдых не всегда даёт ощущение восстановления.\n\nПопробуйте заранее выбрать, какой именно отдых вам сейчас нужен. После долгого общения может помочь тишина и прогулка в одиночестве. После умственной нагрузки — простое движение или занятие руками. После однообразного дня — смена обстановки и что-то новое. Не обязательно заполнять паузу полезными делами: смысл в том, чтобы переключить режим, а не выполнить ещё один пункт списка.\n\nПеред отдыхом запишите одну мысль о деле, которое боитесь забыть, и определите, когда вернётесь к нему. Это помогает не держать задачу в голове весь вечер. Отдых становится полноценнее, когда ему не нужно конкурировать с постоянным внутренним напоминанием.",
      image_prompt: "Фотореалистичная редакционная фотография тихой прогулки в зелёном парке после насыщенного дня, человек неспешно идёт по дорожке, рассеянный дневной свет, спокойная атмосфера восстановления, 16:9, без текста."
    },
    {
      title: "Как говорить о своих границах без чувства вины",
      body: "Отказать бывает трудно, особенно если вы привыкли быть удобным человеком. Возникает желание долго объяснять решение, смягчать его обещаниями или соглашаться, хотя внутри уже нет сил. Но граница не обязана звучать резко, чтобы быть ясной.\n\nПопробуйте короткую формулу из трёх частей: признать просьбу, обозначить свою возможность и при желании предложить альтернативу. Например: «Понимаю, что тебе нужна помощь. Сегодня я не смогу, но могу обсудить это завтра». Если альтернативы нет, достаточно спокойного отказа.\n\nНе превращайте объяснение в защиту на суде. Чем больше оправданий, тем легче самому начать сомневаться в решении. Другой человек может расстроиться — это не автоматически означает, что вы поступили неправильно. Уважение к чужим чувствам и уважение к собственным возможностям могут существовать одновременно.",
      image_prompt: "Фотореалистичная редакционная фотография двух взрослых людей ведут спокойный уважительный разговор за столиком в светлом кафе, открытые жесты, естественный дневной свет, атмосфера взаимного уважения, 16:9, без текста."
    },
    {
      title: "Маленькая привычка, которая помогает замечать прогресс",
      body: "Когда мы оцениваем себя только по большим результатам, ежедневные усилия легко становятся невидимыми. Кажется, что ничего не меняется, хотя вы уже несколько раз сделали то, что раньше откладывали, или спокойнее отреагировали на привычный раздражитель.\n\nВ конце дня запишите один конкретный факт: что сегодня получилось лучше, что вы попробовали впервые или какое небольшое действие приблизило вас к важной цели. Избегайте общих фраз вроде «я молодец». Лучше: «перед ответом сделал паузу», «прошёлся двадцать минут», «начал задачу до того, как появилось настроение».\n\nЧерез неделю перечитайте записи. Это не соревнование и не повод ругать себя за пропуски. Такой список помогает увидеть реальную динамику и понять, какие действия действительно работают. Прогресс часто выглядит не как резкий скачок, а как серия небольших решений, которые постепенно становятся привычнее.",
      image_prompt: "Фотореалистичная редакционная фотография открытого бумажного ежедневника с ручкой на деревянном столе, рядом чашка чая и мягкий солнечный свет, никаких читаемых надписей, ощущение спокойного подведения итогов, 16:9."
    },
    {
      title: "Что делать, когда сравнение с другими портит настроение",
      body: "Сравнение часто начинается незаметно: кто-то быстрее продвинулся в карьере, чаще путешествует или выглядит увереннее. Мы видим чужой результат, но не видим обстоятельств, цены, сомнений и неудачных попыток, которые остались за кадром. В итоге сравниваем свою повседневность с чужой витриной.\n\nВ следующий раз попробуйте сменить вопрос. Вместо «почему у меня не так?» спросите: «что именно в этой истории мне важно?» Возможно, вас привлекает не чужая жизнь целиком, а свобода распоряжаться временем, интересная работа или близкие отношения. Тогда сравнение превращается в подсказку о собственных ценностях.\n\nВыберите один небольшой шаг в этом направлении, который соответствует вашим условиям сейчас. И ограничьте источник сравнений, если после него регулярно становится хуже. Чужой успех не отнимает у вас возможность двигаться своим темпом.",
      image_prompt: "Фотореалистичная редакционная фотография человека на развилке городской пешеходной улицы, мягкий солнечный свет, спокойная уверенная поза, метафора собственного пути и выбора, современная эстетика, 16:9, без текста."
    },
    {
      title: "Как понять, что вы взяли на себя слишком много",
      body: "Перегрузка не всегда выглядит как плотный календарь. Иногда она проявляется в постоянном ощущении, что вы кому-то должны: ответить, помочь, не подвести, закончить ещё одну задачу. Даже свободное время тогда превращается в ожидание следующего обязательства.\n\nПопробуйте на один день выписать все обещания — не только рабочие, но и те, которые вы дали себе или согласились выполнить автоматически. Рядом отметьте, что действительно важно, что можно перенести, а от чего допустимо отказаться. 🧭 Это не список провалов, а способ увидеть реальную нагрузку.\n\nПеред новым согласием сделайте паузу и скажите: «Я проверю свои планы и отвечу позже». Такая фраза даёт время оценить силы. Надёжность не означает доступность в любой момент. Иногда ответственное решение — честно обозначить предел своих возможностей.",
      image_prompt: "Фотореалистичная редакционная фотография аккуратного ежедневника с несколькими заметками и ручкой на столе, рядом спокойная чашка чая, мягкий естественный свет, визуальная тема осознанного распределения нагрузки, 16:9, без читаемого текста."
    },
    {
      title: "Почему даже простое решение может утомлять",
      body: "Иногда к вечеру трудно выбрать даже фильм или ужин. Это не обязательно нерешительность: за день мы принимаем десятки мелких решений, переключаемся между задачами и оцениваем последствия. Когда внимания становится меньше, обычный выбор начинает казаться непропорционально сложным.\n\nСнимите часть нагрузки заранее. Повторяющиеся решения можно превратить в простые правила: несколько привычных вариантов завтрака, определённое время для бытовых дел, короткий список приоритетов на день. Не нужно планировать каждую минуту — достаточно убрать лишние развилки там, где они ничего не добавляют.\n\nЕсли выбор не срочный, разрешите себе отложить его. А если важный — сформулируйте два-три критерия, которые действительно имеют значение. 🌿 Чем яснее критерии, тем меньше сил уходит на бесконечное сравнение вариантов.",
      image_prompt: "Фотореалистичная редакционная фотография спокойного домашнего пространства с простым завтраком и блокнотом, мягкий утренний свет, минимализм и ощущение ясности, 16:9, без текста."
    },
    {
      title: "Как вернуть внимание после постоянных отвлечений",
      body: "После нескольких переключений бывает трудно вернуться к задаче. Вы открываете документ, вспоминаете сообщение, проверяете уведомление — и через несколько минут уже не помните, с чего начали. В такой ситуации бесполезно ругать себя за отсутствие концентрации: сначала нужно облегчить возвращение к работе.\n\nПеред коротким перерывом оставьте заметку из одной строки: что вы делали и какое действие будет следующим. Например: «сравнить два варианта и записать вывод». Когда вернётесь, не придётся заново восстанавливать весь контекст.\n\nВыберите один отрезок времени, в который уведомления не будут появляться на экране. Начните с 15–20 минут, а затем сделайте паузу. 📵 Цель не в том, чтобы никогда не отвлекаться, а в том, чтобы быстрее и спокойнее возвращать себе внимание.",
      image_prompt: "Фотореалистичная редакционная фотография рабочего стола с закрытым смартфоном, открытым блокнотом и ноутбуком, мягкий дневной свет, спокойная сосредоточенная атмосфера, 16:9, без текста."
    },
    {
      title: "Что помогает, когда день пошёл не по плану",
      body: "Когда планы рушатся, легко начать спасать весь день сразу: ускоряться, переносить задачи без разбора и раздражаться на каждую задержку. Но попытка наверстать всё часто только усиливает напряжение. Полезнее сначала определить, что действительно изменилось и что теперь важно.\n\nСделайте короткую паузу и разделите дела на три группы: необходимо сделать сегодня, можно перенести без серьёзных последствий, можно отменить. Оставьте в первой группе только то, что влияет на людей, сроки или безопасность. Остальное не обязано сохранять прежнее место в расписании.\n\nЗатем выберите ближайшее конкретное действие, а не пытайтесь продумать весь новый план целиком. 🌤️ Гибкость — это не отказ от целей. Это умение менять маршрут, когда обстоятельства изменились, не превращая сбой в повод обвинять себя.",
      image_prompt: "Фотореалистичная редакционная фотография человека спокойно переписывающего план в блокноте у окна, мягкий рассеянный дневной свет, ощущение гибкости и собранности, 16:9, без текста."
    },
    {
      title: "Как поддержать себя после собственной ошибки",
      body: "После ошибки внутренний разговор часто становится жёстче, чем сама ситуация. Мы называем себя невнимательными, вспоминаем прошлые промахи и заранее представляем худшие последствия. Но самокритика не всегда помогает исправить результат — иногда она забирает силы, которые нужны для следующего шага.\n\nПопробуйте описать случившееся нейтрально: что именно произошло, что зависело от вас и что можно исправить сейчас. Отделите поступок от оценки личности. Ошибка может говорить о нехватке времени, информации или проверки, но не определяет вас целиком.\n\nПосле этого выберите одно действие: уточнить, извиниться, переделать или изменить способ работы на будущее. 💛 Поддержать себя — не значит снять с себя ответственность. Это значит признать факт, исправить возможное и не добавлять к проблеме унижение самого себя.",
      image_prompt: "Фотореалистичная редакционная фотография человека спокойно делает заметки в блокноте после рабочего дня, тёплый мягкий свет, атмосфера принятия и конструктивного анализа, 16:9, без текста."
    },
    {
      title: "Как просить о помощи без долгих оправданий",
      body: "Просить о помощи бывает неловко: кажется, что нужно сначала доказать, насколько вы устали, или подробно объяснить, почему не справляетесь самостоятельно. Из-за этого просьба откладывается, а нагрузка продолжает расти. Между тем ясное обращение обычно полезнее длинных оправданий.\n\nНазовите ситуацию, конкретную помощь и срок, если он важен. Например: «Мне нужно закончить отчёт сегодня. Можешь проверить цифры до трёх часов?» Такая формулировка помогает человеку понять, что именно от него требуется, и спокойно ответить, может ли он помочь.\n\nОставьте другому право отказаться или предложить другой вариант. Отказ не обязательно означает отсутствие заботы. 🤝 Взаимная поддержка становится проще, когда просьбы звучат прямо, а согласие не воспринимается как обязанность.",
      image_prompt: "Фотореалистичная редакционная фотография двух коллег обсуждают документы за светлым столом, спокойные открытые жесты, атмосфера сотрудничества и взаимной поддержки, 16:9, без текста."
    },
    {
      title: "Почему полезно замечать напряжение раньше усталости",
      body: "Мы часто обращаем внимание на своё состояние только тогда, когда сил почти не осталось. До этого можно долго игнорировать раздражение, спешку, напряжённые плечи или желание отвечать всем коротко и резко. Эти сигналы не всегда означают серьёзную проблему, но могут подсказывать, что нагрузка стала выше привычной.\n\nНесколько раз в течение дня задайте себе три простых вопроса: что сейчас происходит с телом, какая мысль чаще всего возвращается и что мне нужно в ближайший час? Ответ может быть очень практичным: вода, еда, короткая прогулка, завершение одной задачи или просьба не отвлекать.\n\nНе нужно ждать идеального свободного дня, чтобы немного восстановиться. Небольшая пауза вовремя часто удобнее, чем попытка полностью прийти в себя после перегрузки. 🌱 Внимание к себе — это способ раньше заметить потребность, а не повод отказаться от ответственности.",
      image_prompt: "Фотореалистичная редакционная фотография человека делает короткую паузу у окна, ладони на чашке воды, мягкий дневной свет, спокойная атмосфера внимательного отношения к себе, 16:9, без текста."
    },
    {
      title: "Как не превращать чужую оценку в приговор",
      body: "Замечание коллеги, близкого человека или знакомого иногда надолго остаётся в голове. Мы начинаем воспринимать одну фразу как точное описание себя: «я недостаточно хорош», «со мной трудно», «у меня ничего не получается». Но мнение другого человека — это взгляд из конкретной ситуации, а не окончательный вердикт.\n\nРазберите обратную связь на части. Что именно человек наблюдал? Есть ли в словах конкретный факт, который можно проверить? Что относится к его ожиданиям или эмоциональной реакции? Полезную часть можно принять, а обобщения не обязательно переносить на всю свою личность.\n\nЕсли комментарий важен, задайте уточняющий вопрос: «Можешь привести пример и сказать, что именно стоит изменить?» Так разговор становится предметным. 🪞 Вы можете учитывать чужое мнение, не отдавая ему право полностью определять вашу самооценку.",
      image_prompt: "Фотореалистичная редакционная фотография человека спокойно обдумывает записи в блокноте у окна, нейтральный современный интерьер, мягкий естественный свет, визуальная тема осмысленной обратной связи, 16:9, без текста."
    },
    {
      title: "Как завершать день, не проверяя бесконечно всё ли сделано",
      body: "Иногда рабочий день заканчивается, а внутренний список задач продолжает крутиться. Вы вспоминаете непрочитанное сообщение, сомневаетесь, не забыли ли что-то, и снова открываете почту. В результате отдых начинается с тревожной проверки, которая редко даёт полное чувство завершённости.\n\nПопробуйте создать короткий ритуал окончания дня. Запишите, что завершено, что осталось и какое будет первое действие завтра. Отдельно отметьте дела, которые зависят от других людей или пока не могут быть решены. После этого закройте рабочие вкладки и определите время, когда вернётесь к списку.\n\nНеобязательно чувствовать полную удовлетворённость, чтобы остановиться. Достаточно понимать, что важное зафиксировано и у задач есть следующий шаг. 🌙 Завершение дня — это не идеальный порядок, а разрешение временно переключиться.",
      image_prompt: "Фотореалистичная редакционная фотография закрытого ноутбука, блокнота и настольной лампы в вечернем интерьере, спокойный тёплый свет, ощущение завершения рабочего дня, 16:9, без текста."
    },
    {
      title: "Почему сравнивать себя стоит только с собственным прошлым",
      body: "Чужие достижения заметны, потому что они часто представлены как готовый результат. Свой путь мы видим изнутри: с паузами, сомнениями, неудачными попытками и днями, когда ничего не получилось. Поэтому сравнение с другими легко становится несправедливым и не показывает, чему вы действительно научились.\n\nВыберите один конкретный навык или привычку и вспомните, как вы справлялись с ним несколько месяцев назад. Что теперь получается быстрее? Где вы стали спокойнее? Какую задачу уже не откладываете так часто? Ищите наблюдаемые изменения, а не общую оценку «стал лучше».\n\nЕсли прогресс пока незаметен, это тоже информация: возможно, цель слишком расплывчата или способ действий не подходит. 📈 Сравнение с собой полезно не для соревнования, а чтобы увидеть направление и выбрать следующий реалистичный шаг.",
      image_prompt: "Фотореалистичная редакционная фотография открытого дневника с двумя закладками на разных страницах, ручка и мягкий солнечный свет, метафора личного пути и постепенного роста, 16:9, без текста."
    }
  ];

  const normalizeTopic = value => String(value || "").toLocaleLowerCase("ru-RU").replace(/[^\p{L}\p{N}]+/gu, " ").trim().slice(0, 100);
  const excluded = new Set((recentTopics || []).map(normalizeTopic).filter(Boolean));
  const baseIndex = [...String(key)].reduce((sum, ch) => (sum * 31 + ch.charCodeAt(0)) >>> 0, 7) % drafts.length;
  for (let offset = 0; offset < drafts.length; offset++) {
    const candidate = drafts[(baseIndex + offset) % drafts.length];
    if (!excluded.has(normalizeTopic(candidate.title))) return candidate;
  }
  throw new Error("All reviewed fallback topics were recently used; refusing to publish duplicate content");
}

async function generateDraft(env, recentTopics, fallbackKey, previousPosts = []) {
  const prompt = [
    "Ты редактор русскоязычного канала «Психология Саморазвитие».",
    "Создай одну самостоятельную, полезную публикацию на тему психологии повседневной жизни, саморазвития, привычек, общения, эмоциональной грамотности или мотивации.",
    "Не ставь диагнозы, не обещай лечение, не выдавай спорные психологические утверждения за научный факт.",
    "Избегай банальностей, давления, токсичной позитивности и псевдонаучных советов. Дай конкретную практику или пример.",
    "Пиши естественно по-русски, с ясной структурой. Используй всего 2–4 эмодзи на весь пост: ставь их внутри текста рядом с конкретной фразой, которую они по смыслу подчёркивают (эмоцию, важный вывод, поддержку или практический шаг). Эмодзи должны органично дополнять предложение, а не заменять слова. Не ставь эмодзи автоматически в начале каждого абзаца, не делай отдельные строки из эмодзи и не используй декоративные цепочки. Обязательно используй не менее 2 и не более 4 эмодзи на весь пост; это строгое требование. Не добавляй хэштеги, ссылки и подпись.",
    "Не повторяй темы из недавней истории: " + recentTopics.join("; "),
    "Верни строго один JSON-объект с тремя строковыми полями: title, body, image_prompt.",
    "title — короткий заголовок; body — 600–1200 знаков; image_prompt — подробное описание эстетичной фотореалистичной редакционной иллюстрации 16:9 без текста, букв, логотипов и водяных знаков.",
    "Не пиши вступлений, пояснений, Markdown или текста до/после JSON."
  ].join("\n");
  let lastError;
  let previousOutput = "";
  for (let attempt = 0; attempt < 5; attempt++) {
    const messages = [
      { role: "system", content: "Ты API-генератор русскоязычных публикаций. Единственный допустимый ответ — валидный JSON-объект. Используй строго 2–4 эмодзи на весь пост, органично внутри текста рядом с конкретными мыслями или практическими шагами; не начинай ими каждый абзац. Никакого Markdown и обычного текста вне JSON." },
      { role: "user", content: attempt === 0 ? prompt : [
        "Предыдущий вариант не прошёл проверку. Создай принципиально новую публикацию с другой темой, другим примером и другой практикой.",
        "Не повторяй формулировки, тему, примеры и структуру предыдущих текстов. Верни принципиально новый материал.",
        "Причина отклонения предыдущего варианта: " + String(lastError?.message || "проверка уникальности").slice(0, 500),
        "Не цитируй и не объясняй предыдущий ответ.",
        "Требования к содержанию: русский язык, конкретная полезная практика, без диагнозов, лечения, ссылок, хэштегов и псевдонаучных утверждений.",
        "body — 600–1200 знаков. image_prompt — фотореалистичная редакционная иллюстрация 16:9 без текста.",
        "Предыдущий невалидный ответ (только для понимания ошибки): " + previousOutput.slice(0, 2500)
      ].join("\n") }
    ];
    try {
      const result = await env.AI.run(TEXT_MODEL, {
        messages,
        max_tokens: 1400,
        temperature: attempt === 0 ? 0.65 : 0.35,
        response_format: { type: "json_object" }
      });
      const raw = typeof result === "string" ? result :
        result?.response ?? result?.result ?? result?.output_text ?? result?.choices?.[0]?.message?.content ?? "";
      previousOutput = String(raw || "");
      const candidate = validateDraft(cleanJson(previousOutput));
      const conflict = findContentConflict(candidate, previousPosts);
      if (conflict) throw new Error("Generated post duplicates or closely resembles existing channel content: " + JSON.stringify(conflict));
      const normalizedTitle = candidate.title.toLocaleLowerCase("ru-RU").replace(/[^\p{L}\p{N}]+/gu, " ").trim().slice(0, 100);
      const recent = new Set((recentTopics || []).map(value => String(value || "").toLocaleLowerCase("ru-RU").replace(/[^\p{L}\p{N}]+/gu, " ").trim().slice(0, 100)));
      if (recent.has(normalizedTitle)) throw new Error("AI generated a recently used title; requesting a different topic");
      return candidate;
    } catch (error) {
      lastError = error;
      if (previousOutput.length > 0) continue;
    }
  }
  console.error("AI draft generation failed; checking reviewed fallback draft", String(lastError?.message || lastError || "unknown").slice(0, 300));
  const fallback = validateDraft(fallbackDraft(fallbackKey, recentTopics));
  const fallbackConflict = findContentConflict(fallback, previousPosts);
  if (fallbackConflict) throw new Error("Refusing fallback draft because it duplicates existing channel content: " + JSON.stringify(fallbackConflict));
  return fallback;
}

function imageBytesToBase64(value) {
  const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + 0x8000, bytes.length)));
  }
  return btoa(binary);
}

function imageBase64ToBytes(value) {
  if (value instanceof Uint8Array) return value;
  if (value instanceof ArrayBuffer) return new Uint8Array(value);
  if (ArrayBuffer.isView(value)) return new Uint8Array(value.buffer, value.byteOffset, value.byteLength);
  const raw = String(value || "").trim();
  if (!raw) return new Uint8Array();
  const binary = atob(raw);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function generateImage(env, prompt) {
  // FLUX.2 Klein accepts native 16:9 dimensions and returns an image stream.
  // Avoid ImageScript/WASM decoding and re-encoding inside the Worker.
  const form = new FormData();
  form.append("prompt", prompt.slice(0, 1700) + ". Wide landscape composition, panoramic 16:9 framing, refined editorial photography, natural light, no text, no typography, no logo, no watermark.");
  form.append("width", "1024");
  form.append("height", "576");
  form.append("seed", String(crypto.getRandomValues(new Uint32Array(1))[0]));
  const serialized = new Response(form);
  const result = await env.AI.run(IMAGE_MODEL, {
    multipart: {
      body: serialized.body,
      contentType: serialized.headers.get("content-type")
    }
  });
  let bytes;
  if (result instanceof ReadableStream) {
    bytes = new Uint8Array(await new Response(result).arrayBuffer());
  } else if (result instanceof ArrayBuffer) {
    bytes = new Uint8Array(result);
  } else if (result instanceof Uint8Array) {
    bytes = result;
  } else if (result?.image && typeof result.image === "string") {
    const binary = atob(result.image);
    bytes = Uint8Array.from(binary, ch => ch.charCodeAt(0));
  } else {
    throw new Error("Image model returned an unsupported image payload");
  }
  if (bytes.byteLength < 1000) throw new Error("Image model returned an empty or invalid image");
  return bytes;
}

async function stableIdempotencyKey(value) {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  digest[6] = (digest[6] & 0x0f) | 0x40;
  digest[8] = (digest[8] & 0x3f) | 0x80;
  const hex = [...digest.slice(0, 16)].map(x => x.toString(16).padStart(2, "0")).join("");
  return hex.slice(0, 8) + "-" + hex.slice(8, 12) + "-" + hex.slice(12, 16) + "-" + hex.slice(16, 20) + "-" + hex.slice(20);
}

export function scheduledAtMs(localDate, slot) {
  const [year, month, day] = localDate.split("-").map(Number);
  const hour = slot === "morning" ? 10 : slot === "evening" ? 19 : null;
  if (!hour || !year || !month || !day) throw new Error("Invalid local date or publication slot");
  // Europe/Moscow is UTC+3; MAX expects Unix time in milliseconds.
  return Date.UTC(year, month - 1, day, hour - 3, 0, 0, 0);
}

async function schedulePost(env, draft, bytes, publicationKey, scheduledAt) {
  const token = env.MAX_BOT_TOKEN;
  const channel = await env.DB.prepare("SELECT setting_value FROM settings WHERE setting_key='max_channel_id'").first();
  const chatId = channel?.setting_value;
  if (!token || !chatId) throw new Error("MAX token or Psychology channel is not configured");
  assertPsychologyChannel(chatId);
  if (scheduledAt <= Date.now()) throw new Error("Scheduled time must be in the future; refusing immediate publication");
  const imageUrl = String(env.MEDIA_BASE_URL || "https://psychology-max-channel-test.onegin343.workers.dev") + "/media/" + publicationKey.replace(":", "-") + ".jpg";
  const response = await fetch("https://platform-api2.max.ru/scheduled-messages?chat_id=" + encodeURIComponent(chatId), {
    method: "POST",
    headers: {
      Authorization: token,
      "content-type": "application/json",
      "Idempotency-key": await stableIdempotencyKey(publicationKey + ":v2")
    },
    body: JSON.stringify({
      text: "<b>" + escapeHtml(draft.title) + "</b>\n\n" + escapeHtml(draft.body),
      format: "html",
      notify: true,
      scheduled_at: scheduledAt,
      attachments: [{ type: "image", payload: { url: imageUrl } }]
    }),
    signal: AbortSignal.timeout(25000)
  });
  const raw = await response.text();
  let result;
  try { result = JSON.parse(raw); } catch { result = {}; }
  if (!response.ok || result.success === false) throw new Error("MAX scheduled post creation failed: HTTP " + response.status + " " + raw.slice(0, 500));
  const messageId = String(result.message?.body?.mid || result.message?.mid || result.message_id || result.mid || "");
  if (!messageId) throw new Error("MAX accepted no identifiable scheduled message; refusing to mark it queued");
  return messageId;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"]/g, ch => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]);
}

async function preparePublication(env, slot, referenceDate = new Date()) {
  const parts = localParts(referenceDate);
  const localDate = parts.year + "-" + parts.month + "-" + parts.day;
  const publicationKey = localDate + ":" + slot;
  const scheduledAt = scheduledAtMs(localDate, slot);
  const channel = await env.DB.prepare("SELECT setting_value FROM settings WHERE setting_key='max_channel_id'").first();
  const chatId = channel?.setting_value;
  if (!chatId) throw new Error("Psychology MAX channel is not configured");
  assertPsychologyChannel(chatId);
  if (scheduledAt <= Date.now()) return { skipped: true, reason: "scheduled_time_not_in_future" };
  const existing = await env.DB.prepare("SELECT status, title, body, image_prompt, scheduled_at FROM publications WHERE publication_key = ?").bind(publicationKey).first();
  if (["scheduled", "published", "unknown"].includes(existing?.status)) {
    return { skipped: true, reason: "already_processed", status: existing.status };
  }
  if (existing?.status === "reserved" && existing.title && existing.body && existing.image_prompt) {
    const reservedHistory = await loadExistingChannelPosts(env, publicationKey);
    const reservedConflict = findContentConflict({ title: existing.title, body: existing.body }, reservedHistory);
    if (reservedConflict) {
      await env.DB.prepare("UPDATE publications SET status='failed', error=? WHERE publication_key=?")
        .bind("Reserved draft rejected by full-text uniqueness check: " + JSON.stringify(reservedConflict), publicationKey).run();
      console.warn("Discarded previously reserved duplicate Psychology draft:", publicationKey, JSON.stringify(reservedConflict));
    } else {
    const effectiveScheduledAt = existing.scheduled_at && Number.isFinite(Date.parse(existing.scheduled_at))
      ? existing.scheduled_at
      : new Date(scheduledAt).toISOString();
    if (existing.scheduled_at !== effectiveScheduledAt) {
      await env.DB.prepare("UPDATE publications SET scheduled_at=? WHERE publication_key=?")
        .bind(effectiveScheduledAt, publicationKey).run();
    }
    const asset = await env.DB.prepare("SELECT image FROM media_assets WHERE asset_key = ?").bind(publicationKey).first();
    let validImage = false;
    try { validImage = imageBase64ToBytes(asset?.image).byteLength > 1000; } catch {}
    if (!validImage) {
      const repairedBytes = await generateImage(env, existing.image_prompt);
      if (!repairedBytes || repairedBytes.byteLength < 1000) throw new Error("Regenerated Psychology image is empty");
      await env.DB.prepare("INSERT OR REPLACE INTO media_assets (asset_key, image, created_at) VALUES (?, ?, ?)")
        .bind(publicationKey, imageBytesToBase64(repairedBytes), new Date().toISOString()).run();
    }
    return {
      prepared: true, publicationKey, chatId, title: existing.title, body: existing.body,
      imageUrl: String(env.MEDIA_BASE_URL || "https://psychology-max-channel-test.onegin343.workers.dev") + "/media/" + publicationKey.replace(":", "-") + ".jpg",
      imageBase64: (await env.DB.prepare("SELECT image FROM media_assets WHERE asset_key = ?").bind(publicationKey).first())?.image,
      scheduledAt: effectiveScheduledAt,
      idempotencyKey: await stableIdempotencyKey(publicationKey + ":v2")
    };
    }
  }
  await env.DB.prepare(
    "INSERT INTO publications (publication_key, local_date, slot, status, created_at) VALUES (?, ?, ?, 'reserved', ?) ON CONFLICT(publication_key) DO UPDATE SET status='reserved', error=NULL"
  ).bind(publicationKey, localDate, slot, new Date().toISOString()).run();
  try {
    const topics = await env.DB.prepare("SELECT topic_key FROM topic_history ORDER BY used_at DESC LIMIT 40").all();
    const morning = slot === "evening" ? await env.DB.prepare("SELECT title FROM publications WHERE local_date=? AND slot='morning' AND status IN ('scheduled','published','unknown') LIMIT 1").bind(localDate).first() : null;
    const recentTopics = (topics.results || []).map(x => x.topic_key);
    if (morning?.title) recentTopics.unshift(morning.title.toLocaleLowerCase("ru-RU").replace(/[^\\p{L}\\p{N}]+/gu, " ").trim().slice(0, 100));
    const previousPosts = await loadExistingChannelPosts(env, publicationKey);
    const draft = await generateDraft(env, recentTopics, publicationKey, previousPosts);
    const bytes = await generateImage(env, draft.imagePrompt);
    await env.DB.prepare("INSERT OR REPLACE INTO media_assets (asset_key, image, created_at) VALUES (?, ?, ?)")
      .bind(publicationKey, imageBytesToBase64(bytes), new Date().toISOString()).run();
    const scheduledIso = new Date(scheduledAt).toISOString();
    await env.DB.prepare(
      "UPDATE publications SET title=?, body=?, image_prompt=?, scheduled_at=?, error=NULL WHERE publication_key=?"
    ).bind(draft.title, draft.body, draft.imagePrompt, scheduledIso, publicationKey).run();
    const topicKey = draft.title.toLocaleLowerCase("ru-RU").replace(/[^\p{L}\p{N}]+/gu, " ").trim().slice(0, 100);
    await env.DB.prepare("INSERT OR REPLACE INTO topic_history (topic_key, used_at) VALUES (?, ?)").bind(topicKey, new Date().toISOString()).run();
    return {
      prepared: true, publicationKey, chatId, title: draft.title, body: draft.body,
      imageUrl: String(env.MEDIA_BASE_URL || "https://psychology-max-channel-test.onegin343.workers.dev") + "/media/" + publicationKey.replace(":", "-") + ".jpg",
      imageBase64: imageBytesToBase64(bytes),
      scheduledAt: scheduledIso,
      idempotencyKey: await stableIdempotencyKey(publicationKey + ":v2")
    };
  } catch (error) {
    const message = String(error?.message || error);
    await env.DB.prepare("UPDATE publications SET status='failed', error=? WHERE publication_key=?")
      .bind(message.slice(0, 1000), publicationKey).run();
    throw error;
  }
}

async function confirmPublication(env, publicationKey, messageId) {
  await env.DB.prepare(
    "UPDATE publications SET status='scheduled', max_message_id=?, published_at=?, error=NULL WHERE publication_key=? AND status='reserved'"
  ).bind(messageId, new Date().toISOString(), publicationKey).run();
  const row = await env.DB.prepare("SELECT status, scheduled_at FROM publications WHERE publication_key=?").bind(publicationKey).first();
  if (row?.status !== "scheduled") throw new Error("Publication confirmation was not saved");
  return { scheduled: true, publicationKey, messageId, scheduledAt: row.scheduled_at };
}

export default {
  async scheduled() {
    console.error("MAX scheduling is handled by the trusted-CA GitHub runner");
  },
  async fetch(request, env) {
    const url = new URL(request.url);
    const mediaMatch = url.pathname.match(/^\/media\/(\d{4}-\d{2}-\d{2})-(morning|evening)\.jpg$/);
    if (request.method === "GET" && mediaMatch) {
      const assetKey = mediaMatch[1] + ":" + mediaMatch[2];
      const asset = await env.DB.prepare("SELECT image FROM media_assets WHERE asset_key = ?").bind(assetKey).first();
      if (!asset?.image) return new Response("Not found", { status: 404 });
      return new Response(imageBase64ToBytes(asset.image), { headers: {
        "content-type": "image/jpeg",
        "cache-control": "public, max-age=31536000, immutable",
        "x-content-type-options": "nosniff"
      }});
    }
    if (url.pathname === "/health") {
      const channel = env.DB ? await env.DB.prepare("SELECT setting_value FROM settings WHERE setting_key='max_channel_id'").first() : null;
      return json({ service: "psychology-max-channel-test", ok: true, maxTokenConfigured: !!env.MAX_BOT_TOKEN, channelConfigured: channel?.setting_value === PSYCHOLOGY_CHANNEL_ID, expectedChannelId: PSYCHOLOGY_CHANNEL_ID, configuredChannelMatches: channel?.setting_value === PSYCHOLOGY_CHANNEL_ID, databaseConfigured: !!env.DB, scheduleMoscow: ["10:00", "19:00"], preparationMoscow: ["09:00", "12:00"], deliveryMode: "max_scheduled_messages", pinnedPosts: false });
    }
    if (url.pathname === "/internal/max-event" && request.method === "POST") {
      if (!env.PSYCHOLOGY_FORWARD_SECRET || request.headers.get("authorization") !== "Bearer " + env.PSYCHOLOGY_FORWARD_SECRET) return json({ error: "Unauthorized" }, 401);
      const event = await request.json();
      if (event?.is_channel !== true || !event.chat_id || !["bot_added", "bot_removed"].includes(event.update_type)) return json({ error: "Invalid channel event" }, 400);
      const chatId = String(event.chat_id);
      if (chatId !== PSYCHOLOGY_CHANNEL_ID) return json({ error: "Rejected: event is not from the dedicated Psychology MAX channel", expectedChannelId: PSYCHOLOGY_CHANNEL_ID }, 403);
      const current = await env.DB.prepare("SELECT setting_value FROM settings WHERE setting_key='max_channel_id'").first();
      if (event.update_type === "bot_added") {
        if (current?.setting_value && current.setting_value !== chatId) return json({ error: "A Psychology channel is already linked; refusing to overwrite it" }, 409);
        await env.DB.prepare("INSERT OR REPLACE INTO settings (setting_key, setting_value, updated_at) VALUES ('max_channel_id', ?, ?)").bind(chatId, new Date().toISOString()).run();
        return json({ ok: true, linked: true });
      }
      if (current?.setting_value === chatId) {
        await env.DB.prepare("DELETE FROM settings WHERE setting_key='max_channel_id' AND setting_value=?").bind(chatId).run();
        return json({ ok: true, linked: false });
      }
      return json({ ok: true, ignored: true, reason: "channel_id_does_not_match" });
    }
    if (url.pathname === "/admin/queue" && request.method === "POST") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      let input;
      try { input = await request.json(); } catch { return json({ error: "Invalid JSON body" }, 400); }
      const date = String(input?.date || "");
      const slot = input?.slot;
      if (!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(date) || !["morning", "evening"].includes(slot)) {
        return json({ error: "date must be YYYY-MM-DD and slot must be morning or evening" }, 400);
      }
      const referenceDate = new Date(date + "T12:00:00+03:00");
      if (localParts(referenceDate).year + "-" + localParts(referenceDate).month + "-" + localParts(referenceDate).day !== date) {
        return json({ error: "Invalid Moscow calendar date" }, 400);
      }
      const scheduledAt = scheduledAtMs(date, slot);
      if (scheduledAt <= Date.now() || scheduledAt > Date.now() + 365 * 24 * 60 * 60 * 1000) {
        return json({ error: "Scheduled time must be in the future and within 365 days" }, 400);
      }
      try {
        return json(await preparePublication(env, slot, referenceDate));
      } catch (error) {
        return json({ ok: false, error: String(error?.message || error) }, 502);
      }
    }
    if (url.pathname === "/admin/reopen" && request.method === "POST") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      let input;
      try { input = await request.json(); } catch { return json({ error: "Invalid JSON body" }, 400); }
      const publicationKey = String(input?.publicationKey || "");
      if (!/^\d{4}-\d{2}-\d{2}:(morning|evening)$/.test(publicationKey)) return json({ error: "Invalid publicationKey" }, 400);
      const result = await env.DB.prepare("UPDATE publications SET status='failed', error='Reopened after MAX scheduled-list verification found no matching post' WHERE publication_key=? AND status IN ('scheduled','unknown')").bind(publicationKey).run();
      return json({ ok: true, publicationKey, changed: result.meta?.changes || 0 });
    }
    if (url.pathname === "/admin/confirm" && request.method === "POST") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      let input;
      try { input = await request.json(); } catch { return json({ error: "Invalid JSON body" }, 400); }
      const publicationKey = String(input?.publicationKey || "");
      const messageId = String(input?.messageId || "");
      if (!/^\d{4}-\d{2}-\d{2}:(morning|evening)$/.test(publicationKey) || !messageId) return json({ error: "Invalid publicationKey or messageId" }, 400);
      try { return json(await confirmPublication(env, publicationKey, messageId)); }
      catch (error) { return json({ ok: false, error: String(error?.message || error) }, 502); }
    }
    if (url.pathname === "/admin/run" && request.method === "POST") {
      if (!env.ADMIN_KEY || request.headers.get("authorization") !== "Bearer " + env.ADMIN_KEY) return json({ error: "Unauthorized" }, 401);
      const slot = url.searchParams.get("slot");
      if (!["morning", "evening"].includes(slot)) return json({ error: "slot must be morning or evening" }, 400);
      try { return json({ error: "Manual publication is disabled; posts are queued automatically before their scheduled time" }, 403); }
      catch (error) { return json({ ok: false, error: String(error?.message || error) }, 500); }
    }
    return json({ error: "Not found" }, 404);
  }
};

export { cleanJson, validateDraft, localParts };
