// KarDo server: serves the app, understands spoken requests (Hindi, English, Hinglish + other Indian
// languages with an AI key), plans phone tasks, and keeps the family activity feed.
const express = require("express");
const path = require("path");

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const PORT = process.env.PORT || 3000;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "";
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const PARENT_NAME = process.env.PARENT_NAME || "Papa";

const LANG_NAMES = {
  hi: "Hindi (Hinglish is fine)", en: "English", bn: "Bengali", ta: "Tamil", te: "Telugu",
  mr: "Marathi", gu: "Gujarati", kn: "Kannada", ml: "Malayalam", pa: "Punjabi"
};

// ---------- Family activity feed (in memory) ----------
const events = [];
function addEvent(type, message) {
  const ev = { id: Date.now() + Math.random(), type, message, time: new Date().toISOString() };
  events.unshift(ev);
  if (events.length > 50) events.pop();
  return ev;
}

// ---------- Built-in understanding (works with no API key) ----------
const SCAM_WORDS = [
  "otp", "ओटीपी", "anydesk", "एनीडेस्क", "teamviewer", "screen share", "स्क्रीन शेयर",
  "pin bata", "पिन बता", "cvv", "सीवीवी", "link khol", "लिंक खोल", "kyc", "केवाईसी"
];
const RIDE_WORDS = [
  "ola", "ओला", "uber", "उबर", "cab", "कैब", "कैप", "taxi", "टैक्सी", "gaadi", "gadi", "गाड़ी", "गाडी",
  "auto", "ऑटो", "rapido", "रैपिडो", "ride", "राइड",
  // common speech-recognition mishearings of "Ola"
  "ज्वाला", "ओले", "ओलो", "होला", "ओल्ला", "olla", "hola"
];
// Words that are never part of a place name
const NOT_PLACE = new Set([
  ...RIDE_WORDS, "please", "plz", "ek", "one", "a", "the", "book", "karo", "kar", "do", "dena", "karna", "mujhe", "mere", "meri",
  "liye", "ke", "ki", "ka", "ko", "se", "tak", "jana", "jaana", "hai", "abhi", "now", "for", "to", "me", "a",
  "बुक", "करो", "कर", "दो", "देना", "करना", "मुझे", "मेरे", "मेरी", "लिए", "के", "की", "का", "को", "से", "तक", "जाना", "है", "एक", "अभी", "प्लीज़", "प्लीज"
]);

