#!/usr/bin/env python3
"""Build the stand-alone pages that search engines can list, plus sitemap.xml.

Run from anywhere:  python3 scripts/build_pages.py
The text of the Standard and the fee tables are copied from index.html, so run
this again after changing them there. Other page wording lives in this file.
"""
import html
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SITE = "https://fleetpride.co.uk"
SRC = (ROOT / "index.html").read_text(encoding="utf-8")

NAV = [
    ("/why-fleetpride/", "Why Fleetpride"),
    ("/fleet-standard/", "The Standard"),
    ("/recognition-levels/", "Levels"),
    ("/fees/", "Fees"),
    ("/fleet-management-tools/", "Fleet tools"),
    ("/about/", "About"),
]
JOIN = ('<div class="act"><a class="btn" href="/#register-interest">Register your interest</a>'
        '<a class="btn o" href="{}">{}</a></div>')

# (section number in index.html, folder, page title, heading, description)
SECTIONS = [
    (2, "organisation-and-control", "Fleet Policy and Compliance Requirements",
     "Fleet policy, roles and compliance records",
     "What a UK fleet operator needs in place for policies, named roles, records, self-audit and risk review, with the evidence an assessor looks for."),
    (3, "vehicle-condition-and-safety", "Vehicle Maintenance and Safety Requirements",
     "Vehicle condition, maintenance and safety",
     "Fleet maintenance requirements in plain English: vehicle register, planned inspections, daily checks, MOT and tax dates, insurance, tyres and loads."),
    (4, "driver-competence-and-wellbeing", "Driver Licence, Training and Health Checks",
     "Driver competence, checks and wellbeing",
     "What to check and record for every fleet driver: licence, eyesight, health, induction, hours, conduct and training, with example evidence."),
    (5, "environment-and-efficiency", "Fleet Fuel and Emissions Requirements",
     "Fleet fuel, emissions and efficiency",
     "How a fleet can measure and reduce fuel use and emissions, plan routes and show progress, with the evidence a Fleetpride assessor looks for."),
    (6, "incidents-and-corrective-action", "Fleet Incident Reporting and Corrective Action",
     "Incident reporting and corrective action",
     "Requirements for recording fleet incidents and near misses, investigating causes, tracking corrective actions and being ready for emergencies."),
    (7, "fleetpride-plus", "Fleetpride Plus Requirements X1 to X6",
     "Fleetpride Plus requirements",
     "The six extra requirements for Fleetpride Plus: leadership, data-led improvement, road user safety, climate action, partners and skills."),
    (8, "assessment-and-renewal", "Fleet Assessment: Steps, Findings and Renewal",
     "How a Fleetpride assessment works",
     "The seven steps from applying to award, the evidence an assessor accepts, how findings are graded, time limits to fix them and yearly renewal."),
    (9, "records-and-retention", "How Long to Keep Fleet Records",
     "Fleet records and how long to keep them",
     "The Fleetpride Standard's retention periods for fleet records, from daily vehicle checks and inspections to driver files and incident reports."),
    (10, "evidence-checklist", "Fleet Audit Evidence Checklist",
     "Fleet audit evidence checklist",
     "A checklist of the policies, vehicle records, driver files and fuel data to gather before a Fleetpride fleet assessment."),
]

pages = []  # every address, for the sitemap


def fsec(n):
    """Body of one section of the Standard, as clean HTML."""
    m = re.search(r'<section class="fsec" id="fsec%d".*?<div class="fsb">(.*?)</div></section>' % n, SRC, re.S)
    if not m:
        raise SystemExit("Section %d of the Standard was not found in index.html" % n)
    body = re.sub(r"<table>.*?</table>", lambda t: '<div class="tw">' + t.group() + "</div>", m.group(1), flags=re.S)
    return body


def demote(body):
    """Turn h3/h4 into h2/h3 so headings follow on from the page's h1."""
    return body.replace("<h3", "<h2").replace("</h3>", "</h2>").replace("<h4", "<h3").replace("</h4>", "</h3>")


def fee_tables():
    view = SRC[SRC.index('<div id="feesview">'):SRC.index('<div id="tsview">')]
    tables = re.findall(r"<table>.*?</table>", view, re.S)
    if len(tables) != 2:
        raise SystemExit("Expected two fee tables in index.html, found %d" % len(tables))
    return ['<div class="tw">' + t + "</div>" for t in tables]


