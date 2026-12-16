# Figma inventory: LONI-APP, page "moodboard" (node 2:328)

Read from the browser pane (the Figma connector account has no access). One entry per frame: what it shows, copy, actions.
Sections on the page: Entry & Onboarding; Flow for Pregnant woman (+ BOARD - PREGNANCY SETUP, TRACKING, RECOVERY FLOW,
NOTIFICATION, PREMIUM Pregnant Mother PAGES, TALK TO NURSE, My Community, LONI SUBSCRIPTION, AI CHAT (EXISTING USER),
LONI-AI FLOW, Profile); Flow for Postpartum woman (+ TALK TO NURSE, My Community, LONI SUBSCRIPTION, AI CHAT, LONI-AI FLOW,
Profile); Flow for (Just a girl) (+ same set); partner; Nurse. Rider/driver: out of MVP.

## partner (section 1532:49087) — lives in the MOBILE app (user_type=partner)
Entry: Welcome "Partner Login →" → Log In. Invite link → Create Account. All frames 430x932.
- SCREEN 1 — Welcome (MOTHER) 1532:48912: shared welcome, bottom "Partner Login →".
- Log In 1532:48047: "Log In / Log in to your LONI Server account." (design copy; use LONI account) Email "Sarahchen@example.com",
  Password "Min. 8 characters" + eye, "Forgot Password?" right, Continue, "Don't have an account? Sign Up".
- FLOW 2 — ACCOUNT CREATION 1532:47611 (430x993): "Create Account / Set up your LONI support account to stay connected to {Mother}."
  Full Name "Sarah Chen"; Email (prefilled, disabled) + green note "This is the email {Mother} invited. It can't be changed.";
  Password; Confirm Password "Re-enter password"; checkbox "I agree to the Terms of Service and Privacy Policy" (links pink);
  Continue; "Already have an account? Log in".
- Check Your Email 1532:48014: illustration, "We've sent a verification code to {email}. Please check your inbox."
  button "Enter Code", link "Change email address".
- Verify identity 1532:47986: "Verify Your Identity / Enter the 4-digit code sent to your email." Enter Code = 4 separate boxes,
  "Resend Code" pink, Continue, "Having trouble? Contact Support". (Same frame used for mother password reset: 4 BOXES.)
- Reset Password 1532:48107: email + "Send Reset Code". Create New Password 1532:48078: Password, Confirm Password, Continue,
  "Don't have an account? Sign Up".
- SCREEN 4 — Permissions 1532:48288 (partner, read-only): kicker "She chooses what you can see", "Here's what she's chosen to
  share", "These permissions help us provide the best care and support". Cards Location Access [Shared] "See her shared location
  when available."; Updates [Shared] "Receive the pregnancy updates she's chosen to share." Note "You can view this information,
  but you can't change what's shared." Button "Okay".
- You're connected 1532:48262: smileys, "You're connected", "You're now part of {Mother full name}'s LONI support system.", "Done →".
- partner DASHBOARD 1532:48124 (+ variant 1639:5217): avatar, bell; "Good morning, {first}" / "Stay connected to her journey.";
  card "Her Fetal Development" (heart icon, fetus image, week slider 16W..24W with current knob + next arrow);
  "Her Latest Updates" 2x2 cards: Week 24 "Baby is growing" (pink), Week 22 "Feeling her move" (yellow), Week 20 "Halfway there"
  (teal), Week 18 "The first flutter" (lavender). Bottom pill nav: Home | Profile.
- Pregnancy Status 1532:48931 ("The Baby"): back, edit + calendar icons; "Today, 02 Dec / 2nd Trimester" with prev/next day;
  fetus image with sticky notes "34 Completed Week" and "08 Remaining Week"; "Her Pregnancy Progress  Week 34 of 40" bar 85%;
  stats FETAL AGE 34 Weeks | WEIGHT 8 lb | LENGTH 20.1 in.
- Profile 1532:47857 "Your account": avatar + camera, name, black "Support" pill. "Partner account": Email, Role [PARTNER red pill],
  Email verified [Verified]. "Connection with {Mother}": Status [Connected], Connected since "2 days ago". "What she shares with
  you": Location (lock "Her choice") "See her shared location when available." [✓ ON]; Updates (Her choice) [✓ ON]. Settings >.
  Red info box "These settings are hers / Sharing permissions are managed only in {Mother}'s app. You can't turn them on or off
  here." Bottom nav Home | Profile(active).
