"""Generate 100% synthetic sample Policy Documents for Shelly's Indigenous Bistro.

Run with:
    cd backend && uv run python scripts/generate_sample_policies.py
"""

from pathlib import Path

import pymupdf

REPO_ROOT = Path(__file__).resolve().parents[2]
OUTPUT_DIR = REPO_ROOT / "data" / "sample_policies"

DOCUMENT_CSS = """
body {
    font-family: sans-serif;
    font-size: 11pt;
    line-height: 1.5;
    color: #2c241e;
}
.header {
    border-bottom: 2px solid #8c4a2f;
    padding-bottom: 8pt;
    margin-bottom: 14pt;
}
.eyebrow {
    font-size: 9pt;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #8c4a2f;
    margin: 0 0 4pt 0;
}
h1 {
    font-size: 18pt;
    margin: 0 0 4pt 0;
    color: #3b2618;
}
.meta {
    font-size: 9pt;
    color: #6b5b4e;
    margin: 0;
}
h2 {
    font-size: 13pt;
    color: #6e3721;
    margin-top: 16pt;
    margin-bottom: 6pt;
    border-bottom: 1px solid #dfd3c3;
    padding-bottom: 3pt;
}
p {
    margin: 0 0 8pt 0;
}
ul {
    margin: 0 0 10pt 0;
    padding-left: 18pt;
}
li {
    margin-bottom: 4pt;
}
"""