def page(path, title, heading, desc, lead, body, parent=None):
    url = SITE + path
    full = title + " | Fleetpride"
    if len(desc) > 160 or len(full) > 65:
        print("Long title or description:", path, len(full), len(desc))
    trail = [("Home", "/")] + ([parent] if parent else []) + [(heading, path)]
    crumbs = " &rsaquo; ".join('<a href="%s">%s</a>' % (p, html.escape(t)) for t, p in trail[:-1])
    ld = {"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
        {"@type": "ListItem", "position": i + 1, "name": t, "item": SITE + p} for i, (t, p) in enumerate(trail)]}
    nav = "".join('<a href="%s"%s>%s</a>' % (
        p, ' aria-current="page"' if p == path else (' aria-current="true"' if path.startswith(p) else ""), t)
        for p, t in NAV)
    e = lambda s: html.escape(s, quote=True)
    out = f"""<!DOCTYPE html>
<html lang="en-GB">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(full)}</title>
<meta name="description" content="{e(desc)}">
<link rel="canonical" href="{url}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Fleetpride">
<meta property="og:locale" content="en_GB">
<meta property="og:title" content="{e(full)}">
<meta property="og:description" content="{e(desc)}">
<meta property="og:url" content="{url}">
<meta property="og:image" content="{SITE}/assets/img/fleetpride-share.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0f4f47">
<link rel="icon" href="/icon-192.png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Nunito:wght@400;600;700;800&amp;display=swap">
<link rel="stylesheet" href="/assets/pages.css?v=2">
<link rel="stylesheet" href="/assets/festive.css?v=2"><script src="/assets/festive.js?v=2"></script>
<script type="application/ld+json">{json.dumps(ld)}</script>
</head>
<body>
<a class="skip" href="#content">Skip to content</a>
<header class="site"><div class="wrap">
<a class="logo" href="/"><svg width="34" height="34" viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="16" fill="#1a8070"/><path d="M19 33l9 9 18-20" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>Fleetpride</a>
<nav aria-label="Main">{nav}</nav>
<a class="btn" href="/how-to-join/">How to join</a>
</div></header>
<div class="hero"><div class="wrap">
<nav class="crumb" aria-label="Breadcrumb">{crumbs}</nav>
<h1>{e(heading)}</h1>
<p>{lead}</p>
</div></div>
<main class="wrap" id="content">
{body}
</main>
<footer><div class="wrap">
<ul>{"".join('<li><a href="%s">%s</a></li>' % n for n in NAV)}<li><a href="/how-to-join/">How to join</a></li><li><a href="/#privacy">Privacy</a></li><li><a href="/#accessibility">Accessibility</a></li></ul>
<p>Fleetpride is a recognition scheme for UK fleet operators. Questions? Call <a href="tel:03005550142">0300 555 0142</a> (Mon to Fri, 8.30am to 5pm) or email <a href="mailto:hello@fleetpride.co.uk">hello@fleetpride.co.uk</a>.</p>
</div></footer>
<script src="/assets/site-login.js?v=1"></script>
</body>
</html>
"""
    f = ROOT / path.strip("/") / "index.html"
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(out, encoding="utf-8")
    pages.append(path)


def cards(items):
    return '<div class="cards">' + "".join(
        '<div class="card"><h3>%s</h3><p>%s</p></div>' % i for i in items) + "</div>"


# ---- The Standard ----------------------------------------------------------
STD = ("The Fleetpride Standard", "/fleet-standard/")
listing = '<div class="cards">' + "".join(
    f'<div class="card"><h3><a href="/fleet-standard/{slug}/">{html.escape(h)}</a></h3><p>{html.escape(d)}</p></div>'
    for _, slug, _, h, d in SECTIONS) + "</div>"
page("/fleet-standard/", "UK Fleet Standard: What Operators Must Show", "The Fleetpride Standard",
     "Read the free Fleetpride Standard for UK fleet operators: five pillars, 35 requirements and the evidence an assessor looks for. PDF and Word copies.",
     "What a UK fleet operator must do, and be able to show, to be recognised under the Fleetpride scheme. Free to read and download, with no sign-up.",
     '<div class="act" style="margin-top:0"><a class="btn" href="/assets/The-Fleetpride-Standard.pdf">Download the PDF</a>'
     '<a class="btn o" href="/assets/The-Fleetpride-Standard.docx">Download for Word</a></div>'
     "<h2>Read it section by section</h2>" + listing
     + "<h2>About the Standard</h2>" + fsec(0) + "<h2>Levels, scope and how to read it</h2>" + fsec(1)
     + JOIN.format("/recognition-levels/", "Compare the two levels"))