- Notifications 1532:47769 "Notification centre": "Recent"; cards "New pregnancy update / Amara shared an update for week 24. /
  about 4 hours ago · 9:02 AM"; "Amara shared her location with you / You can now see her shared location in your support view.";
  "✓ You're all caught up".
- Settings 1532:47659: Notifications: Push notifications [on], Email updates [off], SMS alerts [on]; Account: Change password >;
  About: App version V1. (subtitles mention trips: rewrite for partner)
- Help & Support 1532:47703: "LONI Partner Support / Available 24/7", buttons "Call Support" (amber) + "Email Us".
- Change Password 1532:47735: Current, New, Confirm New Password, "Update Password".

## Nurse (section 1532:47137) — lives in loni-server-app (user_type=nurse). Bottom pill nav: Home | History | Profile.
Onboarding row:
- NURSE welcome page 1518:44066: loni logo; "Support mothers through every urgent moment."; illustration (mother + nurse on
  phone); buttons "Create Account" (pink) + "Sign In" (white); footer "By continuing, you agree to our Terms of … Privacy".
- FLOW 2 — ACCOUNT CREATION 1518:45007 (430x1050): "Create Account / Join LONI Server and start making a difference."
  Full Name, Email, Phone Number "+1 (555) 234 - 5678", Password, Confirm Password, checkbox Terms/Privacy, Continue,
  "Already have an account? Log in".
- Check Your Email 1518:45649 (as partner). Verify identity 1518:45404/45425: single centered field "1234" (nurse variant),
  Resend Code, Continue, "Having trouble? Contact Support".
- FLOW 4 — NURSE PROFILE SETUP 1518:45482 "Complete Your Profile": Gender* (Female ✓ / Male radio cards), Nursing License
  Number* "RN-2024-08742", Years of Experience* (stepper/select "6"), Profile Photo* upload box "Tap to upload photo" (+) with
  uploaded chip "photo.pdf 203 KB", Nursing License* upload (license.pdf), Government ID* upload (id.pdf). Note "Documents must
  be clear, unexpired, and show your full name matching your profile. Verification typically takes 24-48 hours." Continue.
- Review Your Profile 1518:45576: avatar, "Sarah Chen / Nurse"; rows Female/Gender, Phone, Email, License No., Experience
  "3 years"; note "Your profile information will be verified by our team. Make sure everything is correct."; "Submit Profile".
- Verification in Progress 1518:45616: illustration, "Verification in Progress / We're reviewing your information." (animated
  ellipsis: Component 3), button "Check Back Later", "This usually takes 24-48 hours. We'll notify you once your verification
  is complete."
- Approved 1518:45682: badge-check cloud icon, "You're Ready to Support Mothers / Your credentials have been verified. You can
  now receive support calls and help mothers in need." Card: avatar, name, "✓ Verified Nurse", license pill; Experience
  3 years, Status Active (green). "Go To Dashboard".
- Log In 1518:45722 (same as partner), Reset Password 1518:45782, Create New Password 1518:45753.
Dashboard/calls row:
- NURSE DASHBOARD 1518:45806: "✓ Verified Nurse" pill, avatar; "Good Afternoon, / Sarah Chen ☀️"; card "You're Online / You
  will receive support requests while you're online." + pink toggle (Component 4 = toggle on/off). "Incoming Requests  View all >":
  pink card: avatar "Sarah A." "2nd Trimester", "1 min ago", phone icon; buttons "Decline" (white) / "📞 View" (pink).
  "Today at a glance" horizontal cards: Calls Today 12 "+2 from yesterday"; Rating 4.9 "★ Great job" (black card); Total Calls
  284 "All time". "Recent Activity  View all >": rows avatar, name, trimester, "8 mins", "Today/Yesterday", chevron.
