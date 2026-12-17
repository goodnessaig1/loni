from pydantic_settings import BaseSettings, SettingsConfigDict
from typing import List, Optional

class Settings(BaseSettings):
    PROJECT_NAME: str = "Loni Backend"
    API_V1_STR: str = "/api/v1"
    FRONTEND_URL: str = "http://localhost:8081"
    # Where the partner invite email's "Accept Invitation" button goes: the mother app (mobile-app, scheme
    # "loni") opens app/(auth)/partner-setup.tsx with ?email=&inviter=. Use an https universal/app link in
    # production if one is set up (some mail apps don't make custom-scheme links clickable).
    PARTNER_SETUP_URL: str = "loni://partner-setup"
    
    # Database
    DATABASE_URL: str = ""
    
    # "production" turns the startup secret checks (app/core/secrets_check.py) into a hard stop.
    APP_ENV: str = "development"

    # Security
    SECRET_KEY: str = "super_secret_key_change_in_production"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 * 8  # 8 days
    
    # Email/Brevo
    BREVO_API_KEY: Optional[str] = None
    BREVO_SENDER_EMAIL: str = "goodness6337@gmail.com"

    # Support contact shown in the apps and where in-app support messages are forwarded.
    # PLACEHOLDERS: set the real values in .env before release.
    SUPPORT_EMAIL: str = "support@lonimum.com"
    SUPPORT_PHONE: str = "+234 000 000 0000"
    SUPPORT_HOURS: str = "Mon-Sat, 8am - 8pm WAT"
    
    # Cloudinary
    CLOUDINARY_CLOUD_NAME: Optional[str] = None
    CLOUDINARY_API_KEY: Optional[str] = None
    CLOUDINARY_API_SECRET: Optional[str] = None
    
    # Firebase
    FIREBASE_SERVICE_ACCOUNT: Optional[str] = None
    
    MONGODB_URI: str = "mongodb://localhost:27017"

    # LiveKit
    # LIVEKIT_URL: the URL the *backend* uses to reach LiveKit's REST/webhook
    # API. In docker-compose this should be the internal service name
    # (e.g. http://livekit:7880), NOT a developer's LAN IP - see Issue 9.
    LIVEKIT_URL: str = ""
    LIVEKIT_API_KEY: str = ""
    LIVEKIT_API_SECRET: str = ""
    # LIVEKIT_PUBLIC_URL: the wss:// URL mobile clients connect to. This is
    # the one piece of LiveKit config that MUST be reachable from a phone on
    # cellular data, not just the developer's WiFi - see Issue 9. The backend
    # hands this to clients in CallActionResponse.livekit_url so the app
    # never has to hardcode it.
    LIVEKIT_PUBLIC_URL: str = ""

    # --- Call media provider ---
    # Which service carries the audio of a call: "agora" (the default) or "livekit". The rest of the
    # call system (ringing, accept, history, push) is the same for both; only the room/token differs.
    CALL_PROVIDER: str = "agora"
    # Agora project credentials (Agora Console > Projects). The App ID is public (it goes to the
    # apps); the App Certificate signs tokens and must stay on the server.
    AGORA_APP_ID: str = ""
    AGORA_APP_CERTIFICATE: str = ""

    # --- APNs VoIP (PushKit) ---
    # Issue 4's hard requirement: FCM/APNs "remote-notification" pushes are
    # NOT guaranteed to wake a fully force-quit iOS app - Apple only
    # guarantees that for a PushKit VoIP push, and ONLY if the app reports
    # the call to CallKit immediately upon receiving it (which
    # loni-server-app now does - see lib/callKeepService.ts /
    # lib/voipPush.ts). VoIP pushes cannot be sent through Firebase/FCM at
    # all (FCM has no "voip" push type) - they must go directly to Apple's
    # APNs HTTP/2 API. This requires real Apple Developer credentials this
    # sandbox cannot generate:
    #   1. An APNs Auth Key (.p8) with the "Apple Push Notifications
    #      service (APNs)" capability enabled - created in
    #      https://developer.apple.com/account/resources/authkeys/list
    #   2. Its Key ID (shown when you create it) -> APNS_KEY_ID
    #   3. Your Apple Developer Team ID -> APNS_TEAM_ID
    #   4. The iOS bundle identifier -> APNS_BUNDLE_ID (must match
    #      loni-server-app/app.json's ios.bundleIdentifier, "com.loni.server")
    #   5. The app target must have the "Push Notifications" and
    #      "Background Modes -> Voice over IP" capabilities enabled in
    #      Xcode / the Apple Developer portal (app.json already declares
    #      UIBackgroundModes: ["voip", ...] - the portal-side capability
    #      still needs to be turned on for the App ID).
    # Paste the raw contents of the downloaded .p8 file (including the
    # -----BEGIN/END PRIVATE KEY----- lines) into APNS_VOIP_AUTH_KEY,
    # same pattern already used for FIREBASE_SERVICE_ACCOUNT below.
    APNS_VOIP_AUTH_KEY: Optional[str] = None
    APNS_KEY_ID: Optional[str] = None
    APNS_TEAM_ID: Optional[str] = None
    APNS_BUNDLE_ID: str = "com.loni.server"
    # True until you have a production build signed with a production APNs
    # cert/profile - sandbox and production APNs are different hosts and a
    # token from the wrong environment will be silently rejected (BadDeviceToken).
    APNS_USE_SANDBOX: bool = True

    # --- Driver aptitude test ---
    # Number of questions served per attempt, how many attempts a driver gets,
    # and the minimum number of correct answers required to pass.
    APTITUDE_QUESTION_COUNT: int = 10
    APTITUDE_MAX_ATTEMPTS: int = 3
    APTITUDE_PASS_SCORE: int = 8

    # ---- AI provider (app/modules/ai_chat/providers.py) --------------------------------------
    # gemini (default) | openai | abacus | ollama
    AI_PROVIDER: str = ""
    AI_MODEL: str = ""                       # optional override of the chosen provider's model
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-3.8-flash"
    # Small, fast model for the urgency classifier (must answer well inside its 4 s timeout; ~1 s measured).
    GEMINI_FAST_MODEL: str = "gemini-3.5-flash-lite"
    # Gemini "thinking": low | medium | high (minimal only on some models), or empty for the model default.
    # Low keeps chat replies fast. If a model rejects the level, calls retry without it (providers.py).
    GEMINI_REASONING_EFFORT: str = "low"
    OPENAI_API_KEY: str = ""
    OPENAI_MODEL: str = "gpt-4o-mini"
    ABACUS_API_KEY: str = ""
    ABACUS_MODEL: str = "deepseek-v4-flash"
    OLLAMA_BASE_URL: str = "http://localhost:11434/v1"
    OLLAMA_MODEL: str = "qwen3:8b"
    # Longest wait for a model to connect or send its next piece of a reply; one retry, then the chat says sorry.
    AI_TIMEOUT_SECONDS: float = 30.0
    # Legacy switch, used only when AI_PROVIDER is empty: production=abacus, openai, local=ollama.
    AI_ENVIRONMENT: str = ""
    # Number the app dials for "Call emergency services". Nigeria's national emergency number is 112, but it
    # must be confirmed and set per deployment, never assumed by the AI.
    EMERGENCY_PHONE: str = "112"
    # A second, narrow model call that can only RAISE the urgency found by the keyword rules (never lower it).
    AI_TRIAGE_CLASSIFIER: bool = True
    AI_ROUTE_SMALL_TALK: bool = True      # greetings / small talk answered by the fast (cheaper) model

    # --- Proactive wellness check-ins ("hello" from Loni) ---
    # OFF by default so a dev/staging database with real device tokens never messages anyone by accident.
    CHECKINS_ENABLED: bool = False
    CHECKIN_TICK_SECONDS: int = 900            # how often the scheduler looks for mothers who are due
    CHECKIN_DEFAULT_TZ: str = "Africa/Lagos"   # until the app reports the phone's timezone
    CHECKIN_DEFAULT_HOUR: int = 9              # local hour she is first eligible
    CHECKIN_END_HOUR: int = 20                 # never send at or after this local hour (quiet hours)
    CHECKIN_MAX_PER_DAY: int = 2               # hard cap on all proactive messages per local day

    # --- Live look-up of hospital hours / phone numbers for the AI ---
    # Uses Google Places (GOOGLE_MAPS_API_KEY, already used for rides). WEB_SEARCH_API_KEY (Tavily) is an optional fallback
    # for places Google does not list. With neither key the AI says it cannot check, instead of guessing.
    FACILITY_LOOKUP_ENABLED: bool = True
    WEB_SEARCH_API_KEY: Optional[str] = None

    # --- Emergency ride dispatch (drivers) ---
    # Riders/drivers are not part of the MVP. With this off the /rides and /driver-training routers are
    # not mounted, drivers cannot answer calls and the admin dispatch views are hidden.
    RIDES_ENABLED: bool = False
    # Server-side Google Maps key used for Directions, Places (nearest
    # hospital) and Geocoding. Leave unset in dev: the maps service falls
    # back to straight-line (haversine) distance + a null route polyline so
    # the whole dispatch flow still works without a key.
    GOOGLE_MAPS_API_KEY: Optional[str] = None
    # Fare model (Naira). fare = max(RIDE_MIN_FARE,
    #   RIDE_BASE_FARE + RIDE_PER_KM * km + RIDE_PER_MIN * minutes), rounded to ₦100.
    RIDE_BASE_FARE: int = 1500
    RIDE_PER_KM: int = 200
    RIDE_PER_MIN: int = 50
    RIDE_MIN_FARE: int = 2000

    # ---- Scale (see CONTEXT.md "Scaling") ---------------------------------------------------
    # Required as soon as more than one API process runs: live events (calls, rides, partner
    # updates) are relayed between processes over Redis pub/sub. Unset = single process only.
    REDIS_URL: Optional[str] = None
    # Postgres connections per API process (pool + overflow). Keep processes x total under the DB's limit.
    DB_POOL_SIZE: int = 20
    DB_MAX_OVERFLOW: int = 20
    DB_POOL_TIMEOUT: int = 10
    # An open "talk to a nurse" call rings at most this many free nurses (least recently busy first).
    CALL_RING_MAX_NURSES: int = 25
    # A ride is offered to at most this many of the nearest drivers per dispatch round.
    RIDE_MAX_OFFERS_PER_ROUND: int = 15
    # ---- Geographic dispatch (app/modules/rides/services/regions.py + dispatch.py) ----------------
    # Defaults for regions that don't set their own. The search starts at the first radius and
    # widens one stage every RIDE_STAGE_SECONDS (or sooner when every open offer was declined),
    # never past the region's maximum and never to a driver in another region.
    RIDE_RADIUS_STAGES_KM: List[float] = [3.0, 5.0, 8.0, 12.0, 15.0]
    RIDE_STAGE_SECONDS: int = 30
    # A driver has this long to answer an offer; after it the offer is dead (stale UI / API calls get 409).
    RIDE_OFFER_TTL_SECONDS: int = 45
    # Give up and tell her no driver could be found after this long searching.
    RIDE_SEARCH_MAX_SECONDS: int = 300
    # A driver whose last GPS fix is older than this is not offered new rides.
    RIDE_DRIVER_LOCATION_MAX_AGE_SECONDS: int = 120
    # Fixes reported less accurate than this (metres) are streamed but never used for dispatch.
    RIDE_LOCATION_MAX_ACCURACY_M: float = 500.0
    # Two fixes implying faster travel than this (m/s, ~250 km/h) are treated as a GPS jump/spoof.
    RIDE_LOCATION_MAX_SPEED_MPS: float = 70.0
    # A driver this close to a region's boundary (GPS error, edge of town) still counts as inside it.
    RIDE_REGION_BOUNDARY_BUFFER_M: float = 2000.0
    # Pickups outside every active service region: "radius" = match by distance only (still capped
    # at the last stage radius, so a Lagos request can never reach Abuja); "deny" = refuse the request.
    RIDE_OUTSIDE_REGION_POLICY: str = "radius"
    # Driver GPS heartbeats are streamed live every time but written to the DB at most this often
    # (or sooner if the driver moved more than DRIVER_LOCATION_PERSIST_METERS).
    DRIVER_LOCATION_PERSIST_SECONDS: int = 15
    DRIVER_LOCATION_PERSIST_METERS: int = 50
    # Safety-net sweep for call/ride timeouts that survive restarts and deploys.
    TIMEOUT_SWEEP_SECONDS: int = 15
    # A CONNECTED call untouched this long is checked against LiveKit (who is really in the room),
    # so a lost "room finished" webhook can never leave two people marked busy for ever.
    CALL_STALE_CHECK_SECONDS: int = 300
    # Hard ceiling on one call, whatever LiveKit says.
    CALL_MAX_SECONDS: int = 4 * 60 * 60
    RATE_LIMITS_ENABLED: bool = True

    # ---- Admin portal (staff accounts, RBAC, 2FA; app/modules/staff) ------------------------
    # Staff tokens are signed with their own key and audience, so a mobile-app token can never be
    # used on the admin API (and the reverse). Empty = derived from SECRET_KEY; set it in production.
    ADMIN_JWT_SECRET: str = ""
    # Key that encrypts authenticator-app (TOTP) secrets at rest. Empty = derived from SECRET_KEY.
    ADMIN_ENCRYPTION_KEY: str = ""
    ADMIN_ACCESS_TOKEN_MINUTES: int = 15        # short-lived; the portal refreshes it silently
    ADMIN_SESSION_IDLE_MINUTES: int = 60        # signed out after this long without activity
    ADMIN_SESSION_MAX_HOURS: int = 12           # and always after this, whatever the activity
    ADMIN_MFA_CODE_MINUTES: int = 10            # lifetime of an emailed sign-in code
    ADMIN_MFA_MAX_ATTEMPTS: int = 5             # wrong codes before the sign-in must start again
    ADMIN_LOGIN_MAX_FAILURES: int = 5           # wrong passwords in a row before the account locks
    ADMIN_LOCKOUT_MINUTES: int = 15
    ADMIN_INVITE_HOURS: int = 72
    ADMIN_RESET_MINUTES: int = 30
    ADMIN_PORTAL_URL: str = "http://localhost:3000"  # links in invite / reset emails
    # When set, every /admin/* call must carry X-Admin-Gateway: <this>, so only the portal's
    # server (which holds it) can reach the admin API, and its X-Admin-Client-IP header is trusted.
    ADMIN_GATEWAY_SECRET: str = ""

    model_config = SettingsConfigDict(env_file=".env", case_sensitive=True, extra="ignore")

settings = Settings()