// Ready-made task recipes. Each step has Hindi and English text.
const RECIPES = [
  {
    match: /(download|डाउनलोड|save kar|सेव कर|file|फ़ाइल|फाइल|pdf)/i,
    title: { hi: "फ़ाइल डाउनलोड", en: "Download the file" }, app: "WhatsApp", icon: "💬",
    steps: [
      { hi: "WhatsApp खोल रहा हूँ", en: "Opening WhatsApp" },
      { hi: "आख़िरी भेजी गई फ़ाइल ढूँढ रहा हूँ", en: "Finding the latest file sent to you" },
      { hi: "डाउनलोड बटन दबा रहा हूँ", en: "Tapping the download button" },
      { hi: "Downloads फ़ोल्डर में सेव कर रहा हूँ", en: "Saving it to the Downloads folder" }
    ],
    done: { hi: "फ़ाइल डाउनलोड हो गई, Downloads फ़ोल्डर में सेव है।", en: "The file is downloaded and saved in Downloads." }
  },
  {
    match: /((photo|फोटो|फ़ोटो|tasveer|तस्वीर|pic).*(bhej|भेज|send))|((bhej|भेज|send).*(photo|फोटो|फ़ोटो|tasveer|तस्वीर|pic))/i,
    title: { hi: "फ़ोटो भेजना", en: "Send a photo" }, app: "WhatsApp", icon: "💬",
    steps: [
      { hi: "गैलरी से आख़िरी फ़ोटो चुन रहा हूँ", en: "Picking the latest photo from the gallery" },
      { hi: "WhatsApp में शेयर दबा रहा हूँ", en: "Tapping share to WhatsApp" },
      { hi: "सही कॉन्टैक्ट चुन रहा हूँ", en: "Choosing the right contact" },
      { hi: "भेज रहा हूँ", en: "Sending" }
    ],
    done: { hi: "फ़ोटो भेज दी गई।", en: "The photo has been sent." }
  },
  {
    match: /(video call|वीडियो कॉल|विडियो कॉल)/i,
    title: { hi: "वीडियो कॉल", en: "Video call" }, app: "WhatsApp", icon: "💬",
    steps: [
      { hi: "WhatsApp खोल रहा हूँ", en: "Opening WhatsApp" },
      { hi: "कॉन्टैक्ट ढूँढ रहा हूँ", en: "Finding the contact" },
      { hi: "वीडियो कॉल बटन दबा रहा हूँ", en: "Tapping the video call button" }
    ],
    done: { hi: "वीडियो कॉल लग रही है।", en: "The video call is ringing." }
  },
  {
    match: /(recharge|रिचार्ज)/i,
    title: { hi: "मोबाइल रिचार्ज", en: "Mobile recharge" }, app: "UPI", icon: "💳", money: 299,
    steps: [
      { hi: "UPI ऐप खोल रहा हूँ", en: "Opening the UPI app" },
      { hi: "मोबाइल रिचार्ज चुन रहा हूँ", en: "Choosing mobile recharge" },
      { hi: "आपका नंबर और ₹299 वाला प्लान डाल रहा हूँ", en: "Entering your number and the ₹299 plan" }
    ],
    done: { hi: "रिचार्ज हो गया।", en: "The recharge is done." }
  },
  {
    match: /(bijli|बिजली|electricity|light bill|लाइट बिल|bill bhar|बिल भर)/i,
    title: { hi: "बिजली का बिल", en: "Electricity bill" }, app: "Bijli Bill", icon: "⚡", money: 1240,
    steps: [
      { hi: "बिजली बिल ऐप खोल रहा हूँ", en: "Opening the electricity bill app" },
      { hi: "आपका कंज़्यूमर नंबर डाल रहा हूँ", en: "Entering your consumer number" },
      { hi: "बिल निकाल रहा हूँ: ₹1,240", en: "Fetching the bill: ₹1,240" }
    ],
    done: { hi: "बिजली का बिल भर दिया गया।", en: "The electricity bill is paid." }
  },
  {
    match: /(youtube|यूट्यूब|bhajan|भजन|gaana|गाना|song|news|समाचार|खबर)/i,
    title: { hi: "YouTube चलाना", en: "Play on YouTube" }, app: "YouTube", icon: "▶️",
    steps: [
      { hi: "YouTube खोल रहा हूँ", en: "Opening YouTube" },
      { hi: "आपकी बात से खोज रहा हूँ", en: "Searching for what you asked" },
      { hi: "पहला वीडियो चला रहा हूँ", en: "Playing the first video" }
    ],
    done: { hi: "चल रहा है, आराम से सुनिए।", en: "It's playing. Enjoy." }
  },
  {
    match: /(alarm|अलार्म|yaad dila|याद दिला|reminder|रिमाइंडर)/i,
    title: { hi: "रिमाइंडर", en: "Reminder" }, app: "Clock", icon: "⏰",
    steps: [
      { hi: "घड़ी ऐप खोल रहा हूँ", en: "Opening the Clock app" },
      { hi: "समय डाल रहा हूँ", en: "Setting the time" },
      { hi: "रिमाइंडर सेव कर रहा हूँ", en: "Saving the reminder" }
    ],
    done: { hi: "रिमाइंडर लग गया, समय पर याद दिला दूँगा।", en: "Reminder set. I'll remind you on time." }
  },
  {
    match: /(bada|बड़ा|बडा|font|फ़ॉन्ट|अक्षर|text size|दिखाई नहीं)/i,
    title: { hi: "अक्षर बड़े करना", en: "Make text bigger" }, app: "Settings", icon: "⚙️",
    steps: [
      { hi: "Settings खोल रहा हूँ", en: "Opening Settings" },
      { hi: "Display में जा रहा हूँ", en: "Going to Display" },
      { hi: "Font size सबसे बड़ा कर रहा हूँ", en: "Setting the font size to largest" }
    ],
    done: { hi: "अब फ़ोन में अक्षर बड़े दिखेंगे।", en: "Text on the phone is now bigger." }
  }
];