- Call History 1518:45987: "Call History", "6 calls", list rows (name, trimester, duration, day, red "Missed" pill when missed).
- Call Details 1518:46093 (completed: green "Call Completed / Support session ended") and 1518:46157 (missed: red "Missed Call /
  You missed this support request"): Caller card (avatar, name, trimester); Date "Friday, June 5, 2026", Time "02:30 PM",
  Duration "12:34".
- Incoming call 1518:46221: blurred dark bg, avatar + "Emily Rodriguez / connecting...", Decline (red) / Accept (green).
- NURSE CALLING MOTHER 1518:46238: "Call Ongoing" pill, mic button, waveform, timer "7:06", big name, trimester pill,
  "End Call" red pill, "This call is confidential and secure".
- TALK TO Mother (call ended) 1518:46284: badge, "Call Completed" pill, "Support session ended successfully."; card name +
  trimester + "Plus" pill (mother's plan); Duration 12:34, Date Jun 7; "Back To Dashboard".
Profile row:
- Profile 1518:46351: card avatar, "Toyosola" (pink), "Nurse • RN-2024-08742"; stats Rating ★4.9 | Calls 342 | Years Exp 6.
  Rows: Edit Profile >, Settings >, Support >; red "Sign Out" row.
- Edit Profile 1518:45056: photo + "Edit Photo", Full Name, Email, Phone Number, Gender* radio, Nursing License Number*,
  Years of Experience*, "Save Changes".
- Settings 1518:45108: Notifications toggles: Incoming Calls "Get notified when a mother requests support", Messages, App
  Updates, Call Sounds "Play ringtone for incoming calls"; Account: Change Password, Privacy Policy, Terms of Service.
- Change Password 1518:45366: "Choose a strong password that you haven't used before. At least 8 characters." Current / New /
  Confirm New, "Update Password".
- Privacy Policy 1518:45175, Terms of Service 1518:45239: long text pages.
- Support 1518:45313: form Your Name, Email Address, Subject (select "Select a topic"), Message "(500 characters remaining)",
  "Send Message". "Other Ways to Reach Us": support@loniserver.com, +1 (800) 555-LONI, "Response within 24 hours".

## Flow for Pregnant woman (1633:4560) — mobile-app, status=pregnant. Bottom nav: Home | Chat | Community | Profile.
- USER HOME 1484:9329 (set-up done): avatar (top-left), bell w/ red dot (top-right). "Hello / Toyosola ☀️ / How are you feeling
  today?". Pink hero card: fetal image, chip "📅 Your baby this week", "Week 34", "Your baby is about the size of a sesame seed.",
  "Due date: 16 Sep 2026", "View Details →" (→ Pregnancy Status). "Today's tip" card: "Hydration matters / Try to drink 8-10 cups
  of water daily…" + floating green "Add Support Partner +" pill (→ invite sheet). "What do you need?" grid: My Journal (lilac,
  book illus.), Recovery Plan (pink, calendar illus.), tall blue "Talk to a Nurse" card (nurse illus., "LONI PLUS" tag).
  Upsell card (yellow gradient): "Try LONI Plus free for 7 days / Unlimited LONI Bot, talk to a nurses, multiple emergency
  contacts." orange "Take A Peek →".
- USER HOME 1641:5422 (set-up NOT done): hero replaced by "📅 Let's set up your pregnancy / Start your pregnancy journey / Share a
  few pregnancy details so we can personalize your care." pink "Set Up My Pregnancy →".
- USER HOME 1484:11628 = "Add Support Partner" bottom sheet over home: smiley illus., "Always Stay Connected! / Invite a partner
  or loved one to stay connected, receive emergency updates, and support your journey with Loni." Partner Email input;
  editable message textarea prefilled "I'm using LONI for pregnancy and recovery support. I'd love for you to join my support
  circle so we can stay connected during important moments 💜"; black "Send Invite"; × close.
- journal 1484:9796 (intro): "My Journal" ×; illustration; "Start documenting your pregnancy journey from [day one!]"; icon row
  (T text, pen, camera, translate, list); black "Get Started".
- Start Journaling 1484:9630 (empty): back, "Journal", book illus., "Start Journaling / Create your personal journal. Tap the
  plus button to get started", pink FAB +.
- Start Journaling 1484:9646 (list): back, pink "+ Add Note"; "My notes"; Search + filter icon; rows: pencil icon, title, date
  "30 jun, 2026", "NEW" pill on newest, "Open" chip.
- Start Journaling 1484:9705 (editor): back, green "✓ Save"; title "Work", date "Tue, 22 Oct 24"; rich text body; dark "Text
  format" sheet: colour swatches (default/white/blue/teal/yellow/orange), font family "Nunito", weight "Medium", size "16",
  alignment left/center/right/justify.
- Pregnancy Status 1484:10250 "Your Baby": back, edit + calendar icons; "Today, 02 Dec / 2nd Trimester" with prev/next day
  arrows; fetal image with "34 Completed Week" & "08 Remaining Week" bubbles; "Your Pregnancy Progress  Week 34 of 40" bar
  (85%); FETAL AGE 34 Weeks | WEIGHT 8 lb | LENGTH 20.1 in. "Quick Actions": Readiness checklist "Get ready for your baby's
  arrival" (LONI PLUS tag), Know your warning signs "Signs to watch for and what to do" (LONI PLUS). Black card "Any other
  thing you'll like to share with LONI?" white "✦ Start a conversation" (→ AI chat). Green "😊 I've given birth"; outline
  "Something else has happened".
- Pregnancy Status 1484:10384 (after "I've given birth"): mother+baby photo, 🎉, "Congratulations! 🎉 / You've completed your
  pregnancy journey and welcomed your baby!"; card "Pregnancy Journey / All 3 trimesters completed ✓ Completed"; "What's Next?
  Now it's time to focus on you, your recovery and your newborn with our postpartum care support."; pink "Begin Your Postpartum
  Journey →" (switch status to newMom); red underlined "I haven't given birth yet" (undo).
- Modal 1484:12164 "Add your hospitals / We'll use your primary hospital during an emergency." Add Now / Cancel.
- Modal 1484:12185 "Add manually": Hospital name, Address, "Add Hospital".
- Verification 1611:6593 (sheet) "Edit your due date range / LONI counts from the earliest date so reminders and warnings come
  early." Earliest due date "12 Sep 2026" 📅, Latest due date "15 Sep 2026" 📅, "Continue".

## BOARD — PREGNANCY SETUP / TRACKING (1633:4559) — mobile-app, reached from Home "Set Up My Pregnancy" / All-set "Pregnancy Set-up"
- Pregnancy setup 1575:4919: full-bleed illustration (mother + tiny doctors), back. Bottom card "Set up your pregnancy / Did your
  doctor give you a due date?" three rows w/ icon + chevron: "Yes, a single date", "Yes, a date range", "No, or I'm not sure".
- single due date entry 1575:5287 (sheet): "Enter your due date / A single due date is week 40. LONI will work back to show your
  weeks and days." Due date picker "30 Oct 2026", Continue.
- due date range 1575:5515/5902 (sheet): "Enter your due date range / LONI counts from the earliest date so reminders and warnings
  come early. A nurse may narrow the range later" Earliest due date, Latest due date, Continue.
- no due date 1575:5665 (sheet): "No due date yet? / We can still track your pregnancy." radio A "Enter how many weeks pregnant
  I am" + dropdown "14 weeks"; radio B "Use the first day of my last period" + date "10 Mar 2026"; Continue.
  Rules: EDD = LMP + 280d; weeks → EDD = today + (40 − weeks)·7d; range → track from earliest. All sheets have × close + grabber.

## RECOVERY FLOW (1484:14484) — mobile-app "Recovery Plan" (from home card)
- back; "Recovery Plan" (pink) / "Your personalized daily guidance"; black Progress card "0 of 4 completed" + bar; "Today's
  Tasks": checkbox + card (icon tile, title, subtitle): Take prenatal vitamin "With breakfast or lunch"; 15-minute walk "Light
  exercise, listen to your body"; Drink 8 glasses of water "Stay hydrated throughout the day"; Evening relaxation "10 minutes of
  breathing exercises or meditation". Checked = pink filled circle. Progress updates on toggle; resets daily.

## Add your hospitals (1484:11919) — mobile-app (from "Add your hospitals" modal → Add Now)
- back; "Add your hospitals"; search "Search by name or address"; nearby list rows: hospital icon, name (e.g. "St. Luke's
  Maternity Center"), "21 Cedar Ave, Brooklyn, NY · 1.4 mi", + to add (→ ✓ when added); grey "Add Manually" (→ Add manually
  modal); pink "Continue". Uses location for nearby search.

## LONI-AI FLOW (1633:4562) — mobile-app Chat tab
- LONI FLOW 1484:14973…15388 (5 states of one screen): pink→purple gradient; "What's on your mind today? / Tell Loni how you
  feel."; 2x2 glass cards with illustrations: Pregnancy Support ?, Recovery Support ?, Emotional Support ?, Emergency
  Guidance ?; chevron-down hint; "Start Conversation" (disabled translucent until a card is selected → black); "Back to Home".
  Selected card = brighter/white border. Topic seeds the first prompt.
- LONI BOT 1484:15492 "New Chat" (back, ⋯ menu): bot greeting bubble "Hi, I'm Loni. Here to support you through pregnancy,
  recovery, and more." (+copy icon), bot avatar; composer: + (attach), "Type a message", pink mic, pink send.
- LONI BOT 1484:15536: user bubble pink right-aligned "Are these cramps normal?".
- LONI BOT 1484:15582 "Recents" history: back, pink-outline "Clear History 🗑"; rows title + edit (rename) + delete icons.
- Modal 1484:15813 (⋯ menu popover): current chat title highlighted, "Recents" 4 latest, "See All >".

## AI CHAT (EXISTING USER) (1633:4563): New Chat opens with "Hey Toyosola, What are you looking for today?" + the 4 topic
  chips (Pregnancy/Recovery/Emotional/Emergency) inline above the composer; ⋯ popover = recents modal.

## NOTIFICATION (1633:4564): "Notifications / Stay updated on your care and recovery." segmented Recent• | Earlier; rows icon +
  title + body + "2 min ago". Item types: Nurse Call, Recovery Plan Completed/updated/reminder, Support partner connected,
  "You completed today's check-in 💜". (Ride items "Help is on the way"/"Driver arriving"/"Emergency ride" are OUT — no rider.)

## My Community (1633:4565) — mobile-app Community tab
- Feed 1484:16345/16511/16671/16880: "Community / A warm space to share, ask, and encourage one another." black pill "💬 My
  Chats" (top-right); composer row avatar + "What's on your mind?" (→ Share something sheet). Post types: image post (photo,
  author overlay pills, liked-by avatars) with author card + caption; text post (avatar, name, "5 days" ago, body); footer
  💬 count, ♥ count (pink when liked), stacked avatars "+N viewers". Long-press/⋯ → "Report Post" popover (1540:49108/1484:17118).
