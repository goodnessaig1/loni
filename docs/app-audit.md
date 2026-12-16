# Code audit vs Figma (2026-12-16)

Live backend: `backend-new/` (FastAPI). `backend/` is legacy.

## loni-server-app → nurse-only
- DELETE driver routes: `app/(driver)/*`, `app/driver/**`, `(auth)/become-driver|driver-training|training-module|aptitude-*|complete-profile-driver|complete-profile-vehicle|complete-profile-documents|role-selection`.
- DELETE driver infra: `components/driver/*`, `components/CarShieldIcon.tsx`, `hooks/useDriverTraining.ts`, `hooks/useRides.ts`, `api/driverTraining.ts`, `api/rides.ts` (after partner moves), `lib/driverLocation.ts`, `lib/driverTrainingAssets.ts`, `lib/rideEvents.ts`, `lib/navigation/useTurnByTurn.ts`, `store/rideStore.ts`.
- DELETE orphan chain: `(auth)/phone|verify-phone|permissions?|emergency-contacts|success|onboarding`, `components/profile/InvitePartnerModal.tsx`, `SupportPartnersCard.tsx`.
- EDIT: `lib/driverOnboarding.ts` (getPostAuthRoute → nurse only), `app/_layout.tsx`, `(auth)/approved.tsx`, `(auth)/permissions.tsx`, `settings.tsx`, `edit-profile.tsx`, `lib/legal.ts`, `context/AuthContext.tsx`, `context/NotificationContext.tsx`, `api/socket.ts`, `hooks/useAuth.ts`, `hooks/useCall.ts`, `store/callStore.ts`, `lib/callEvents.ts`, `components/CallModals.tsx`, `app.json` (location plugin/background modes), `app.config.js`.
- Deps driver-only after partner leaves: expo-location, expo-task-manager, expo-speech, react-native-maps, geolib.
- Nurse gaps: Settings lacks "Messages" & "App Updates" toggles (backend has `messages`, lacks `app_updates`); support 500-char counter.

## Partner → move from loni-server-app to mobile-app
connected, whats-shared, (partner)/_layout|index|profile, partner/notifications|pregnancy-updates|shared-location|settings|support; api/partner.ts, hooks/usePartnerDashboard|usePartnerConnection, components/partner/*, lib/relativeTime, lib/partnerEvents.
Missing in mobile-app: partner routing on user_type, partner sign-up (setup-partner/verify-partner-setup), "Pregnancy Status – The Baby" screen, Email updates toggle.

## mobile-app mother gaps
- Home: no "Let's set up your pregnancy" state; no My Journal tile; Emergency ride card must go; View Details → should open Your Baby.
- Invite partner sheet asks full name + email (Figma: email + message).
- Journal: missing entirely (FE+BE).
- Pregnancy Status "Your Baby": different design; missing date nav, stats, quick actions, given-birth → congratulations → postpartum + undo.
- Pregnancy setup (single / range / no due date): missing (FE+BE fields).
- Hospitals (list/search/add manually/primary): missing (FE+BE).

## backend-new gaps
Journal (missing), user hospitals (missing), due-date range/edd fields (missing), given-birth/birth_date (partial via PATCH /users/stage), app_updates setting key (missing), driver gating (unregister driver_training & rides routers in app/api/router.py; MOTHER_TYPES/call accept allow driver).
