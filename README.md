# 🧡 KarDo – *Bolo, aur ho gaya.*

**A voice-first assistant that uses the phone for Indian parents.**
Parents speak in Hindi, English, Hinglish (or their own language), and KarDo does the task on the phone step by step, saying out loud what it is doing, while their son or daughter sees everything live.

> Theme: **Everyday access for all** · India Runs on Voice (Scaler × Wispr Flow)

---

## 😩 The problem
Millions of middle-class parents own smartphones but can't use them comfortably. Booking an Ola, paying the electricity bill, downloading a file or sending a photo all turn into a call: **"Beta, yeh kar do."**
Children get interrupted at work, parents feel dependent, and when nobody is around they ask strangers, which is exactly where scams happen.

## 💡 The solution
The parent taps one big button and speaks:

> 🗣️ "Hospital ke liye Ola book kar do"

KarDo understands, asks follow-ups by voice ("कहाँ जाना है?"), **opens the app, taps through each step, and narrates in Hindi**, then confirms ("बुक कर दूँ?") and tells the family.

| What the parent says | What KarDo does |
|---|---|
| "Hospital ke liye Ola book kar do" | Opens Ola → enters address → picks Mini → asks to confirm → books → alerts family |
| "Yeh file download kar do" | Opens WhatsApp → finds the file → downloads → saves to Downloads |
| "Bijli ka bill bhar do" | Fetches the bill → asks "भर दूँ?" → alerts family → **parent types their own UPI PIN** |
| "Pinky ko photo bhej do" / "Video call karo" / "Recharge karo" / "Bhajan laga do" / "Font bada kar do" | Does it step by step in the right app |
| "Usko OTP bata du?" | 🛑 **Refuses**, explains it's a scam, **alerts the children instantly** |
| Anything else (with AI key) | The AI planner turns *any* phone request into steps, in 10 Indian languages |

### 🔐 Safety by design
- **Money:** KarDo never sees or types the UPI PIN; the parent always enters it. Every payment is announced to the family first.
- **Scam guard:** OTP, PIN, CVV, AnyDesk, screen-share or "open this link" requests are blocked, and family is alerted.
- **Fallback:** If KarDo can't do something, it tells the family, so the parent is never stuck.

---

## 🚀 Run it (no keys needed)

```bash
git clone https://github.com/ishaanchowdhury1/KarDo.git
cd KarDo
docker compose up --build
```

Then open in **Google Chrome** (needed for browser speech recognition):
- 👵 Parent app: **http://localhost:3000**
- 👨‍👩‍👧 Family view: **http://localhost:3000/family.html** (open in a second window)

Allow the microphone, tap 🎤 and speak. If there's no mic, use the "Type to test" box.

**Live demo:** https://kardo-nzkf.onrender.com (Family view: https://kardo-nzkf.onrender.com/family.html). Free hosting, so the first load may take ~50 seconds.

### Environment variables (all optional)
Copy `.env.example` to `.env` to enable them. Without them, the app runs fully on built-in Hindi/English/Hinglish rules and shows "key not set" for AI-only features.

| Variable | What it does |
|---|---|
| `GEMINI_API_KEY` | Enables the AI planner (any task) and other Indian languages |
| `GEMINI_MODEL` | Gemini model name (default `gemini-2.5-flash`) |
| `PARENT_NAME` | Name used in family alerts (default `Papa`) |

---

## 🏗️ How it works

```
🎤 Parent speaks (Hindi / English / Hinglish / 8 more languages)
      │  Browser Web Speech API (speech → text, free, no key)
      ▼
🧠 Understanding  (server.js)
      │  1. Built-in rules: Hinglish + Devanagari keywords, ride destination extraction, scam detection
      │  2. Optional Gemini AI planner: any request → {app, steps, payment?}
      ▼
📱 Action on the phone (prototype: animated phone simulation)
      │  Opens app → taps → types → asks "हाँ/नहीं" by voice → finishes
      ▼
🔊 Speaks every step back (browser speech synthesis, Hindi voice)
      ▼
👨‍👩‍👧 Family view: live feed of actions, payment approvals and scam alerts
```

**Stack:** Node.js + Express · plain HTML/JS · Web Speech API (STT + TTS) · optional Google Gemini · Docker Compose.

## 🧪 Prototype scope (honest)
- ✅ Works end to end by voice: understanding, follow-up questions, yes/no confirmation, narration, family alerts, scam guard.
- 📱 The phone and apps (Ola, WhatsApp, UPI, etc.) are **simulated on screen** to show the flow.
- 🔜 **The production app** is an Android app that uses the **Accessibility Service** to tap and type inside real apps, with the same voice → plan → act → confirm → notify loop.
- Speech recognition uses Chrome's built-in engine; production would use an Indian-language speech model (e.g. Sarvam / Bhashini) for better accents and offline use.

## 🗺️ Roadmap
1. Android app with Accessibility Service (real taps in real apps)
2. Real WhatsApp/SMS alerts to the family instead of the web feed
3. Automatic language detection and better regional accents
4. More ready-made flows: train tickets, doctor appointments, gas booking, pension, DigiLocker

---

Made with ❤️ by **Ishaan Chowdhury**, a younger son who is tired of being the family's tech support.