- Share something 1484:17093 (sheet): "Share Something" ×, textarea "What's on your mind?", "Add an image", pink "Post".
- Report 1484:16108: list of reasons w/ description + chevron: Harmful or dangerous medical advice; Bullying or harassment; Hate
  speech or discrimination; False or misleading information; Scam or fraud; Spam or unwanted promotion; Inappropriate or explicit
  content; Privacy violation; Something else.
- Report detail 1484:16193: reason title, "Tell us why this post concerns you. Our team will review it according to LONI's
  Community Guidelines.", "Add more details (optional)" textarea, "Submit Report".
- LONI Community chats 1484:16223: "Your one-on-one conversations with others in the community." search "Search Chats…",
  filter pills All | Unread; rows avatar, name, last message, time.
- DM thread 1484:16294: header avatar "Amaka Nwosu / Mother • Postpartum (8 weeks)", ⋮ → "Block User"; date chip "Today";
  bubbles (mine pink right / theirs grey left) w/ times; composer +, text, mic, send.

## Flow for Postpartum woman (1634:4571) — mobile-app, status=newMom
- USER HOME (postpartum) 1484:9935: "Hello / Wuraola ☀️"; hero (pink): chip "Your baby this week", "You're in the Postpartum
  Journey", mother+baby photo, chip "📅 Day 14 / Postpartum · 2 Weeks", "View Details →" (→ Postpartum status). "Today's tip:
  Rest and recover / Your body is still healing…". "Your Recovery Progress  Day 14 of 42" bar (33%). Grid: My Journal (lilac),
  Talk to a Nurse (blue, LONI PLUS). Upsell "Try LONI Plus free for 7 days / Unlimited LONI AI and talk to a nurse." Take A Peek.
  (No Recovery Plan tile / no Add Support Partner pill in this frame.)
