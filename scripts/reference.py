"""Regenerates test/reference.json: upper-tail probabilities at 50-digit precision with mpmath.

Usage: python scripts/reference.py > test/reference.json   (needs: pip install mpmath)
"""
import json
from mpmath import mp, mpf, betainc, gammainc

mp.dps = 50


def t(x, d):
    x, d = mpf(x), mpf(d)
    return betainc(d / 2, mpf(1) / 2, 0, d / (d + x * x), regularized=True) / 2


def f(x, a, b):
    x, a, b = mpf(x), mpf(a), mpf(b)
    return betainc(b / 2, a / 2, 0, b / (b + a * x), regularized=True)


def chi2(x, d):
    return gammainc(mpf(d) / 2, mpf(x) / 2, mp.inf, regularized=True)


def z(x):
    return mp.erfc(mpf(x) / mp.sqrt(2)) / 2


def r(x, d):
    x, d = mpf(x), mpf(d)
    return betainc(d / 2, mpf(1) / 2, 0, 1 - x * x, regularized=True) / 2


out = []


def add(name, fn, *args):
    out.append({"test": name, "args": [float(a) for a in args], "p": mp.nstr(fn(*args), 20)})


for d in ("1", "2", "3", "7", "17.4", "53", "120", "1000", "100000"):
    for x in ("0.01", "0.5", "1.96", "3.56", "8", "25"):
        add("t", t, x, d)
for a, b in (("1", "1"), ("1", "53"), ("2", "27"), ("3", "116"), ("1.7", "44.2"), ("12", "3"), ("40", "400"), ("250", "3000")):
    for x in ("0.02", "0.9", "1.3", "4.2", "19"):
        add("F", f, x, a, b)
for d in ("1", "2", "3", "5", "10", "47", "300", "5000"):
    for m in ("0.05", "0.8", "1", "1.2", "3"):
        add("chi2", chi2, mpf(d) * mpf(m), d)
for x in ("0", "0.05", "0.7", "1", "1.645", "2.33", "4", "7", "20"):
    add("z", z, x)
for d in ("1", "8", "28", "98", "2500"):
    for x in ("0.01", "0.12", "0.3", "0.65", "0.97"):
        add("r", r, x, d)
print(json.dumps(out, indent=0))
