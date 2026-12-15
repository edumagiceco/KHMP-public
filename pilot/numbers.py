"""Number, unit and currency guards moved from the deleted extractive report module (plan 2-4).

The agent self-check uses currencies() to flag a sentence that names a currency the bulletin never uses.
"""

from __future__ import annotations

import re
from decimal import Decimal, InvalidOperation

NUMBER = re.compile(r"(?<![\d.])[-−]?\d+(?:,\d{3})*(?:\.\d+)?%?")
AMOUNT = r"[-−]?\d+(?:,\d{3})*(?:\.\d+)?"
# The generic three-letter branch catches unknown ISO codes (CAD, AUD...). It must stay upper-case only:
# the patterns below use re.I, which made it match any word next to a number ("49 per", "2020 and", "UxC").
CURRENCY = (
    r"(?:US\$|USD|dollars?|달러|\$|EUR|유로|€|KRW|원|₩|GBP|영국파운드|£|JPY|엔|¥|CNY|위안|RUB|루블|₽|(?-i:[A-Z]{3}))"
)
# Capture unknown denominators too: an unrecognised currency/unit must not disappear.
UNITS = re.compile(
    r"(?<![A-Za-z가-힣])("
    + CURRENCY
    + r")\s*(?:"
    + AMOUNT
    + r")?\s*(?:/|\bper\b)\s*([A-Za-z][A-Za-z0-9._^-]*|[가-힣]+)",
    re.I,
)
# A bare "ABC 2020" or "100 ABC" is not a price: the generic three-letter branch read agency and product names next to
# a number as currencies (RSA 2020년, DOE 2021, LEU 100톤) and each false hit triggered a paid stage-5 rewrite.
# Without a "/unit" or "per unit" denominator only named currencies and listed ISO codes count.
ISO_CODES = r"CAD|AUD|CHF|SEK|NOK|DKK|INR|BRL|KZT|ZAR|HKD|SGD|NZD|MXN|TRY|PLN|CZK|HUF|UAH|TWD"
NAMED_CURRENCY = CURRENCY.replace(r"(?-i:[A-Z]{3})", r"(?-i:" + ISO_CODES + r")")
PRICE_PREFIX = re.compile(r"(?<![A-Za-z가-힣])(" + NAMED_CURRENCY + r")\s*" + AMOUNT, re.I)
PRICE_SUFFIX = re.compile(AMOUNT + r"\s*(" + NAMED_CURRENCY + r")(?![A-Za-z])", re.I)
PER_UNIT = re.compile(
    r"(?<![A-Za-z])([A-Za-z][A-Za-z0-9._^-]*|킬로그램|파운드)\s*당\s*" + AMOUNT + r"\s*(" + CURRENCY + r")", re.I
)
CURRENCY_ALIASES = {
    'us$': 'USD',
    'usd': 'USD',
    '$': 'USD',
    'dollar': 'USD',
    'dollars': 'USD',
    '달러': 'USD',
    'eur': 'EUR',
    '€': 'EUR',
    '유로': 'EUR',
    'krw': 'KRW',
    '₩': 'KRW',
    '원': 'KRW',
    'gbp': 'GBP',
    '£': 'GBP',
    '영국파운드': 'GBP',
    'jpy': 'JPY',
    '¥': 'JPY',
    '엔': 'JPY',
    'cny': 'CNY',
    '위안': 'CNY',
    'rub': 'RUB',
    '₽': 'RUB',
    '루블': 'RUB',
}


def numbers(text: str) -> set[str]:
    values = set()
    for token in NUMBER.findall(text):
        percent = token.endswith("%")
        try:
            value = Decimal(token.rstrip("%").replace(",", "").replace("−", "-")).normalize()
            # Fixed-point text: str() of a normalized Decimal turns 20 into "2E+1", which leaks into messages.
            values.add(format(value, "f") + ("%" if percent else ""))
        except InvalidOperation:
            continue
    return values


def units(text: str) -> set[str]:
    pairs = UNITS.findall(text) + [(currency, unit) for unit, currency in PER_UNIT.findall(text)]
    aliases = {'파운드': 'lb', 'pound': 'lb', 'pounds': 'lb', 'lbs': 'lb', '킬로그램': 'kg'}
    return {
        CURRENCY_ALIASES.get(currency.lower(), currency.upper())
        + '/'
        + aliases.get(unit.rstrip('.,;:!?').lower(), unit.rstrip('.,;:!?').lower())
        for currency, unit in pairs
    }


def currencies(text: str) -> set[str]:
    tokens = PRICE_PREFIX.findall(text) + PRICE_SUFFIX.findall(text) + [c for c, _ in UNITS.findall(text)]
    return {CURRENCY_ALIASES.get(token.lower(), token.upper()) for token in tokens}
