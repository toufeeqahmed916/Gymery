<div align="center">

<a href="https://gymery.vercel.app">
  <img src="docs/readme/banner.svg" width="100%" alt="Gymery: your gym's fees, members and growth on one phone" />
</a>

<br/><br/>

<a href="https://gymery.vercel.app">
  <img src="https://readme-typing-svg.demolab.com/?font=Bricolage+Grotesque&weight=700&size=26&duration=2600&pause=900&color=B077BA&center=true&vCenter=true&width=640&lines=Know+who+owes+you+today;QR+check-in+in+one+second;Receipts+on+WhatsApp%2C+not+on+paper;Catch+members+before+they+quit;Your+gym.+Your+logo.+Your+app." alt="Know who owes you today. QR check-in. Receipts on WhatsApp." />
</a>

<br/>

[![Open the live app](https://img.shields.io/badge/OPEN_LIVE_APP-6E2A7B?style=for-the-badge&logo=vercel&logoColor=white&labelColor=35063E)](https://gymery.vercel.app)
[![Need yours? DM me](https://img.shields.io/badge/NEED_YOURS%3F_DM_ME-25D366?style=for-the-badge&logo=whatsapp&logoColor=white)](https://wa.me/923243633449?text=Assalam%20o%20Alaikum%2C%20I%20want%20Gymery%20for%20my%20gym%3A%20)

![English and Urdu](https://img.shields.io/badge/English_%C2%B7_%D8%A7%D8%B1%D8%AF%D9%88-B077BA?style=flat-square)
![Works offline](https://img.shields.io/badge/works-offline-6E2A7B?style=flat-square)
![Installable app](https://img.shields.io/badge/installable-PWA-440C51?style=flat-square)
![Made for Pakistan](https://img.shields.io/badge/made_for-Pakistan-35063E?style=flat-square)

</div>

---

## 💡 The problem

The fee register is on paper. Ali says he paid, the page says he didn't. Three members stopped coming last month and nobody noticed.

**Gymery puts the whole gym on the owner's phone: who paid, who is late, who came today, and who is about to quit.**

<img src="docs/readme/screens-1.webp" width="100%" alt="Home with this month's collection, a member checked in, and the member's own card with a QR code" />

## ✨ Features

| | |
|---|---|
| 💰 **Fees** | Cash, JazzCash, Easypaisa, bank or Raast. Part payments and numbered receipts |
| 📅 **Fair fee dates** | Pays late? The date stays the same. "I'll pay on the 1st"? Save it and let them train |
| 📷 **QR check-in** | Scan the member's QR, or type the last 4 digits of their phone |
| 💬 **WhatsApp reminders** | The message is ready every morning in English or Urdu. You tap send |
| 🪪 **Member card** | Every member gets a private link with their QR, plan and receipts. Nothing to install |
| 🚪 **Leads and trials** | Walk-ins and calls, followed up until they join |
| 🏋️ **Personal training** | Packages, sessions, trainer commission, workout and diet plans |
| 📊 **Monthly hisaab** | Income, expenses and profit, with Excel export |
| 🎨 **Your brand** | Your gym's name and logo on the app, receipts and cards |
| 📴 **No internet? Fine** | Check-ins and fees are saved on the phone and sent later |

<img src="docs/readme/screens-2.webp" width="100%" alt="Members list, Insights with charts, and the home screen in Urdu" />

## ⚡ How it works

```mermaid
flowchart LR
    A[➕ Add member] --> B[💬 Card link on WhatsApp]
    B --> C[📷 Scan QR at the desk]
    C --> D[🔔 Reminder before the fee date]
    D --> E[💰 Collect the fee]
    E --> F[🧾 Receipt on WhatsApp]
    F --> C
    classDef plum fill:#35063E,stroke:#B077BA,color:#ffffff
    class A,B,C,D,E,F plum
```

## 🛠️ Built with

<div align="center">

<img src="https://skillicons.dev/icons?i=react,ts,vite,tailwind,supabase,postgres,vercel" alt="React, TypeScript, Vite, Tailwind, Supabase, PostgreSQL, Vercel" />

</div>

- 🔒 **Private by design:** the database itself keeps every gym's data separate
- 🚫 **No public sign-up:** every gym is set up personally
- ✅ **Tested:** automated unit, database and security tests

<details>
<summary><b>👨‍💻 Run it locally</b></summary>

<br/>

```bash
npm install
cp .env.example .env.local   # fill in your own values
npm run dev                  # http://localhost:5173
```

Checks: `npm run lint` · `npm run typecheck` · `npm test` · `npm run build`

Docs: [Spec](CLAUDE.md) · [Supabase setup](docs/SUPABASE.md) · [Roadmap](docs/ROADMAP.md) · [Test checklist](docs/TEST-CHECKLIST.md)

</details>

---

<div align="center">

## 🌐 See it live

### [👉 gymery.vercel.app 👈](https://gymery.vercel.app)

## 💬 Need yours?

**Your gym. Your logo. Your own app.**

Send me a message and I'll set it up for you.

[![DM on WhatsApp](https://img.shields.io/badge/DM_ON_WHATSAPP-25D366?style=for-the-badge&logo=whatsapp&logoColor=white)](https://wa.me/923243633449?text=Assalam%20o%20Alaikum%2C%20I%20want%20Gymery%20for%20my%20gym%3A%20)
[![Follow on GitHub](https://img.shields.io/badge/FOLLOW_ON_GITHUB-35063E?style=for-the-badge&logo=github&logoColor=white)](https://github.com/toufeeqahmed916)

📞 **0324 3633449**

<sub>© 2026 Gymery. All rights reserved. Screens show sample data.</sub>

<img src="docs/readme/footer.svg" width="100%" alt="" />

</div>