for i, (n, slug, title, heading, desc) in enumerate(SECTIONS):
    prev = SECTIONS[i - 1] if i else None
    nxt = SECTIONS[i + 1] if i + 1 < len(SECTIONS) else None
    pn = '<nav class="pn" aria-label="Sections of the Standard">'
    pn += f'<a href="/fleet-standard/{prev[1]}/">&larr; {html.escape(prev[3])}</a>' if prev else '<a href="/fleet-standard/">&larr; All sections</a>'
    pn += f'<a href="/fleet-standard/{nxt[1]}/">{html.escape(nxt[3])} &rarr;</a>' if nxt else '<a href="/fleet-standard/">All sections &rarr;</a>'
    pn += "</nav>"
    body = fsec(n)
    if n >= 8:
        body = demote(body)
    page(f"/fleet-standard/{slug}/", title, heading, desc,
         f"Section {n + 1} of the Fleetpride Standard, in full.",
         body + JOIN.format("/assets/The-Fleetpride-Standard.pdf", "Download the full Standard (PDF)") + pn, STD)

# ---- Fees ------------------------------------------------------------------
annual, other = fee_tables()
page("/fees/", "Fleet Recognition Scheme Fees From £50 a Year", "Fleetpride membership fees",
     "Fleetpride fees by fleet size, from £50 a year for one vehicle, plus audit and re-assessment charges. All fees are published and exclude VAT.",
     "Your annual fee depends on the size of your fleet and the recognition level you choose. Every fee is published here.",
     "<h2>Annual membership</h2>" + annual
     + '<p class="note">All fees are per year and exclude VAT. Your fleet size is the number of vehicles you operate under your operator licence or main fleet.</p>'
     "<h2>Other charges</h2>" + other
     + "<h2>What membership includes</h2><ul><li>Fleet Management and Driver Records tools, including the MOT, VED and insurance trackers</li>"
     "<li>Training, toolkits and document libraries</li></ul><p>The assessment is charged separately.</p>"
     "<h2>Common questions</h2><h3>Is the assessment included?</h3><p>No. The assessment is charged separately from your annual membership, at £350, or £425 out of hours. You receive a detailed report afterwards. All fees exclude VAT.</p><h3>What if my fleet size changes?</h3><p>Tell us when your fleet grows or shrinks. We will move you to the right band at your next renewal, with no amendment fee or pro rata charge.</p>"
     "<h3>Is there a discount for more than one site?</h3><p>Operators with several sites can contact us for a combined quotation.</p>"
     "<h3>What do charities and councils pay?</h3><p>Registered charities and public authorities can email us for a personalised quote.</p>"
     + JOIN.format("/recognition-levels/", "Compare the two levels"))

# ---- Levels ----------------------------------------------------------------
page("/recognition-levels/", "Fleet Recognition Levels Compared", "Fleetpride recognition levels",
     "Compare Fleetpride and Fleetpride Plus: who each level suits, how many requirements each has, what they cost and how to move up.",
     "There are two levels. Every operator starts at Fleetpride, and can add Fleetpride Plus once the first level is secure.",
     '<div class="tw"><table><thead><tr><th></th><th>Fleetpride</th><th>Fleetpride Plus</th></tr></thead><tbody>'
     "<tr><td>Who it suits</td><td>Every operator applying for the first time</td><td>Operators ready to show leadership, data-led improvement and partnership work</td></tr>"
     "<tr><td>What is assessed</td><td>Five pillars, 35 requirements</td><td>Everything in Fleetpride, plus six extra requirements</td></tr>"
     "<tr><td>Before you apply</td><td>Hold the licences and permissions your work needs</td><td>Hold current Fleetpride recognition, with results over at least 12 months</td></tr>"
     "<tr><td>How long it lasts</td><td>12 months, then renew</td><td>12 months, then renew</td></tr>"
     '<tr><td>Annual fee</td><td><a href="/fees/">From £50</a></td><td><a href="/fees/">From £45</a>, with no upgrade fee</td></tr></tbody></table></div>'
     "<h2>Level 1: the five pillars</h2><ol>"
     + "".join(f'<li><a href="/fleet-standard/{s[1]}/">{html.escape(s[3])}</a></li>' for s in SECTIONS[:5])
     + '</ol><h2>Level 2: Fleetpride Plus</h2><p>The six Plus requirements cover leadership, data-led improvement, safer streets, climate action, working with partners, and building skills. Assessors expect to see results, not only intentions.</p>'
     '<p><a href="/fleet-standard/fleetpride-plus/">Read the Fleetpride Plus requirements</a></p>'
     '<h2>What recognition means</h2><p>Recognition confirms that, on the day of assessment, an operator met the Standard and had systems in place to keep meeting it. It does not replace your legal duties as an operator.</p>'
     + JOIN.format("/fees/", "See all fees"))