- Postpartum status 1484:10512 "Postpartum" (edit + calendar icons): "Day 14 Postpartum / Today, 02 Dec" ‹ ›; card "Your Next
  Check-in / Week 6 Check-in / 📅 In 4 weeks · 10 Jan"; baby image w/ "40 Completed Week" & "0 Remaining Week" bubbles;
  TIME SINCE DELIVERY 2 Weeks | RECOVERY STAGE Early Recovery; "Your Recovery Progress Day 14 of 42" bar; "Today's Postpartum
  Check-in" 4 rows (done = pink ✓, else chevron): Physical Recovery "Healing, rest and body changes"; Baby Care "Feeding, sleep
  and daily care"; Emotional Wellbeing "Mood, stress and mental health"; Gentle Return to Routine "Slow steps to your normal
  activities".
- Check-in 1/4 1484:10655 "Your Recovery / Tell us how you're feeling physically after delivery.": overall recovery this week
  (single: Getting better / Feeling great / About the same / Not so well); still experiencing (multi: Pain or discomfort / Heavy
  bleeding / Fatigue / Breast discomfort / Other); able to rest 1–5 scale ("Not well at all"…"Resting very well"); other concerns
  textarea (optional); Continue.
- Check-in 2/4 1484:10758 "Let's check on your baby": feeding (Not feeding well / Formula feeding / Mixed (breast & formula) /
  Breastfeeding); how often (Every 1–2 hours / Every 2–3 hours / Every 3–4 hours / Irregular); sleeping (Sleeping well / Wakes
  often / Having trouble sleeping); overall wellbeing (Doing great / Doing okay / A bit fussy / Not well); concerns textarea.