// ---------- Phone-call tasks (built from what the parent said) ----------
function whoToCall(text) {
  if (/(son|बेटे|बेटा|सन|beta|bete)/i.test(text)) return { hi: "आपके बेटे", en: "your son" };
  if (/(daughter|बेटी|डॉटर|beti)/i.test(text)) return { hi: "आपकी बेटी", en: "your daughter" };
  const m = text.match(/(\S+)\s+(?:ko|को)\s/i);
  if (m && !NOT_PLACE.has(m[1].toLowerCase())) return { hi: m[1], en: m[1] };
  return { hi: "आपके कॉन्टैक्ट", en: "your contact" };
}

function callTasks(text) {
  // "Kal last call kisko kiya tha?" / "Whom did I call yesterday?" -> read the call history
  const CALL_WORD = /(call|कॉल|phone|फोन|फ़ोन)/i;
  const HISTORY_WORD = /(last|लास्ट|आख़िरी|आखिरी|yesterday|यस्टरडे|recent|रीसेंट|missed|मिस्ड|who|whom|व्हू|व्होम|हू\s|did|डिड|किसको|किसने|kisko|kisne|कल|kal\s|history|हिस्ट्री)/i;
  if (CALL_WORD.test(text) && HISTORY_WORD.test(text) && !/(laga|लगा|karo|करो|kar do|कर दो|my son|माय सन|daughter|डॉटर)/i.test(text)) {
    return {
      title: { hi: "कॉल हिस्ट्री देखना", en: "Check call history" }, app: "Phone", icon: "📞", money: 0,
      steps: [
        { hi: "फ़ोन ऐप खोल रहा हूँ", en: "Opening the Phone app" },
        { hi: "Recent कॉल्स देख रहा हूँ", en: "Opening recent calls" },
        { hi: "कल की कॉल्स पढ़ रहा हूँ", en: "Reading yesterday's calls" }
      ],
      done: { hi: "कल आपकी आख़िरी कॉल पिंकी को थी, शाम 7 बजकर 42 मिनट पर, 6 मिनट बात हुई।", en: "Your last call yesterday was to Pinky at 7:42 pm, for 6 minutes." }
    };
  }
  // "Call my son" / "Beti ko phone lagao" / "Pinky ko call karo"
  if (!/(video|वीडियो|विडियो)/i.test(text) && /(call|कॉल|फोन लगा|फ़ोन लगा|phone laga|फोन करो|फ़ोन करो|phone karo|baat kara|बात करा)/i.test(text)) {
    const who = whoToCall(text);
    return {
      title: { hi: `${who.hi} को कॉल`, en: `Call ${who.en}` }, app: "Phone", icon: "📞", money: 0,
      steps: [
        { hi: "फ़ोन ऐप खोल रहा हूँ", en: "Opening the Phone app" },
        { hi: `कॉन्टैक्ट्स में ${who.hi} को ढूँढ रहा हूँ`, en: `Finding ${who.en} in contacts` },
        { hi: "कॉल बटन दबा रहा हूँ", en: "Tapping the call button" }
      ],
      done: { hi: `${who.hi} को कॉल लग रही है, फ़ोन कान पर लगाइए।`, en: `Calling ${who.en} now. Hold the phone to your ear.` }
    };
  }
  return null;
}

