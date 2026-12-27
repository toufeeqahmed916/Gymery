# Gymery test checklist

Part A is for now, on your computer. Part B is for a real phone, after the app is online (step 8).

**Before you start**

- Run `npm run dev`, open http://localhost:5173 and sign in to **Test Fitness Lahore**.
- Use only your own two numbers for test members. WhatsApp buttons open a real chat.
- Start every test name with "Test" so you can find them later.
- Card links open only on this computer for now. On a phone they work after step 8.
- If something is wrong: write the number (for example A7), what you saw, and take a screenshot.

## Part A: now, on your computer

### Members and fees

- [ ] **A1. Add a member.** Home → **Add member**. Name "Test Checklist", your number, plan **Monthly**, payment **2000**, then **Save member**.
      Expect: "Member added", receipt numbers, and **Rs 2,500 still due** (3,500 fee + 1,000 admission − 2,000).
- [ ] **A2. Welcome message.** Tap **Send welcome + member card**.
      Expect: WhatsApp opens with the name, gym name and card link filled in. No words left in { } brackets.
- [ ] **A3. Collect the rest.** Open the member → **Collect fee** → 2500 → JazzCash → attach any picture → **Save fee**.
      Expect: "Fee saved", a new receipt number, dues now Rs 0.
- [ ] **A4. Send the receipt.** Tap **Send receipt on WhatsApp**.
      Expect: the receipt picture downloads or shares, and the chat opens with the same amount and receipt number.
- [ ] **A5. See the picture again.** More → **Payments** → tap that payment.
      Expect: your picture opens.
- [ ] **A6. Void a payment.** In the same window tap **Void payment** and give a reason.
      Expect: it stays in the list with a line through it, the month total goes down, and Rs 2,500 is due again.
- [ ] **A7. Freeze.** On the profile tap **Freeze**, today to 3 days from now.
      Expect: status Frozen and a later end date. Tap **Unfreeze**: unused days come off again.
- [ ] **A8. Renew.** Tap **Renew**.
      Expect: the new plan starts the day after the current one ends, and the fee is added to dues.
- [ ] **A8b. Late member.** Add a member whose monthly plan started 35 days ago, no payment dues left. Check them in.
      Expect: red "Fee not paid". Tap **Will pay later**, pick a day, **Save and check in**: they are in, with "Will pay on …".
- [ ] **A8c. Pay late.** Collect the fee for that member.
      Expect: **Continue from** the old date is already chosen, and the new end date is one month after the old one.
- [ ] **A9. Edit.** Tap **Edit**, add a photo and change the goal, then **Save**.
      Expect: the photo shows in the members list.

### Check-in (uses your webcam)

- [ ] **A10. Scan.** On the profile tap **QR card** → **Save image**, and send that picture to your phone. Home → **Check-in**, allow the camera, hold the phone in front of it.
      Expect: green "Checked in" with name, time and streak.
- [ ] **A11. Scan again.** Expect: "Already checked in today", not counted twice.
- [ ] **A12. Phone digits.** Use the **Phone digits** tab and type the last 4 digits.
      Expect: the member appears in the list.

### Messages and leads

- [ ] **A13. Messages.** More → **Messages** → send one → look under **Done**. Use **Skip** on another.
      Expect: the count goes up. The list can be empty: new reminders are made at 7:00 every morning.
- [ ] **A14. Lead.** More → **Leads** → **Add lead** → **Start trial** → **Convert to member**.
      Expect: name and phone are already filled in, and the lead moves to **Joined**.

### Money, trainers and extras

- [ ] **A15. Expense.** Add an expense of 5,000 for Electricity.
      Expect: profit on the Expenses page and in **Insights** goes down by 5,000.
- [ ] **A16. Add-on.** Plans → **Add-ons** → **New add-on** "Test Locker", 500. Then sell it from the member's profile.
      Expect: Rs 500 more in dues. **Remove** takes it off again.
- [ ] **A17. Personal training.** Add a trainer with 20% commission and a PT package. Sell it, then tap **Mark session**.
      Expect: one session less, and the commission shows on the Trainers page once the package is paid.
- [ ] **A18. Workout, diet, measurements.** Add one of each, with a progress photo.
      Expect: the plans show on the member card. The progress photo does **not**.
- [ ] **A19. Excel files.** Export from **Payments**, **Insights** and **Settings**.
      Expect: all three open in Excel with the right numbers.

### Card, language, no internet

- [ ] **A20. Member card.** Profile → **Copy member card link**, open it in a private window.
      Expect: it opens without signing in. No phone number, CNIC or health notes.
- [ ] **A21. New link.** Tap **New card link**, then reload the old one.
      Expect: "This link is not working".
- [ ] **A22. Urdu.** Switch to اردو and use the app for 5 minutes.
      Expect: everything reads naturally. **Write down any wording that sounds odd. You are the best judge of this.**
- [ ] **A23. No internet.** Open Members once, turn Wi-Fi off, then do one check-in and one fee.
      Expect: "Offline · 2 items will sync". Turn Wi-Fi on: both save by themselves, only once.

### Founder panel

- [ ] **A24. Add client and approve.** Sign in as admin → **Add client**. Use an email you own and your own number, choose the months or One-time and the amount → **Save client** → **Approve**.
  - Expect: it waits under Requests with no login; Approve shows the email and temporary password once, and the gym page shows your price and the payment.
- [ ] **A25. First sign-in.** Sign in as that new owner in a private window.
  - Expect: new password → Payments and reminders page → dashboard. Sign out and in again: straight to the dashboard.
- [ ] **A25b. Import.** Members → Excel button → **Download sample file** → fill 3 rows → import.
  - Expect: the 3 members are in the list; importing the same file again skips them.
- [ ] **A26. Suspend.** Suspend the **new** gym, then reload the new gym in the private window (never suspend a real gym for a test).
      Expect: a banner, and nothing can be added or changed. Then **Reactivate gym**.
- [ ] **A27. Forgot password.** On the sign-in page tap **Forgot?** with an email you own.
      Expect: an email arrives and its link lets you choose a new password.

## Part B: on a real phone, after step 8

- [ ] **B1. Install.** Open the site in Chrome → menu → **Add to Home screen**. It opens full screen with the plum icon.
- [ ] **B2. Camera.** Check-in scans a member's QR from another phone, also in weak light.
- [ ] **B3. WhatsApp.** Welcome, receipt and reminder open the WhatsApp **app**. The receipt picture can be shared into the chat.
- [ ] **B4. Card link.** Tap the card link inside WhatsApp on a second phone. It opens without signing in.
- [ ] **B5. Airplane mode.** Close the app, turn airplane mode on, open it again. Your last data shows and a check-in is kept.
- [ ] **B6. Speed.** On a cheap Android with mobile data, Home shows within about 3 seconds.
- [ ] **B7. A full day.** Use it for one real day beside the paper register. At night both totals match.
