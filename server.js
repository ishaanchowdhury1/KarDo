// KarDo server: serves the app, understands spoken requests, and keeps the family activity feed.
const express = require("express");
const path = require("path");

const app = express();
app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

const PORT = process.env.PORT || 3000;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || "";
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const PARENT_NAME = process.env.PARENT_NAME || "Papa";

// ---------- Family activity feed (in memory) ----------
const events = [];
function addEvent(type, message) {
  const ev = { id: Date.now() + Math.random(), type, message, time: new Date().toISOString() };
  events.unshift(ev);
  if (events.length > 50) events.pop();
  return ev;
}

// ---------- Rule-based understanding (works with no API key) ----------
const SCAM_WORDS = [
  "otp", "ओटीपी", "anydesk", "एनीडेस्क", "teamviewer", "screen share", "स्क्रीन शेयर",
  "pin bata", "पिन बता", "cvv", "सीवीवी", "link khol", "लिंक खोल", "kyc", "केवाईसी"
];
const RIDE_WORDS = [
  "ola", "ओला", "uber", "उबर", "cab", "कैब", "taxi", "टैक्सी", "gaadi", "gadi", "गाड़ी", "गाडी",
  "auto", "ऑटो", "rapido", "रैपिडो", "ride", "राइड"
];

function cleanPlace(s) {
  return s
    .replace(/\b(please|plz|ek|one|a)\b/gi, "")
    .replace(/(ओला|उबर|कैब|टैक्सी|गाड़ी|गाडी|ऑटो|बुक|करो|कर दो|करना|मुझे|मेरे|मेरी|लिए|एक)/g, "")
    .replace(/\b(ola|uber|cab|taxi|gaadi|gadi|auto|book|karo|kar do|karna|mujhe|ride)\b/gi, "")
    .replace(/[.,!?।]/g, "")
    .replace(/\s+/g, " ")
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
  return null;
}

function ruleUnderstand(text) {
  const t = text.toLowerCase();
  if (SCAM_WORDS.some((w) => t.includes(w))) return { intent: "scam" };
  if (RIDE_WORDS.some((w) => t.includes(w))) return { intent: "book_ride", destination: findDestination(text) };
  // A bare place with "jana hai" also means a ride
  if (/(jana hai|jaana hai|जाना है)/i.test(t)) return { intent: "book_ride", destination: findDestination(text) };
  return { intent: "unknown" };
}

// ---------- Optional smarter understanding with Gemini ----------
async function llmUnderstand(text) {
  const prompt = `You are KarDo, a phone assistant for Indian parents. Classify the user's spoken request (Hindi, English or Hinglish, may be in Devanagari).
Return ONLY JSON: {"intent": "book_ride" | "scam" | "unknown", "destination": string or null}.
- "scam" if they want to share an OTP, PIN, CVV, install AnyDesk/TeamViewer, share screen, or open an unknown link for someone.
- "book_ride" if they want a cab/Ola/Uber/auto. Put the destination exactly as spoken, or null if missing.
Request: ${JSON.stringify(text)}`;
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
  const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || "{}";
  const parsed = JSON.parse(raw);
  if (!["book_ride", "scam", "unknown"].includes(parsed.intent)) throw new Error("bad intent");
  return { intent: parsed.intent, destination: parsed.destination || null };
}

// ---------- API ----------
app.get("/api/status", (req, res) => {
  res.json({ ok: true, llm: GEMINI_API_KEY ? "gemini" : "key not set (using built-in rules)", parentName: PARENT_NAME });
});

app.post("/api/understand", async (req, res) => {
  const text = String(req.body?.text || "").trim();
  if (!text) return res.status(400).json({ error: "no text" });
  let result;
  let engine = "rules";
  if (GEMINI_API_KEY) {
    try {
      result = await llmUnderstand(text);
      engine = "gemini";
    } catch (e) {
      console.warn("LLM failed, falling back to rules:", e.message);
    }
  }
  if (!result) result = ruleUnderstand(text);

  if (result.intent === "scam") {
    addEvent("alert", `🚨 ${PARENT_NAME} was asked for something risky: "${text}". KarDo refused. Please call ${PARENT_NAME} now.`);
  } else if (result.intent === "unknown") {
    addEvent("help", `🙋 ${PARENT_NAME} needs help: "${text}". KarDo couldn't do this yet.`);
  }
  res.json({ ...result, engine, heard: text });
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