- Check-in 3/4 1484:10876 "Let's check on your wellbeing / Your mental and emotional health matters…": feeling emotionally (Good /
  A bit overwhelmed / Okay / Not okay); experienced lately (multi: Feeling anxious / Feeling down or sad / Mood swings / Easily
  irritable / Loss of interest / None of these); support system (Very supported / Somewhat supported / Barely supported / Not
  supported); "Would you like to speak with a LONI care professional?" options "Yes, I'd like a call" (+ pink "📞 Talk To A
  Nurse") / "Not now — I'm okay for now"; Continue.
- Check-in 4/4 1484:11008 "Let's check on your daily routine": managing daily activities (Managing well / Finding it difficult /
  Managing with some effort / Not managing); enough rest (Yes, most days / Some days / … / Not at all); routine now (Resting when
  needed / Able to care for my baby / Doing light activities (e.g. short walks) / Managing household tasks / Returning to
  work/study / Other); concerns textarea; "Complete Check-In ✓".
- Check-in Completed 1484:10428: clipboard illus., "Check-in Completed! / Thank you for sharing how you're doing. We've updated
  your postpartum care based on your responses."; "You're Doing Well" card (or flagged state); "Your Check-in Summary" 4 rows w/
  "✓ Checked"; "Next Step for You" card w/ "📞 Talk To A Nurse"; "Back To Postpartum →".
  Safety: answers like Heavy bleeding / Not okay / Not supported / feeding not well should flag & recommend nurse.
- LONI SUBSCRIPTION 1502:25338 "LoniPlus / Extra support when you need it most…": plan card "₦2,850 / monthly", "+ Trial" pill,
  "Cancel anytime • No commitments", "🕒 Trial ends June 2"; Manage: Change Payment Method, Cancel Subscription, Download Invoices.
- 1502:25397 sheet "Cancel Subscription? / Your premium access will continue until the end of your billing period…" black
  "Continue To Cancel" / "Keep Subscription". 1502:25477 sheet "Before you go… / Here is what you will miss without LoniPlus:
  ✓ Unlimited Loni AI conversations ✓ Talk to a nurse (unlimited)" "I Understand, Cancel" / Keep.
- 1502:25587 "Why are you leaving?" reasons: Too expensive / Not using it enough / Found an alternative / Temporary break / Other.
- 1502:25649 "We are sorry to see you go." What happens next: access continues until June 3, 2026; Emergency SOS and basic chat
  stay free; resubscribe anytime; "Confirm Cancellation" / Keep. 1502:25697 "Subscription Cancelled" card "LoniPlus Monthly /
  Ends June 3, 2026", "Reschedule Now" (resubscribe), "Back to home".
- Profile 1502:24882: avatar, name (pink), "Week 6 of recovery"; rows Edit Profile, Postpartum Status (pregnant: Pregnancy
  Status); System Theme, Notification Settings, My Subscription; Account: Change Password, Privacy Policy, Terms of Service;
  red Sign Out. Edit Profile 1513:43325 (photo, Full Name, Email, Phone, Save Changes); Change Password 1513:43356;
  Theme 1502:25015; Notification Settings 1502:25271.

## Flow for (Just a girl) (1634:4580) — mobile-app, status=general|ttc
- Home 1509:33597: "Hello / Precious ☀️ / How are you feeling today?" — NO hero card; Today's tip; "What do you need?" grid =
  My Journal + Talk to a Nurse (LONI PLUS); LONI Plus upsell. Bottom nav same 4 tabs.
- journal 1509:33556 intro copy: "Start your Just a Girl journey and document every [moment!]" (pregnant: "…your pregnancy
  journey from day one!"; postpartum frames reuse the pregnant copy → use "…your postpartum journey"). Empty/list/editor identical.
- Profile/Theme/Notification settings/Subscription/Cancel flow identical to postpartum (no "Pregnancy/Postpartum Status" row).

## PREMIUM Pregnant Mother PAGES (1633:4568) — LONI PLUS gated
- Pregnancy Status 1587:6224 = "Your Baby" (as 1484:10250). Quick Actions open: Readiness checklist (→ Birth readiness),
  Know your warning signs (→ 1599:5982).
- I've given birth 1593:5438 (sheet): baby-feet icon, "I've given birth / This switches your app to postpartum. Are you sure you
  want to continue?" Confirm / Cancel.
- Congratulations 1599:5921: as 1484:10384 but CTAs "Record baby's arrival" (→ birth record) and "View your pregnancy wrapped".
- birth record 1593:5706 "Record your baby's arrival / Tell us when your baby arrived. We only need the actual date and time.":
  radio "Enter date and time of birth" (Date of birth "10 Oct 2026" 📅, Time of birth "2:30 PM" ▾) | radio "It happened some
  time ago" (How long ago? "6 hours ago" ▾); Save → status newMom with birth_date.
- pregnancy risk flags (check-ins) 1575:6016 "Birth readiness / Week 32 - 35 question . Preparation for birth.": "Have you gone
  for your antenatal visit?" (Later / Already done); "Where do you plan to deliver?" text; "Do you know how you'll get to your
  facility?" (Yes / Still thinking); "Mark as done".
- Something else has happened 1599:5852: "You can tell us in your own words what happened. This is private and for your care
  only." textarea, Submit → sensitive response or danger response depending on content.
- sensitive response 1603:6211: pink message "Thank you for sharing this with us. We understand this may be a difficult time.
  You're not alone; we're here to support you, and whenever you're ready, you can speak with one of our nurses." card "Would you
  like to call a LONI nurse? / Initiate a call with a nurse" "📞 Talk to a Nurse".
- danger sign response 1603:6284: ⚠ "Please go to a health facility now. / The information you shared may be a danger sign
  (such as heavy bleeding, severe pain, no baby movement or a self-harm concern)." "📞 Call a LONI nurse".
- know warning signs 1599:5982: rows Contractions "Tight regular pain that comes and goes."; Fluid leaking "A sudden gush or a
  continuous trickle of fluid."; Bleeding "Any vaginal bleeding."; Reduced baby movement "If your baby's movement is less than
  usual."; peach box "If you notice any of these signs, seek care at a health facility or call a LONI nurse. This is not a
  diagnosis."; card "Yes, I'd like a call" + "📞 Talk to a Nurse" + light-pink "✦ AI Chat Bot".
- USER HOME (premium) 1484:12211: adds below grid "… Plan" (Nutrition/Today's care "View Detail") & "Weekly Report" cards.
- Ongoing support 1484:12631 "Today's Care" (existing care/today), Hospital Bag 1484:12776 (care/hospital-bag), Weekly Report
  1484:12833 (care/report), Nutrition Plan 1484:12931/13076, Understanding Labour 1484:13136 (care/labour) — already implemented.

## TALK TO NURSE (1634:4569) — mobile-app (existing nurse/connecting, nurse/rating)
- Connecting: blurred bg, "Call a Nurse" pill, nurse avatar, "Connecting you to nurse ella…", subtitle, cancel.
- In call: nurse photo full-bleed, "Nr. Ella Zhang", "End Call" red pill, timer.
- Rating: "You connected with Nr. Ella Zhang", avatar, "How was your experience with Nr. Ella Zhang?" 5 stars, feedback
  textarea, pink submit, "Skip for now".
