"""Chakra frequency lookup — Solfeggio + modern chakra healing tradition."""

CHAKRA_FREQUENCIES = {
    'root': 139.0, 'root_alt': 396.0,
    'sacral': 417.0, 'sacral_alt': 480.0,
    'solar_plexus': 528.0,
    'heart': 639.0, 'heart_alt': 594.0,
    'throat': 741.0, 'throat_alt': 672.0,
    'third_eye': 852.0, 'third_eye_alt': 720.0,
    'crown': 963.0, 'crown_alt': 768.0,
    'a432': 432.0, 'om': 136.1, 'schumann': 7.83,
}

CHAKRA_NAMES = {
    'root': 'Root (Muladhara)',
    'sacral': 'Sacral (Svadhisthana)',
    'solar_plexus': 'Solar Plexus (Manipura)',
    'heart': 'Heart (Anahata)',
    'throat': 'Throat (Vishuddha)',
    'third_eye': 'Third Eye (Ajna)',
    'crown': 'Crown (Sahasrara)',
}


def get_chakra_frequency(name):
    return CHAKRA_FREQUENCIES.get((name or '').lower().strip(), 432.0)


def get_all_chakras():
    return dict(CHAKRA_FREQUENCIES)


def list_canonical_chakras():
    return [{'id': k, 'name': CHAKRA_NAMES.get(k, k.title()), 'frequency': v}
            for k, v in CHAKRA_FREQUENCIES.items() if k in CHAKRA_NAMES]