# ---- Why -------------------------------------------------------------------
page("/why-fleetpride/", "Choosing a Fleet Accreditation Scheme in the UK", "Why choose Fleetpride?",
     "Eight questions to ask before you join any UK fleet accreditation or recognition scheme, and how Fleetpride answers each one.",
     "Fleetpride helps operators of every size run a safe, legal and efficient fleet, and show customers that they do.",
     "<h2>What makes it different</h2>" + cards([
         ("You are never assessed blind", 'The <a href="/fleet-standard/">Standard</a> is published in plain language. Every requirement states its aim, the reason and the evidence an assessor will look for.'),
         ("The tools are included", 'Membership covers <a href="/fleet-management-tools/">tools for vehicle and driver records</a>, with reminders for key dates.'),
         ("A clear process", 'There are <a href="/fleet-standard/assessment-and-renewal/">seven stages</a>, a written report within 10 working days and a right to an independent review.'),
         ("It fits any fleet", 'It covers one van or a large HGV fleet, with <a href="/fees/">published fees</a> from £50 a year.')])
     + '<h2>Questions to ask any fleet scheme</h2><div class="tw"><table><thead><tr><th>Ask every scheme</th><th>Fleetpride</th></tr></thead><tbody>'
     "<tr><td>Is the standard published and free to read?</td><td>Yes, online and as a PDF or Word document, with no sign-up.</td></tr>"
     "<tr><td>Will I know what the assessor will ask?</td><td>Yes. Every requirement lists the evidence an assessor will look for.</td></tr>"
     "<tr><td>Are fleet tools included?</td><td>Yes, for vehicle and driver records.</td></tr>"
     "<tr><td>Is the process clear and timed?</td><td>Yes. You have 28 days to fix a gap and 7 days for a serious gap.</td></tr>"
     "<tr><td>Can I challenge a finding?</td><td>Yes, in writing within 14 days. Someone who was not involved in the assessment reviews it.</td></tr>"
     '<tr><td>Are the fees published?</td><td>Yes, on the <a href="/fees/">fees page</a>.</td></tr>'
     "<tr><td>Does it cover my vehicles?</td><td>Yes: cars, vans, heavy goods, passenger and specialist vehicles.</td></tr>"
     '<tr><td>Can I go further?</td><td>Yes, with <a href="/recognition-levels/">Fleetpride Plus</a>.</td></tr></tbody></table></div>'
     '<p class="note">Compare the answers with each scheme\'s own published information. If a customer or contract names a particular scheme, check that they accept an alternative before you apply.</p>'
     + JOIN.format("/fleet-standard/", "Read the Standard"))

# ---- Tools -----------------------------------------------------------------
page("/fleet-management-tools/", "Fleet Management Tools for MOT, VED and PMI", "Fleet management tools",
     "Track MOT, VED, insurance, PMI, LOLER, tachograph, tyre and driver records in one place with the tools included in Fleetpride membership.",
     "Keep vehicle dates, checks and driver records together, and see what is due or overdue.",
     "<h2>Vehicle dates and documents</h2>" + cards([
         ("MOT Manager", "Look up a registration and keep track of when each test is due."),
         ("VED Manager", "Record vehicle tax renewal dates for the whole fleet."),
         ("Insurance Manager", "Keep policies, insurers and renewal dates together."),
         ("V5 Log Book", "Note where each vehicle's V5C is held and any change sent to DVLA.")])
     + "<h2>Inspections and maintenance</h2>" + cards([
         ("PMI Manager", "Plan preventive maintenance inspections at the interval each vehicle needs."),
         ("Brake Check", "Record service and parking brake test results."),
         ("Gate Check", "Log checks as vehicles leave and return to the depot."),
         ("Wheel torque", "Record torque and re-torque checks after wheel work."),
         ("LOLER inspections", "Track thorough examinations for tail lifts and cranes."),
         ("Tachograph calibrations", "Keep calibration dates and workshop details."),
         ("Servicing and repairs", "Record work done, cost and the next service."),
         ("Tyre records", "Log tread depth, pressure and replacements.")])
     + "<h2>Drivers and emissions</h2>" + cards([
         ("Driver Records", "Licence checks, eyesight and health declarations, inductions and development plans."),
         ("Fleet Emissions Tracker", "Miles, fuel used, miles per gallon and carbon dioxide, month by month."),
         ("Corrective actions", "Give each problem an owner and a deadline, then follow it until it is closed.")])
     + "<h2>Try the tools</h2><p>The tools on this website are a demonstration at present. Anything you enter is saved in your own browser, so please do not enter real driver health or licence details.</p>"
     '<p>See how each record supports your assessment in <a href="/fleet-standard/records-and-retention/">fleet records and how long to keep them</a>.</p>'
     '<div class="act"><a class="btn" href="/#welcome">Try the demo</a><a class="btn o" href="/#register-interest">Register your interest</a></div>')

