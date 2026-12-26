"""Fixed lists used to validate user input: genres, languages, goals, themes.

Genre ids and labels follow roadmap section 3. Sub-genres are listed so the book
analysis (later sub-task) can validate model output against the same source.
"""

GENRES: dict[str, tuple[str, tuple[str, ...]]] = {
    "fiction": ("Fiction", ("literary fiction", "contemporary fiction", "short stories")),
    "science-fiction": (
        "Science fiction",
        ("space opera", "time travel", "dystopian", "cyberpunk"),
    ),
    "fantasy": (
        "Fantasy",
        ("high fantasy", "dark fantasy", "urban fantasy", "magical realism"),
    ),
    "romance": ("Romance", ("rom-com", "contemporary romance", "historical romance")),
    "mystery-thriller": (
        "Mystery and thriller",
        ("detective", "crime", "psychological thriller", "suspense"),
    ),
    "horror": ("Horror", ("gothic", "supernatural", "paranormal", "psychological horror")),
    "childrens": (
        "Children's books",
        ("nursery", "picture books", "fairy tales", "early readers"),
    ),
    "education": (
        "Education",
        ("school textbooks", "exam preparation", "academic texts", "study guides"),
    ),
    "medical-health": (
        "Medical and health",
        ("anatomy", "medicine", "nursing", "healthcare"),
    ),
    "science-technology": (
        "Science and technology",
        ("physics", "chemistry", "biology", "engineering", "AI"),
    ),
    "history-biography": (
        "History and biography",
        ("world history", "memoirs", "biographies"),
    ),
    "self-help": (
        "Self-help and personal development",
        ("productivity", "habits", "motivation"),
    ),
    "business-finance": (
        "Business and finance",
        ("management", "entrepreneurship", "economics", "finance"),
    ),
    "philosophy-psychology": (
        "Philosophy and psychology",
        ("ethics", "reasoning", "human behaviour"),
    ),
    "poetry-drama": ("Poetry and drama", ("poems", "plays", "literary collections")),
}

# Document AI supports English and the 22 scheduled Indian languages.
LANGUAGES: dict[str, str] = {
    "en-IN": "English",
    "hi-IN": "Hindi",
    "bn-IN": "Bengali",
    "ta-IN": "Tamil",
    "te-IN": "Telugu",
    "mr-IN": "Marathi",
    "gu-IN": "Gujarati",
    "kn-IN": "Kannada",
    "ml-IN": "Malayalam",
    "od-IN": "Odia",
    "pa-IN": "Punjabi",
    "as-IN": "Assamese",
    "brx-IN": "Bodo",
    "doi-IN": "Dogri",
    "ks-IN": "Kashmiri",
    "kok-IN": "Konkani",
    "mai-IN": "Maithili",
    "mni-IN": "Manipuri",
    "ne-IN": "Nepali",
    "sa-IN": "Sanskrit",
    "sat-IN": "Santali",
    "sd-IN": "Sindhi",
    "ur-IN": "Urdu",
}

READING_GOAL_UNITS: dict[str, str] = {
    "minutes_per_day": "minutes a day",
    "pages_per_day": "pages a day",
    "books_per_month": "books a month",
    "books_per_year": "books a year",
}

THEMES = ("light", "dark", "system")
LAYOUTS = ("auto", "website", "phone")
VISIBILITIES = ("public", "private")