DOCUMENTS: list[tuple[str, str, str]] = [
    (
        "01_employee_handbook.pdf",
        "Employee Handbook",
        """
        <div class="header">
            <p class="eyebrow">Shelly's Indigenous Bistro &bull; Policy Document SIB-HR-01</p>
            <h1>Employee Handbook (2026 Edition)</h1>
            <p class="meta">Effective Date: January 1, 2026 &bull; Applies to: All Front-of-House &amp; Kitchen Staff</p>
        </div>

        <h2>1. Welcome and Cultural Values</h2>
        <p>Welcome to Shelly's Indigenous Bistro. Our kitchen and dining room are grounded in hospitality, respect for the land, and care for our guests and coworkers. Every team member is expected to uphold a welcoming, harassment-free workplace where traditional ingredients and seasonal Indigenous cuisine are treated with pride and care.</p>
        <p>Questions about any rule in this handbook may be directed to the General Manager or Shift Supervisor at any time. Where operational policies are updated mid-year, management posts notices on the staff board and refreshes the indexed Policy Documents.</p>

        <h2>2. Employment Classifications and Probationary Period</h2>
        <p>Team members at Shelly's Indigenous Bistro are classified as follows:</p>
        <ul>
            <li><strong>Full-Time Staff:</strong> Regularly scheduled for 32 or more hours per week. Eligible for extended health benefits and paid vacation accrual after completing probation.</li>
            <li><strong>Part-Time Staff:</strong> Regularly scheduled for fewer than 32 hours per week. Eligible for statutory holiday pay and shift meal benefits from day one.</li>
            <li><strong>Seasonal Staff:</strong> Hired for peak patio, festival, or catering seasons (May through October) on fixed-term schedules.</li>
        </ul>
        <p>All new hires complete a <strong>90-day probationary period</strong>. During probation, supervisors conduct a 45-day check-in and a 90-day review covering hospitality standards, attendance, and food safety compliance.</p>

        <h2>3. Attendance and Planned Time-Off Requests</h2>
        <p>Reliable attendance keeps service smooth for both guests and teammates. Staff must arrive ready to work at least 10 minutes before their scheduled shift start time and clock in using the POS terminal.</p>
        <p>For planned vacation or unpaid personal time off, staff must submit a written request to the General Manager at least <strong>14 calendar days</strong> in advance. Requests are reviewed in order of receipt and balanced against seasonal dining room bookings.</p>
        <p>If an unexpected illness or family emergency prevents you from working, you must call the on-duty manager by phone at least <strong>4 hours</strong> prior to your shift start (text messages alone are not accepted for same-day call-ins).</p>

        <h2>4. Dress Code and Uniform Standards</h2>
        <p>All team members must arrive in clean, pressed attire that reflects the warm, refined character of Shelly's Indigenous Bistro:</p>
        <ul>
            <li><strong>Front-of-House:</strong> Dark earth-tone or black collared shirt or blouse, clean dark pants or knee-length skirt, bistro-issued cedar-weave apron, and closed-toe, non-slip black shoes.</li>
            <li><strong>Kitchen Staff:</strong> Bistro-issued chef coat or dark work shirt, clean apron, hair restraint (hat, toque, or hairnet), and CSA-rated non-slip kitchen footwear.</li>
            <li><strong>Jewelry and Fragrance:</strong> Avoid strong perfumes or colognes that interfere with dining aromas. Kitchen staff may wear only a single plain band ring; bracelets, watches, and dangling earrings are not permitted on the line.</li>
        </ul>

        <h2>5. Staff Meals and Dining Discounts</h2>
        <p>Team members working a shift of <strong>5 hours or longer</strong> receive one complimentary staff meal from the designated family-meal menu, eaten during an approved break in the staff area. Specialty smoked meats and seasonal market-price entrees are excluded from complimentary shift meals.</p>
        <p>Off-duty employees receive a <strong>50% discount</strong> on food for themselves and up to three guests (excluding alcohol) Tuesday through Thursday, subject to dining room availability.</p>

        <h2>6. Personal Devices and Break Policy</h2>
        <p>Personal mobile phones must remain on silent and stored in staff lockers during active service. Checking messages is permitted only during scheduled breaks in the back-of-house break area. Staff working shifts over 5 hours receive an unpaid 30-minute meal break scheduled by the Shift Supervisor outside peak dinner rush (6:00 PM to 8:00 PM).</p>
        """,
    ),
    (
        "02_scheduling_and_leave_policy.pdf",
        "Scheduling, Shift Coverage & Time-Off Policy",
        """
        <div class="header">
            <p class="eyebrow">Shelly's Indigenous Bistro &bull; Policy Document SIB-OPS-02</p>
            <h1>Scheduling, Shift Coverage &amp; Time-Off Policy</h1>
            <p class="meta">Effective Date: February 15, 2026 &bull; Applies to: All Hourly &amp; Salaried Staff</p>
        </div>

        <h2>1. Weekly Schedule Publication</h2>
        <p>Work schedules for Shelly's Indigenous Bistro run Monday through Sunday. The General Manager publishes the upcoming weekly schedule every <strong>Wednesday by 5:00 PM</strong> in the team scheduling portal and on the kitchen notice board.</p>
        <p>Availability changes (such as new school timetables or second-job commitments) must be submitted in writing at least two weeks before the affected schedule cycle. Management makes reasonable efforts to accommodate recurring availability requests but cannot guarantee specific shifts.</p>

        <h2>2. Shift Swaps and Shift Pickups</h2>
        <p>Staff members may trade or release shifts with another qualified coworker in the same role (server-to-server, line cook-to-line cook) provided the swap does not create overtime hours. All shift swaps require manager approval in the scheduling portal at least <strong>12 hours before the shift begins</strong>.</p>
        <p>Until a manager approves the swap, the originally scheduled employee remains responsible for covering the shift. Failure to appear for an unapproved swap is recorded as an unexcused absence.</p>

        <h2>3. Planned Vacation and Personal Time-Off Notice</h2>
        <p>To protect service levels during peak dining and catering weeks, all planned vacation or personal time-off requests must be submitted through the scheduling portal at least <strong>21 calendar days</strong> in advance of the first requested day off. Management responds to submitted requests within 5 business days.</p>
        <p>During major holiday periods (National Indigenous Peoples Day week, Thanksgiving weekend, and December 15 through December 31), time-off requests are capped at one front-of-house and one kitchen team member per day and approved by seniority and rotation.</p>

        <h2>4. Full-Time vs. Part-Time Leave Accrual</h2>
        <p>Paid vacation and sick leave entitlements depend on employment classification:</p>
        <ul>
            <li><strong>Full-Time Staff:</strong> Accrue <strong>10 paid vacation days</strong> per year during years 1 to 3 (15 days after year 3) plus <strong>5 paid sick days</strong> per calendar year after completing the 90-day probation period.</li>
            <li><strong>Part-Time Staff:</strong> Receive <strong>4% vacation pay</strong> added directly to each biweekly paycheque rather than banked paid vacation days, and are eligible for up to <strong>3 paid sick days</strong> per calendar year after 90 days of continuous employment.</li>
            <li><strong>Seasonal Staff:</strong> Receive 4% vacation pay on each paycheque and unpaid protected sick leave as required by provincial employment standards.</li>
        </ul>

        <h2>5. Sick Leave and Emergency Call-Ins</h2>
        <p>Employees who are ill—especially with vomiting, diarrhea, fever, or jaundice—must not report to work in food handling or guest service roles. Call the Shift Supervisor or General Manager directly at least <strong>4 hours before your shift</strong>. A healthcare provider note may be requested for absences lasting more than <strong>3 consecutive scheduled shifts</strong>.</p>

        <h2>6. Bereavement and Cultural Ceremony Leave</h2>
        <p>Shelly's Indigenous Bistro supports team members in honoring family and community obligations. Full-time and part-time staff may take up to <strong>5 paid days</strong> of bereavement leave upon the loss of an immediate family member, Elder, or close household member.</p>
        <p>In addition, Indigenous staff members may request up to <strong>3 unpaid protected days</strong> per year (or use accrued vacation) to attend traditional ceremonies, seasonal harvests, or community gatherings, coordinated with the General Manager as early as practical.</p>
        """,
    ),
    (
        "03_food_safety_and_kitchen_standards.pdf",
        "Food Safety, Traditional Ingredients & Kitchen Standards",
        """
        <div class="header">
            <p class="eyebrow">Shelly's Indigenous Bistro &bull; Policy Document SIB-KIT-03</p>
            <h1>Food Safety, Traditional Ingredients &amp; Kitchen Standards</h1>
            <p class="meta">Effective Date: January 15, 2026 &bull; Applies to: Kitchen, Prep &amp; Dishwashing Staff</p>
        </div>

        <h2>1. Handwashing and Personal Hygiene</h2>
        <p>Every kitchen team member at Shelly's Indigenous Bistro must wash hands with warm running water and soap for at least <strong>20 seconds</strong> at designated handwashing sinks (never in food prep or dish sinks). Handwashing is mandatory upon entering the kitchen, after handling raw proteins, after touching face or hair, after handling waste, and upon returning from any break.</p>
        <p>Single-use gloves are required when handling ready-to-eat garnishes or plating cold dishes if a staff member has a bandaged cut (covered with a bright blue waterproof bandage). Gloves must be changed whenever tasks change.</p>

        <h2>2. Temperature Control and Cooking Standards</h2>
        <p>Keep all potentially hazardous foods out of the Temperature Danger Zone (4°C to 60°C / 40°F to 140°F):</p>
        <ul>
            <li><strong>Cold Holding and Walk-In Coolers:</strong> Maintain at <strong>4°C (40°F) or below</strong>. Freezers must stay at -18°C (0°F) or below.</li>
            <li><strong>Hot Holding:</strong> Maintain soups, stocks, and braised dishes at <strong>60°C (140°F) or above</strong>.</li>
            <li><strong>Internal Cooking Temperatures:</strong> Poultry, stuffed meats, and wild game must reach an internal temperature of <strong>74°C (165°F)</strong> for at least 15 seconds; ground meats 71°C (160°F); whole-muscle fish and venison steaks 63°C (145°F) unless otherwise approved on the menu advisory.</li>
        </ul>
        <p>Calibrate digital probe thermometers in an ice-water bath (0°C / 32°F) every Monday morning and record readings in the Kitchen Temperature Log.</p>

        <h2>3. FIFO Stock Rotation and Labeling Protocol</h2>
        <p>All dry goods, walk-in items, and prepped sauces follow strict <strong>FIFO (First In, First Out)</strong> rotation. Newly delivered stock must be placed behind older stock on shelves.</p>
        <p>Every prepped container must carry a waterproof date-dot label displaying four fields: <strong>item name, prep date, use-by date, and staff initials</strong>. Unlabeled containers found during line checks must be discarded immediately and logged on the waste sheet.</p>

        <h2>4. Allergen and Cross-Contact Prevention</h2>
        <p>Shelly's Indigenous Bistro takes guest food allergies seriously. When a server enters an allergy alert in the POS, the ticket prints in red and requires a verbal <strong>allergen check-back</strong> between the server and the Kitchen Lead.</p>
        <p>Allergen-free orders must be prepared using dedicated <strong>purple cutting boards, purple-handled knives, and freshly sanitized pans</strong>. Wash hands and change aprons before preparing severe nut, shellfish, or gluten-free orders.</p>

        <h2>5. Traditional and Foraged Ingredient Handling</h2>
        <p>Our menu features wild rice, cedar tips, Labrador tea, smoked trout, bison, and seasonal berries sourced through approved Indigenous harvesters and licensed suppliers. Unverified walk-in donations of wild mushrooms or game meat may never be accepted into the kitchen.</p>
        <p>Upon delivery, the Sous Chef or Kitchen Lead must inspect temperature, freshness, and harvester documentation and sign the <strong>Traditional Ingredient Receiving Log</strong> before storing items in labeled bins.</p>

        <h2>6. Sanitizer Buckets and Chemical Storage</h2>
        <p>Prep stations must maintain a red sanitizer bucket filled with quaternary ammonium solution tested to <strong>200 ppm</strong> using test strips. Replace sanitizer solution every <strong>2 hours</strong> or immediately if it becomes cloudy or soiled.</p>
        <p>All cleaning chemicals, degreasers, and test kits must be stored in the locked janitorial cabinet below and completely separated from food prep surfaces, dry goods, and single-use packaging.</p>

        <h2>7. Dishwashing, Three-Compartment Sink &amp; Waste Handling</h2>
        <p>High-temperature commercial dishwashers must reach a minimum wash temperature of <strong>65°C (150°F)</strong> and a final sanitizing rinse of <strong>82°C (180°F)</strong>. Dish staff log machine temperatures at the start of lunch and dinner service.</p>
        <p>When using the three-compartment sink for cast-iron cookware or delicate wood-serving boards, follow the wash, rinse, sanitize, and air-dry sequence—never towel-dry sanitized dishware. Compost organic kitchen scraps in the green bins lined with compostable bags, and empty grease traps on the biweekly maintenance schedule.</p>

        <h2>8. Receiving Dock Inspections &amp; Pest Prevention</h2>
        <p>All dry-goods and refrigerated deliveries are inspected at the back receiving dock before being wheeled into storage. Reject any shipment showing torn packaging, thawed frozen items, or signs of pest activity, and record the rejection on the supplier invoice.</p>
        <p>Keep the back receiving door closed between deliveries, store dry staples at least <strong>15 cm (6 inches) off the floor</strong> in sealed food-grade containers, and report any sighting of rodents or insects to the General Manager immediately so licensed pest-control service can be scheduled.</p>
        """,
    ),
    (
        "04_opening_closing_and_safety_procedures.pdf",
        "Opening, Closing & Workplace Safety Procedures",
        """
        <div class="header">
            <p class="eyebrow">Shelly's Indigenous Bistro &bull; Policy Document SIB-SAFE-04</p>
            <h1>Opening, Closing &amp; Workplace Safety Procedures</h1>
            <p class="meta">Effective Date: March 1, 2026 &bull; Applies to: Shift Supervisors, FOH &amp; BOH Teams</p>
        </div>

        <h2>1. Front-of-House Opening Checklist</h2>
        <p>The opening Shift Supervisor and lead server arrive <strong>45 minutes before dining room opening</strong>. Opening duties include:</p>
        <ul>
            <li>Disarm the security panel, inspect the dining room and washrooms for cleanliness, and set lighting and music to daytime levels.</li>
            <li>Count and verify the starting POS cash drawer float of <strong>$300.00</strong> (sign the daily float sheet before ringing the first transaction).</li>
            <li>Review reservation notes for large parties, dietary restrictions, and celebratory tables, and brief servers during the 10-minute pre-shift huddle.</li>
        </ul>

        <h2>2. Kitchen Opening and Line Check</h2>
        <p>Opening cooks arrive <strong>60 minutes before service</strong> to preheat ovens, flat-top grills, and the wood-fired hearth. Before <strong>9:30 AM</strong>, the opening lead must record walk-in cooler and freezer temperatures in the Kitchen Temperature Log and inspect all date-dot labels for expired prep.</p>
        <p>Verify that hood ventilation fans and fire-suppression indicators are green before igniting gas burners. Report any equipment fault to the General Manager immediately.</p>

        <h2>3. Closing, Cash-Out, and Two-Person Safety Rule</h2>
        <p>After the last guest departs, front-of-house and kitchen teams complete closing checklists before clocking out. For personal safety, Shelly's Indigenous Bistro enforces a mandatory <strong>two-person closing rule</strong> whenever closing occurs after dark: no employee may lock up or walk to the parking lot alone.</p>
        <p>The closing Shift Supervisor reconciles the POS terminal, leaves exactly <strong>$300.00</strong> in the locked cash drawer for the next morning, seals excess cash and the printed Z-report in a numbered drop envelope, and deposits it into the floor safe. Confirm the back receiving door is deadbolted, gas valves are shut off, and the security alarm is armed upon exit.</p>

        <h2>4. Workplace Incident and Injury Reporting</h2>
        <p>Safety comes before speed. Any workplace cut, burn, slip, chemical splash, or guest medical incident must be reported to the Shift Supervisor <strong>immediately</strong>. First-aid kits and burn dressings are mounted beside the kitchen pass and behind the host stand.</p>
        <p>The Shift Supervisor and involved team member must complete <strong>Form SIB-IR-01 (Incident &amp; Near-Miss Report)</strong> within <strong>24 hours</strong> and submit it to the General Manager. Serious injuries requiring emergency medical attention must be reported to provincial workplace safety authorities the same day.</p>

        <h2>5. Fire Alarm and Emergency Evacuation</h2>
        <p>If a grease fire erupts on the line, pull the Ansul hood suppression manual release—never throw water on a grease fire. If the building fire alarm sounds or smoke spreads, stop work immediately and guide all guests calmly through the nearest marked exit.</p>
        <p>All staff and guests must muster at the designated assembly point: the <strong>Cedar Totem Plaza across the street</strong> on the north corner. The Shift Supervisor takes roll call using the shift roster. No team member may re-enter Shelly's Indigenous Bistro until cleared by fire department officials.</p>
        """,
    ),
]


def render_pdf(output_path: Path, title: str, html_body: str) -> None:
    story = pymupdf.Story(html=f"<html><body>{html_body}</body></html>", user_css=DOCUMENT_CSS)
    mediabox = pymupdf.paper_rect("letter")
    content_rect = mediabox + (54, 54, -54, -54)

    writer = pymupdf.DocumentWriter(str(output_path))
    more = 1
    while more:
        device = writer.begin_page(mediabox)
        more, _ = story.place(content_rect)
        story.draw(device)
        writer.end_page()
    writer.close()

    with pymupdf.open(output_path) as doc:
        doc.set_metadata({"title": title, "author": "Shelly's Indigenous Bistro"})
        temp_path = output_path.with_suffix(".tmp.pdf")
        doc.save(temp_path)
    temp_path.replace(output_path)


def main() -> None:
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    for filename, title, html_body in DOCUMENTS:
        out_path = OUTPUT_DIR / filename
        render_pdf(out_path, title, html_body)
        with pymupdf.open(out_path) as doc:
            print(f"Generated {out_path.name}: {doc.page_count} pages")


if __name__ == "__main__":
    main()