function cleanPlace(s) {
  return s
    .replace(/[.,!?।]/g, " ")
    .split(/\s+/)
    .filter((w) => w && !NOT_PLACE.has(w.toLowerCase()))
    .join(" ")
    .trim();
}

function findDestination(text) {
  const t = " " + text + " ";
  const patterns = [
    /\s(?:to|for)\s+(.+?)(?:\s+(?:please|now|abhi)\b|$)/i,          // "book a cab to Apollo Hospital"
    /\s(.+?)\s+(?:ke liye|के लिए)\s/i,                              // "hospital ke liye ola book karo"
    /\s(.+?)\s+(?:jana hai|jaana hai|जाना है)\s/i,                   // "station jaana hai"
    /\s(.+?)\s+(?:tak|तक)\s/i,                                       // "airport tak"
  ];
  for (const p of patterns) {
    const m = t.match(p);
    if (m && m[1]) {
      const place = cleanPlace(m[1]);
      if (place && place.length > 1) return place;
    }
  }
  // Fallback: whatever is left after removing ride/booking words, e.g. "अस्पताल की ओला बुक करो" -> "अस्पताल"
  const rest = cleanPlace(text);
  if (rest && rest.split(" ").length <= 4) return rest;
  return null;
}

function ruleUnderstand(text) {
  const t = text.toLowerCase();
  if (SCAM_WORDS.some((w) => t.includes(w))) return { intent: "scam" };
  if (RIDE_WORDS.some((w) => t.includes(w)) || /(jana hai|jaana hai|जाना है)/i.test(t)) {
    return { intent: "book_ride", destination: findDestination(text) };
  }
  const call = callTasks(text);
  if (call) return { intent: "task", task: call };
  const r = RECIPES.find((r) => r.match.test(text));
  // "X book karo" with no other match is almost always a ride
  if (!r && /(book|बुक)/i.test(t)) return { intent: "book_ride", destination: findDestination(text) };
  if (r) {
    return {
      intent: "task",
      task: { title: r.title, app: r.app, icon: r.icon, money: r.money || 0, steps: r.steps, done: r.done }
    };
  }
  return { intent: "unknown" };
}

// ---------- Gemini helpers (optional) ----------
async function gemini(prompt) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { responseMimeType: "application/json", temperature: 0 }
    })
  });
  if (!res.ok) throw new Error("Gemini error " + res.status);
  const data = await res.json();
  return JSON.parse(data?.candidates?.[0]?.content?.parts?.[0]?.text || "{}");
}

// The AI planner: turns ANY phone request into steps KarDo can do on the phone.
async function llmUnderstand(text, lang) {
  const langName = LANG_NAMES[lang] || "Hindi";
  const prompt = `You are KarDo, an assistant that operates an Android phone for Indian parents who are not comfortable with smartphones.
The parent spoke this request (it may be Hindi, English, Hinglish or ${langName}, in any script): ${JSON.stringify(text)}

Return ONLY JSON in this shape:
{
  "intent": "book_ride" | "scam" | "task" | "unknown",
  "destination": string or null,
  "task": {
    "title": {"local": string, "en": string},
    "app": string,              // the phone app used, e.g. "WhatsApp", "Settings", "Chrome", "PhonePe"
    "icon": string,             // one emoji for that app
    "money": number,            // rupees that will be paid, 0 if no payment
    "steps": [{"local": string, "en": string}],   // 3 to 5 short steps, each starting with what KarDo is doing now
    "done": {"local": string, "en": string}       // one short friendly sentence saying it is done
  } or null
}
Rules:
- "scam" if the request means sharing an OTP, PIN, CVV, password, installing AnyDesk/TeamViewer, screen sharing, or opening an unknown link for someone.
- "book_ride" for a cab/Ola/Uber/auto. Put the destination as spoken, or null if missing.
- "task" for any other thing that can be done on a phone (downloading a file, sending a photo, calls, payments, settings, apps, etc.).
- "unknown" only if it cannot be done on a phone at all.
- "local" text must be in ${langName}, simple and polite, like a helpful grandchild talking to an elder. "en" is English.`;
  const p = await gemini(prompt);
  if (!["book_ride", "scam", "task", "unknown"].includes(p.intent)) throw new Error("bad intent");
  if (p.intent === "task") {
    const t = p.task || {};
    const loc = (o) => ({ local: o?.local || o?.en || "", en: o?.en || o?.local || "" });
    return {
      intent: "task",
      task: {
        title: loc(t.title), app: t.app || "Phone", icon: t.icon || "📱", money: Number(t.money) || 0,
        steps: (t.steps || []).slice(0, 6).map(loc), done: loc(t.done)
      }
    };
  }
  return { intent: p.intent, destination: p.destination || null };
}