# ---- Join ------------------------------------------------------------------
page("/how-to-join/", "How to Join a UK Fleet Recognition Scheme", "How to join Fleetpride",
     "How to join Fleetpride: register your interest, read the Standard, prepare your evidence and book an assessment. Open to any UK vehicle operator.",
     "Any business, charity or public body that runs vehicles for work in the UK can apply, from a sole trader with one van upwards.",
     "<h2>The steps</h2><ol><li><strong>Register your interest.</strong> Tell us about your company and your fleet. It takes about two minutes.</li>"
     "<li><strong>Talk it through.</strong> We contact you to explain the Standard and answer questions.</li>"
     "<li><strong>Get set up.</strong> A short online meeting is followed by a gap analysis, so you know what to work on.</li>"
     "<li><strong>Prepare your evidence.</strong> Use the tools and toolkits to fill any gaps.</li>"
     "<li><strong>Be assessed.</strong> You get a written report within 10 working days.</li>"
     "<li><strong>Receive your recognition.</strong> It lasts 12 months, then you renew.</li></ol>"
     '<h2>Get ready now</h2><ul><li><a href="/fleet-standard/evidence-checklist/">Work through the evidence checklist</a></li>'
     '<li><a href="/fleet-standard/assessment-and-renewal/">See how the assessment works</a></li>'
     '<li><a href="/fees/">Check the fee for your fleet size</a></li></ul>'
     + JOIN.format("/fleet-standard/", "Read the Standard"))

# ---- About -----------------------------------------------------------------
page("/about/", "About the UK Fleet Recognition Scheme", "About Fleetpride",
     "Fleetpride is a UK recognition scheme that brings together a published fleet standard, practical tools and training for transport and fleet managers.",
     "Our mission is to make safe, compliant and environmentally responsible fleet operation something every fleet can achieve, prove and be recognised for.",
     "<h2>Who it is for</h2><p>Fleetpride was created for transport and fleet managers who work hard to do things properly and want customers to know it. It brings together a clear Standard, practical tools and training.</p>"
     "<h2>What we do</h2>" + cards([
         ("Recognise", 'We assess fleets against the <a href="/fleet-standard/">Fleetpride Standard</a> and recognise those that meet it.'),
         ("Equip", '<a href="/fleet-management-tools/">Fleet and driver record tools</a> help members keep on top of dates and checks.'),
         ("Train", "Toolkits, guides and training help drivers and managers build their knowledge.")])
     + "<h2>What we believe</h2><ul><li>Safety comes first.</li><li>Good habits are measurable.</li><li>Cleaner journeys matter.</li><li>Recognition should carry weight.</li></ul>"
     '<h2>Get in touch</h2><p>Fleetpride is a trading name of Steve Truckle. Call <a href="tel:03005550142">0300 555 0142</a> or email <a href="mailto:hello@fleetpride.co.uk">hello@fleetpride.co.uk</a> with any question about the Standard or your first assessment.</p>'
     + JOIN.format("/why-fleetpride/", "Why choose Fleetpride"))

(ROOT / "sitemap.xml").write_text(
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
    + "".join("  <url><loc>%s%s</loc></url>\n" % (SITE, p) for p in ["/"] + pages) + "</urlset>\n", encoding="utf-8")
print("Built %d pages and sitemap.xml" % len(pages))
