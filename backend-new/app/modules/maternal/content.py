"""Curated copy and rules for the maternal module. Option keys are the API contract; labels are what the app shows."""

# --- Postpartum check-in -------------------------------------------------------------------------------------------
# Periods are postpartum-week milestones: the first days, week 1, week 2, week 6, week 12, then every 4 weeks to a year.
CHECKIN_MILESTONES = [0, 1, 2, 6, 12] + list(range(16, 53, 4))
RECOVERY_DAYS = 42

SECTIONS = [
    {"key": "physical", "title": "Physical Recovery", "subtitle": "Healing, rest and body changes"},
    {"key": "baby", "title": "Baby Care", "subtitle": "Feeding, sleep and daily care"},
    {"key": "wellbeing", "title": "Emotional Wellbeing", "subtitle": "Mood, stress and mental health"},
    {"key": "routine", "title": "Gentle Return to Routine", "subtitle": "Slow steps to your normal activities"},
]
SECTION_KEYS = [s["key"] for s in SECTIONS]

# question key -> (kind, allowed option keys). kind: one | many | scale | text
QUESTIONS = {
    "physical": {
        "overall": ("one", {"getting_better", "feeling_great", "about_same", "not_so_well"}),
        "symptoms": ("many", {"pain", "heavy_bleeding", "fatigue", "breast_discomfort", "other"}),
        "rest": ("scale", {1, 2, 3, 4, 5}),
        "notes": ("text", None),
    },
    "baby": {
        "feeding": ("one", {"not_feeding_well", "formula", "mixed", "breastfeeding"}),
        "frequency": ("one", {"1_2h", "2_3h", "3_4h", "irregular"}),
        "sleep": ("one", {"sleeping_well", "wakes_often", "trouble_sleeping"}),
        "wellbeing": ("one", {"doing_great", "doing_okay", "a_bit_fussy", "not_well"}),
        "notes": ("text", None),
    },
    "wellbeing": {
        "feeling": ("one", {"good", "overwhelmed", "okay", "not_okay"}),
        "experiences": ("many", {"anxious", "down", "mood_swings", "irritable", "loss_of_interest", "none"}),
        "support": ("one", {"very", "somewhat", "barely", "not"}),
        "call_nurse": ("one", {"yes", "not_now"}),
    },
    "routine": {
        "activities": ("one", {"managing_well", "difficult", "some_effort", "not_managing"}),
        "rest": ("one", {"most_days", "some_days", "rarely", "not_at_all"}),
        "routine": ("many", {"resting", "caring_for_baby", "light_activity", "household", "work_study", "other"}),
        "notes": ("text", None),
    },
}
REQUIRED = {
    "physical": {"overall", "rest"},
    "baby": {"feeding", "frequency", "sleep", "wellbeing"},
    "wellbeing": {"feeling", "support", "call_nurse"},
    "routine": {"activities", "rest"},
}

# answer -> (flag, level). danger = seek care now; attention = recommend a nurse.
FLAG_RULES = [
    ("physical", "symptoms", "heavy_bleeding", "heavy_bleeding", "danger"),
    ("physical", "overall", "not_so_well", "not_recovering_well", "attention"),
    ("baby", "feeding", "not_feeding_well", "baby_not_feeding", "attention"),
    ("baby", "wellbeing", "not_well", "baby_not_well", "attention"),
    ("wellbeing", "feeling", "not_okay", "emotionally_not_okay", "attention"),
    ("wellbeing", "experiences", "loss_of_interest", "loss_of_interest", "attention"),
    ("wellbeing", "support", "not", "no_support", "attention"),
    ("wellbeing", "call_nurse", "yes", "asked_for_nurse", "attention"),
    ("routine", "activities", "not_managing", "not_managing", "attention"),
]

# --- Birth readiness (weeks 32-35) --------------------------------------------------------------------------------
READINESS = {
    "antenatal_visit": {"later", "done"},
    "transport_plan": {"yes", "thinking"},
}
READINESS_FROM_WEEK = 32

# --- Concern triage -------------------------------------------------------------------------------------------------
# Conservative on purpose: any of these makes the app tell her to go to a facility now. Matched on lower-cased text.
DANGER_SIGNALS = {
    "bleeding": ["heavy bleeding", "bleeding a lot", "soaking pad", "soaked pad", "blood clots", "bleeding heavily", "haemorrhage", "hemorrhage"],
    "severe_pain": ["severe pain", "unbearable pain", "terrible pain", "worst pain"],
    "no_movement": ["no movement", "not moving", "stopped moving", "can't feel the baby", "cant feel the baby", "can't feel my baby",
                    "cant feel my baby", "no kicks", "reduced movement", "baby isn't moving", "baby isnt moving"],
    "self_harm": ["kill myself", "end my life", "suicide", "suicidal", "hurt myself", "self harm", "self-harm", "harm my baby",
                  "don't want to live", "dont want to live", "want to die"],
    "fits_breathing": ["seizure", "convulsion", "fitting", "can't breathe", "cant breathe", "fainted", "passed out", "unconscious"],
    "waters": ["water broke", "waters broke", "fluid leaking", "leaking fluid"],
    "fever": ["high fever", "very high temperature"],
}

# --- Fetal growth (approximate medians; length crown-heel from week 20) --------------------------------------------
FETAL = {
    8: (1.6, 1, "raspberry"), 9: (2.3, 2, "cherry"), 10: (3.1, 4, "strawberry"), 11: (4.1, 7, "fig"), 12: (5.4, 14, "lime"),
    13: (7.4, 23, "lemon"), 14: (8.7, 43, "nectarine"), 15: (10.1, 70, "apple"), 16: (11.6, 100, "avocado"),
    17: (13.0, 140, "pear"), 18: (14.2, 190, "bell pepper"), 19: (15.3, 240, "mango"), 20: (25.6, 300, "banana"),
    21: (26.7, 360, "carrot"), 22: (27.8, 430, "papaya"), 23: (28.9, 501, "grapefruit"), 24: (30.0, 600, "corn cob"),
    25: (34.6, 660, "cauliflower"), 26: (35.6, 760, "lettuce"), 27: (36.6, 875, "cabbage"), 28: (37.6, 1005, "aubergine"),
    29: (38.6, 1153, "butternut squash"), 30: (39.9, 1319, "cucumber"), 31: (41.1, 1502, "coconut"), 32: (42.4, 1702, "jicama"),
    33: (43.7, 1918, "pineapple"), 34: (45.0, 2146, "cantaloupe"), 35: (46.2, 2383, "honeydew melon"),
    36: (47.4, 2622, "romaine lettuce"), 37: (48.6, 2859, "swiss chard"), 38: (49.8, 3083, "leek"),
    39: (50.7, 3288, "mini watermelon"), 40: (51.2, 3462, "small pumpkin"),
}


def fetal_stats(week: int) -> dict | None:
    if week < 8:
        return {"length_cm": None, "weight_g": None, "size": "sesame seed" if week < 6 else "blueberry"}
    length, weight, size = FETAL[min(week, 40)]
    return {"length_cm": length, "weight_g": weight, "size": size}