// ---------- API ----------
app.get("/api/status", (req, res) => {
  res.json({
    ok: true,
    ai: !!GEMINI_API_KEY,
    llm: GEMINI_API_KEY ? "Gemini AI planner (any task, any Indian language)" : "key not set (built-in Hindi/English/Hinglish rules)",
    parentName: PARENT_NAME
  });
});

app.post("/api/understand", async (req, res) => {
  const text = String(req.body?.text || "").trim();
  const lang = String(req.body?.lang || "hi");
  if (!text) return res.status(400).json({ error: "no text" });
  let result;
  let engine = "rules";
  // Built-in rules first for Hindi/English (fast, free). AI for everything else.
  if (lang === "hi" || lang === "en") {
    const r = ruleUnderstand(text);
    if (r.intent !== "unknown") result = r;
  }
  if (!result && GEMINI_API_KEY) {
    try { result = await llmUnderstand(text, lang); engine = "gemini"; }
    catch (e) { console.warn("AI failed, falling back to rules:", e.message); }
  }
  if (!result) result = ruleUnderstand(text);

  if (result.intent === "scam") {
    addEvent("alert", `🚨 ${PARENT_NAME} was asked for something risky: "${text}". KarDo refused. Please call ${PARENT_NAME} now.`);
  } else if (result.intent === "unknown") {
    addEvent("help", `🙋 ${PARENT_NAME} needs help: "${text}". KarDo couldn't do this yet${GEMINI_API_KEY ? "" : " (AI key not set)"}.`);
  }
  res.json({ ...result, engine, heard: text, aiKey: !!GEMINI_API_KEY });
});

// Translate KarDo's fixed sentences into another Indian language (needs the AI key).
app.post("/api/translate", async (req, res) => {
  const lang = String(req.body?.lang || "");
  const phrases = req.body?.phrases || {};
  if (!GEMINI_API_KEY) return res.status(400).json({ error: "key not set" });
  try {
    const out = await gemini(`Translate each value of this JSON into simple, polite, spoken ${LANG_NAMES[lang] || lang} (as a grandchild would speak to an elder). Keep the keys and keep placeholders like {dest} and {amount} unchanged. Return ONLY JSON.\n${JSON.stringify(phrases)}`);
    res.json(out);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

app.post("/api/events", (req, res) => {
  const { type, message } = req.body || {};
  if (!message) return res.status(400).json({ error: "no message" });
  res.json(addEvent(type || "info", String(message)));
});

app.get("/api/events", (req, res) => res.json(events));

if (require.main === module) app.listen(PORT, () => {
  console.log(`KarDo running on http://localhost:${PORT}`);
  console.log(`Parent app:  http://localhost:${PORT}/`);
  console.log(`Family view: http://localhost:${PORT}/family.html`);
  console.log(`Understanding: ${GEMINI_API_KEY ? "Gemini (" + GEMINI_MODEL + ")" : "built-in rules (GEMINI_API_KEY not set)"}`);
});

module.exports = { ruleUnderstand };
